import { uuid } from '@/lib/ids';
import { clean } from '@/lib/strings';
import type { Tag } from '@/types/models';

import { getDatabase } from '../client';
import { mapTag, type TagRow } from '../mappers';
import { insertRow, softDeleteWhere, updateRow } from '../mutations';
import type { Database } from '../types';

export const TAG_COLORS = ['#0D8A72', '#2F5FD0', '#6D4AE0', '#C2410C', '#B8860B', '#BE185D', '#0E7490', '#5C616B'];

export interface TagWithCount extends Tag {
  contactCount: number;
}

export async function listTags(db: Database = getDatabase()): Promise<TagWithCount[]> {
  const rows = await db.getAllAsync<TagRow & { contact_count: number }>(
    `SELECT t.*, (SELECT COUNT(*) FROM contact_tags ct JOIN contacts c ON c.id = ct.contact_id
        WHERE ct.tag_id = t.id AND ct.deleted_at IS NULL AND c.deleted_at IS NULL) AS contact_count
     FROM tags t WHERE t.deleted_at IS NULL ORDER BY t.name COLLATE NOCASE`,
  );
  return rows.map((r) => ({ ...mapTag(r), contactCount: r.contact_count }));
}

/** Returns the existing tag with this name (case-insensitive) or creates it. */
export async function ensureTag(name: string, color?: string, db: Database = getDatabase()): Promise<Tag> {
  const n = clean(name);
  if (!n) throw new Error('Tag name is required');
  const existing = await db.getFirstAsync<TagRow>(
    'SELECT * FROM tags WHERE deleted_at IS NULL AND lower(name) = lower(?)',
    [n],
  );
  if (existing) return mapTag(existing);
  const count = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM tags');
  const id = uuid();
  await insertRow('tags', { id, name: n, color: color ?? TAG_COLORS[(count?.n ?? 0) % TAG_COLORS.length] }, db);
  const row = await db.getFirstAsync<TagRow>('SELECT * FROM tags WHERE id = ?', [id]);
  return mapTag(row!);
}

export async function renameTag(id: string, name: string, db: Database = getDatabase()) {
  await updateRow('tags', id, { name: clean(name) }, db);
}

export async function deleteTag(id: string, db: Database = getDatabase()) {
  await db.withTransactionAsync(async () => {
    await softDeleteWhere('contact_tags', 'tag_id = ?', [id], db);
    await softDeleteWhere('tags', 'id = ?', [id], db);
  });
}

export async function tagsForContact(contactId: string, db: Database = getDatabase()): Promise<Tag[]> {
  const rows = await db.getAllAsync<TagRow>(
    `SELECT t.* FROM contact_tags ct JOIN tags t ON t.id = ct.tag_id
     WHERE ct.contact_id = ? AND ct.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY t.name COLLATE NOCASE`,
    [contactId],
  );
  return rows.map(mapTag);
}

/** Replaces the contact's tag set, only touching links that changed. */
export async function setContactTags(contactId: string, tagIds: string[], db: Database = getDatabase()) {
  const wanted = new Set(tagIds);
  const current = await db.getAllAsync<{ id: string; tag_id: string }>(
    'SELECT id, tag_id FROM contact_tags WHERE contact_id = ? AND deleted_at IS NULL',
    [contactId],
  );
  const have = new Set(current.map((c) => c.tag_id));
  for (const link of current) {
    if (!wanted.has(link.tag_id)) await softDeleteWhere('contact_tags', 'id = ?', [link.id], db);
  }
  for (const tagId of wanted) {
    if (!have.has(tagId)) await insertRow('contact_tags', { id: uuid(), contact_id: contactId, tag_id: tagId }, db);
  }
}
