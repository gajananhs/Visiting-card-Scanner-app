import { uuid } from '@/lib/ids';
import type { DocumentItem } from '@/types/models';

import { getDatabase } from '../client';
import { emitChange } from '../events';
import { mapDocument, type DocumentRow } from '../mappers';
import { insertRow, softDeleteWhere, updateRow } from '../mutations';
import type { BindValue, Database } from '../types';

export interface DocumentQuery {
  search?: string;
  category?: string | null;
}

export async function listDocuments(q: DocumentQuery = {}, db: Database = getDatabase()): Promise<DocumentItem[]> {
  const where = ['deleted_at IS NULL'];
  const params: BindValue[] = [];
  const term = q.search?.trim().toLowerCase();
  if (term) {
    where.push('(lower(title) LIKE ? OR lower(company) LIKE ? OR lower(category) LIKE ? OR lower(file_name) LIKE ?)');
    params.push(...Array(4).fill(`%${term}%`));
  }
  if (q.category) {
    where.push('category = ?');
    params.push(q.category);
  }
  const rows = await db.getAllAsync<DocumentRow>(
    `SELECT * FROM documents WHERE ${where.join(' AND ')} ORDER BY updated_at DESC`,
    params,
  );
  return rows.map(mapDocument);
}

export async function getDocument(id: string, db: Database = getDatabase()): Promise<DocumentItem | null> {
  const row = await db.getFirstAsync<DocumentRow>('SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL', [id]);
  return row ? mapDocument(row) : null;
}

export async function listDocumentCategories(db: Database = getDatabase()): Promise<string[]> {
  const rows = await db.getAllAsync<{ category: string }>(
    `SELECT DISTINCT category FROM documents WHERE deleted_at IS NULL AND category <> '' ORDER BY category COLLATE NOCASE`,
  );
  return rows.map((r) => r.category);
}

export interface DocumentInput {
  title: string;
  category: string;
  company: string;
}

export interface NewDocument extends DocumentInput {
  id?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  localUri: string;
}

export async function createDocument(input: NewDocument, db: Database = getDatabase()): Promise<string> {
  const id = input.id ?? uuid();
  const title = input.title.trim() || input.fileName;
  await insertRow(
    'documents',
    {
      id,
      title: title.slice(0, 120),
      category: input.category.trim().slice(0, 60),
      company: input.company.trim().slice(0, 120),
      file_name: input.fileName.slice(0, 200),
      mime_type: input.mimeType,
      size_bytes: Math.max(0, Math.round(input.sizeBytes)),
      local_uri: input.localUri,
      storage_path: null,
    },
    db,
  );
  return id;
}

export async function updateDocument(id: string, input: DocumentInput, db: Database = getDatabase()) {
  const title = input.title.trim();
  if (!title) throw new Error('Give the document a title.');
  await updateRow(
    'documents',
    id,
    { title: title.slice(0, 120), category: input.category.trim().slice(0, 60), company: input.company.trim().slice(0, 120) },
    db,
  );
}

/** Soft-deletes the document and its contact links. Returns the device file to delete. */
export async function deleteDocument(id: string, db: Database = getDatabase()): Promise<string | null> {
  const doc = await getDocument(id, db);
  await db.withTransactionAsync(async () => {
    await softDeleteWhere('document_links', 'document_id = ?', [id], db);
    await softDeleteWhere('documents', 'id = ?', [id], db);
  });
  return doc?.localUri ?? null;
}

/** Device-only: remembers where the downloaded copy lives. Not synced. */
export async function setDocumentLocalUri(id: string, uri: string | null, db: Database = getDatabase()) {
  await db.runAsync('UPDATE documents SET local_uri = ? WHERE id = ?', [uri, id]);
  emitChange('documents');
}

export async function linkDocument(documentId: string, contactId: string, db: Database = getDatabase()): Promise<string> {
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM document_links WHERE document_id = ? AND contact_id = ? AND deleted_at IS NULL',
    [documentId, contactId],
  );
  if (existing) return existing.id;
  const id = uuid();
  await insertRow('document_links', { id, document_id: documentId, contact_id: contactId }, db);
  return id;
}

export async function unlinkDocument(documentId: string, contactId: string, db: Database = getDatabase()) {
  await softDeleteWhere('document_links', 'document_id = ? AND contact_id = ?', [documentId, contactId], db);
}

/**
 * Documents for a contact: the ones linked to them, then the ones about their
 * company (matched case-insensitively), without repeats.
 */
export async function documentsForContact(
  contactId: string,
  company: string,
  db: Database = getDatabase(),
): Promise<(DocumentItem & { linked: boolean })[]> {
  const rows = await db.getAllAsync<DocumentRow & { linked: number }>(
    `SELECT d.*, EXISTS (SELECT 1 FROM document_links l WHERE l.document_id = d.id AND l.contact_id = ? AND l.deleted_at IS NULL) AS linked
     FROM documents d
     WHERE d.deleted_at IS NULL AND (
       EXISTS (SELECT 1 FROM document_links l WHERE l.document_id = d.id AND l.contact_id = ? AND l.deleted_at IS NULL)
       OR (? <> '' AND d.company = ? COLLATE NOCASE))
     ORDER BY linked DESC, d.title COLLATE NOCASE`,
    [contactId, contactId, company.trim(), company.trim()],
  );
  return rows.map((r) => ({ ...mapDocument(r), linked: r.linked === 1 }));
}

/** Contacts a document is linked to (sent to or attached to). */
export async function contactsForDocument(
  documentId: string,
  db: Database = getDatabase(),
): Promise<{ id: string; fullName: string; firstName: string; lastName: string; company: string }[]> {
  return db.getAllAsync(
    `SELECT c.id, c.full_name AS fullName, c.first_name AS firstName, c.last_name AS lastName, c.company
     FROM document_links l JOIN contacts c ON c.id = l.contact_id AND c.deleted_at IS NULL
     WHERE l.document_id = ? AND l.deleted_at IS NULL
     ORDER BY l.created_at DESC`,
    [documentId],
  );
}
