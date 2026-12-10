import { uuid } from '@/lib/ids';
import type { MessageTemplate, TemplateChannel } from '@/types/models';

import { getDatabase } from '../client';
import { mapTemplate, type TemplateRow } from '../mappers';
import { insertRow, softDeleteWhere, updateRow } from '../mutations';
import type { Database } from '../types';

export interface TemplateInput {
  name: string;
  channel: TemplateChannel;
  subject: string;
  body: string;
}

export async function listTemplates(db: Database = getDatabase()): Promise<MessageTemplate[]> {
  const rows = await db.getAllAsync<TemplateRow>(
    'SELECT * FROM message_templates WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE',
  );
  return rows.map(mapTemplate);
}

export async function getTemplate(id: string, db: Database = getDatabase()): Promise<MessageTemplate | null> {
  const row = await db.getFirstAsync<TemplateRow>('SELECT * FROM message_templates WHERE id = ? AND deleted_at IS NULL', [id]);
  return row ? mapTemplate(row) : null;
}

function clean(input: TemplateInput) {
  const name = input.name.trim();
  const body = input.body.trim();
  if (!name) throw new Error('Give the template a name.');
  if (!body) throw new Error('Write the message text.');
  return { name: name.slice(0, 80), channel: input.channel, subject: input.subject.trim().slice(0, 200), body: body.slice(0, 4000) };
}

export async function createTemplate(input: TemplateInput, db: Database = getDatabase()): Promise<string> {
  const id = uuid();
  await insertRow('message_templates', { id, ...clean(input) }, db);
  return id;
}

export async function updateTemplate(id: string, input: TemplateInput, db: Database = getDatabase()) {
  await updateRow('message_templates', id, clean(input), db);
}

export async function deleteTemplate(id: string, db: Database = getDatabase()) {
  await softDeleteWhere('message_templates', 'id = ?', [id], db);
}
