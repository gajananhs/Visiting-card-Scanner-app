import { uuid } from '@/lib/ids';
import type { CardSide, ContactCardImage } from '@/types/models';

import { getDatabase } from '../client';
import { emitChange } from '../events';
import { mapImage, type ImageRow } from '../mappers';
import { insertRow, softDeleteWhere } from '../mutations';
import type { Database } from '../types';

export async function addCardImage(
  input: { contactId: string; side: CardSide; localUri: string; width: number; height: number },
  db: Database = getDatabase(),
): Promise<string> {
  const id = uuid();
  await insertRow(
    'contact_card_images',
    {
      id,
      contact_id: input.contactId,
      side: input.side,
      local_uri: input.localUri,
      storage_path: null,
      width: Math.round(input.width),
      height: Math.round(input.height),
    },
    db,
  );
  return id;
}

export async function imagesForContact(contactId: string, db: Database = getDatabase()): Promise<ContactCardImage[]> {
  const rows = await db.getAllAsync<ImageRow>(
    `SELECT * FROM contact_card_images WHERE contact_id = ? AND deleted_at IS NULL
     ORDER BY CASE side WHEN 'front' THEN 0 ELSE 1 END, created_at`,
    [contactId],
  );
  return rows.map(mapImage);
}

export interface RecentScan {
  imageId: string;
  contactId: string;
  localUri: string;
  name: string;
  company: string;
  createdAt: string;
}

export async function recentScans(limit = 8, db: Database = getDatabase()): Promise<RecentScan[]> {
  return db.getAllAsync<RecentScan>(
    `SELECT i.id AS imageId, i.contact_id AS contactId, i.local_uri AS localUri,
            c.full_name AS name, c.company AS company, i.created_at AS createdAt
     FROM contact_card_images i JOIN contacts c ON c.id = i.contact_id
     WHERE i.deleted_at IS NULL AND c.deleted_at IS NULL AND i.side = 'front' AND i.local_uri IS NOT NULL
     ORDER BY i.created_at DESC LIMIT ?`,
    [limit],
  );
}

export async function deleteCardImage(id: string, db: Database = getDatabase()) {
  await softDeleteWhere('contact_card_images', 'id = ?', [id], db);
}

/** Device-only update (does not mark the row dirty): records a downloaded file. */
export async function setImageLocalUri(id: string, localUri: string, db: Database = getDatabase()) {
  await db.runAsync('UPDATE contact_card_images SET local_uri = ? WHERE id = ?', [localUri, id]);
  emitChange('contact_card_images');
}
