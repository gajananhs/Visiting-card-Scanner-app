import { nowIso } from '@/lib/dates';
import { uuid } from '@/lib/ids';
import type { ContactInteraction, ContactNote, InteractionType, NoteKind } from '@/types/models';

import { getDatabase } from '../client';
import { mapInteraction, mapNote, type InteractionRow, type NoteRow } from '../mappers';
import { insertRow, softDeleteWhere, updateRow } from '../mutations';
import type { Database } from '../types';

export async function notesForContact(contactId: string, db: Database = getDatabase()): Promise<ContactNote[]> {
  const rows = await db.getAllAsync<NoteRow>(
    'SELECT * FROM contact_notes WHERE contact_id = ? AND deleted_at IS NULL ORDER BY created_at DESC',
    [contactId],
  );
  return rows.map(mapNote);
}

export async function getNote(id: string, db: Database = getDatabase()): Promise<ContactNote | null> {
  const row = await db.getFirstAsync<NoteRow>('SELECT * FROM contact_notes WHERE id = ? AND deleted_at IS NULL', [id]);
  return row ? mapNote(row) : null;
}

export async function addNote(
  input: {
    contactId: string;
    kind: NoteKind;
    body: string;
    audioLocalUri?: string | null;
    durationMs?: number | null;
    eventId?: string | null;
  },
  db: Database = getDatabase(),
): Promise<string> {
  const id = uuid();
  await insertRow(
    'contact_notes',
    {
      id,
      contact_id: input.contactId,
      kind: input.kind,
      body: input.body.trim(),
      audio_local_uri: input.audioLocalUri ?? null,
      audio_storage_path: null,
      duration_ms: input.durationMs ?? null,
      transcript: null,
      event_id: input.eventId ?? null,
    },
    db,
  );
  await logInteraction(
    input.contactId,
    input.kind === 'voice' ? 'note' : input.kind === 'meeting' ? 'meeting' : 'note',
    input.kind === 'voice' ? 'Voice note recorded' : input.kind === 'meeting' ? 'Meeting notes added' : 'Note added',
    db,
  );
  return id;
}

export async function updateNote(id: string, patch: { body?: string; transcript?: string | null }, db: Database = getDatabase()) {
  await updateRow(
    'contact_notes',
    id,
    {
      ...(patch.body !== undefined ? { body: patch.body.trim() } : {}),
      ...(patch.transcript !== undefined ? { transcript: patch.transcript } : {}),
    },
    db,
  );
}

export async function deleteNote(id: string, db: Database = getDatabase()) {
  await softDeleteWhere('contact_notes', 'id = ?', [id], db);
}

/** Notes and voice notes taken at an event, newest first. */
export async function notesForEvent(eventId: string, db: Database = getDatabase()): Promise<ContactNote[]> {
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT n.* FROM contact_notes n JOIN contacts c ON c.id = n.contact_id AND c.deleted_at IS NULL
     WHERE n.event_id = ? AND n.deleted_at IS NULL ORDER BY n.created_at DESC`,
    [eventId],
  );
  return rows.map(mapNote);
}

export async function logInteraction(
  contactId: string,
  type: InteractionType,
  summary: string,
  db: Database = getDatabase(),
  occurredAt: string = nowIso(),
): Promise<void> {
  await insertRow(
    'contact_interactions',
    { id: uuid(), contact_id: contactId, type, summary, occurred_at: occurredAt },
    db,
  );
}

export async function interactionsForContact(
  contactId: string,
  db: Database = getDatabase(),
): Promise<ContactInteraction[]> {
  const rows = await db.getAllAsync<InteractionRow>(
    'SELECT * FROM contact_interactions WHERE contact_id = ? AND deleted_at IS NULL ORDER BY occurred_at DESC LIMIT 100',
    [contactId],
  );
  return rows.map(mapInteraction);
}

/** Notes and activity for many contacts at once (exports). Chunked to stay under SQLite's variable limit. */
export async function notesAndActivityFor(
  contactIds: string[],
  db: Database = getDatabase(),
): Promise<{ notes: ContactNote[]; activity: ContactInteraction[] }> {
  const notes: ContactNote[] = [];
  const activity: ContactInteraction[] = [];
  for (let i = 0; i < contactIds.length; i += 400) {
    const ids = contactIds.slice(i, i + 400);
    const marks = ids.map(() => '?').join(',');
    const n = await db.getAllAsync<NoteRow>(
      `SELECT * FROM contact_notes WHERE contact_id IN (${marks}) AND deleted_at IS NULL ORDER BY created_at`,
      ids,
    );
    const a = await db.getAllAsync<InteractionRow>(
      `SELECT * FROM contact_interactions WHERE contact_id IN (${marks}) AND deleted_at IS NULL ORDER BY occurred_at`,
      ids,
    );
    notes.push(...n.map(mapNote));
    activity.push(...a.map(mapInteraction));
  }
  return { notes, activity };
}
