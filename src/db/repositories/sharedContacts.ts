import type { SharedContact, SharedContactPatch } from '@/features/events/shared/types';
import { nowIso } from '@/lib/dates';
import { uuid } from '@/lib/ids';
import { fileExists, persistFile } from '@/services/files';
import type { LeadStatus } from '@/types/models';

import { getDatabase } from '../client';
import { parseJson, toJson } from '../json';
import { insertRow, softDeleteById, updateRow, type Row } from '../mutations';
import type { Database } from '../types';

/**
 * Cards this user shared with collaborative events.
 *
 * Sharing makes a copy of the shareable fields of one of the user's own
 * contacts (never notes, tags, socials or custom fields) in
 * `event_shared_contacts`. The row is synced like any other: saved here first,
 * queued, and uploaded when the phone is online, so it works offline. Only the
 * user's own shared rows are stored on the device; cards other members shared
 * are read live from the server by the event screens.
 */

interface SharedRow {
  id: string;
  user_id: string | null;
  event_id: string;
  source_contact_id: string | null;
  full_name: string;
  company: string;
  job_title: string;
  department: string;
  phones: string;
  emails: string;
  websites: string;
  street: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  lead_status: string;
  card_image_local_uri: string | null;
  card_image_path: string | null;
  scanned_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export function mapSharedRow(r: SharedRow): SharedContact {
  return {
    id: r.id,
    eventId: r.event_id,
    userId: r.user_id,
    sourceContactId: r.source_contact_id,
    fullName: r.full_name,
    company: r.company,
    jobTitle: r.job_title,
    department: r.department,
    phones: parseJson(r.phones, []),
    emails: parseJson(r.emails, []),
    websites: parseJson(r.websites, []),
    address: { street: r.street, city: r.city, state: r.state, postalCode: r.postal_code, country: r.country },
    leadStatus: r.lead_status as LeadStatus,
    cardImagePath: r.card_image_path,
    cardImageLocalUri: r.card_image_local_uri,
    scannedAt: r.scanned_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
  };
}

function patchToRow(p: SharedContactPatch): Row {
  const row: Row = {};
  if (p.fullName !== undefined) row.full_name = p.fullName.trim().slice(0, 200);
  if (p.company !== undefined) row.company = p.company.trim().slice(0, 200);
  if (p.jobTitle !== undefined) row.job_title = p.jobTitle.trim().slice(0, 200);
  if (p.department !== undefined) row.department = p.department.trim().slice(0, 200);
  if (p.phones !== undefined) row.phones = toJson(p.phones);
  if (p.emails !== undefined) row.emails = toJson(p.emails);
  if (p.websites !== undefined) row.websites = toJson(p.websites);
  if (p.address !== undefined) {
    row.street = p.address.street.slice(0, 500);
    row.city = p.address.city.slice(0, 120);
    row.state = p.address.state.slice(0, 120);
    row.postal_code = p.address.postalCode.slice(0, 32);
    row.country = p.address.country.slice(0, 120);
  }
  if (p.leadStatus !== undefined) row.lead_status = p.leadStatus;
  return row;
}

/** The live shared copy of `contactId` in `eventId`, if this user already shared it. */
export async function findShared(eventId: string, contactId: string, db: Database = getDatabase()): Promise<SharedContact | null> {
  const r = await db.getFirstAsync<SharedRow>(
    'SELECT * FROM event_shared_contacts WHERE event_id = ? AND source_contact_id = ? AND deleted_at IS NULL',
    [eventId, contactId],
  );
  return r ? mapSharedRow(r) : null;
}

/** Event ids the contact is shared with (live shares only). */
export async function eventsSharedTo(contactId: string, db: Database = getDatabase()): Promise<string[]> {
  const rows = await db.getAllAsync<{ event_id: string }>(
    'SELECT event_id FROM event_shared_contacts WHERE source_contact_id = ? AND deleted_at IS NULL',
    [contactId],
  );
  return rows.map((r) => r.event_id);
}

/** The live shared copies of one of the user's contacts: shared card id and event id. */
export async function sharesOfContact(contactId: string, db: Database = getDatabase()): Promise<{ id: string; eventId: string }[]> {
  const rows = await db.getAllAsync<{ id: string; event_id: string }>(
    'SELECT id, event_id FROM event_shared_contacts WHERE source_contact_id = ? AND deleted_at IS NULL ORDER BY scanned_at DESC',
    [contactId],
  );
  return rows.map((r) => ({ id: r.id, eventId: r.event_id }));
}

/**
 * Shares one of the user's own contacts with an event. Idempotent: sharing the
 * same contact with the same event again returns the existing share.
 */
export async function shareContactWithEvent(
  eventId: string,
  contactId: string,
  db: Database = getDatabase(),
  /** `scan`: scanned straight into the event (logged as "scanned a card"); `share`: an existing contact. */
  origin: 'scan' | 'share' = 'share',
): Promise<{ id: string; alreadyShared: boolean }> {
  const existing = await findShared(eventId, contactId, db);
  if (existing) return { id: existing.id, alreadyShared: true };

  const contact = await db.getFirstAsync<Record<string, string | null>>(
    'SELECT * FROM contacts WHERE id = ? AND deleted_at IS NULL',
    [contactId],
  );
  if (!contact) throw new Error('This contact no longer exists.');

  const id = uuid();
  // A separate copy of the front image, so deleting or replacing the private
  // contact's photo never breaks the shared card (and vice versa).
  const front = await db.getFirstAsync<{ local_uri: string | null }>(
    `SELECT local_uri FROM contact_card_images WHERE contact_id = ? AND deleted_at IS NULL
     ORDER BY CASE side WHEN 'front' THEN 0 ELSE 1 END, created_at LIMIT 1`,
    [contactId],
  );
  let imageUri: string | null = null;
  if (front?.local_uri && fileExists(front.local_uri)) {
    try {
      imageUri = await persistFile(front.local_uri, 'cards', `shared-${id}`);
    } catch {
      imageUri = null; // the card is still shared, just without its picture
    }
  }

  const now = nowIso();
  await insertRow(
    'event_shared_contacts',
    {
      id,
      event_id: eventId,
      source_contact_id: contactId,
      full_name: (contact.full_name ?? '').slice(0, 200),
      company: (contact.company ?? '').slice(0, 200),
      job_title: (contact.job_title ?? '').slice(0, 200),
      department: (contact.department ?? '').slice(0, 200),
      phones: contact.phones ?? '[]',
      emails: contact.emails ?? '[]',
      websites: contact.websites ?? '[]',
      street: (contact.street ?? '').slice(0, 500),
      city: (contact.city ?? '').slice(0, 120),
      state: (contact.state ?? '').slice(0, 120),
      postal_code: (contact.postal_code ?? '').slice(0, 32),
      country: (contact.country ?? '').slice(0, 120),
      lead_status: contact.lead_status ?? 'new',
      card_image_local_uri: imageUri,
      card_image_path: null,
      scanned_at: now,
      origin,
    },
    db,
  );
  return { id, alreadyShared: false };
}

/** Cards this phone shared with the event (synced or not). */
export async function listOwnShared(eventId: string, db: Database = getDatabase()): Promise<SharedContact[]> {
  const rows = await db.getAllAsync<SharedRow>(
    'SELECT * FROM event_shared_contacts WHERE event_id = ? AND deleted_at IS NULL ORDER BY scanned_at DESC',
    [eventId],
  );
  return rows.map(mapSharedRow);
}

export async function getOwnShared(id: string, db: Database = getDatabase()): Promise<SharedContact | null> {
  const r = await db.getFirstAsync<SharedRow>('SELECT * FROM event_shared_contacts WHERE id = ?', [id]);
  return r ? mapSharedRow(r) : null;
}

/** Ids of shared cards still waiting to be uploaded. */
export async function pendingSharedIds(db: Database = getDatabase()): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ row_id: string }>(
    "SELECT row_id FROM sync_queue WHERE table_name = 'event_shared_contacts'",
  );
  return new Set(rows.map((r) => r.row_id));
}

/** The scanner edits the card they shared. */
export async function updateShared(id: string, patch: SharedContactPatch, db: Database = getDatabase()): Promise<void> {
  const row = patchToRow(patch);
  if (!Object.keys(row).length) return;
  await updateRow('event_shared_contacts', id, row, db);
}

/** Withdraws a card this user shared (removed for every member once synced). */
export async function unshare(id: string, db: Database = getDatabase()): Promise<void> {
  await softDeleteById('event_shared_contacts', id, db);
}

/* ------------------------------ private notes ------------------------------ */

export interface SharedNote {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

/** The user's own notes on a shared card. Notes are never visible to other members. */
export async function listNotes(sharedContactId: string, db: Database = getDatabase()): Promise<SharedNote[]> {
  const rows = await db.getAllAsync<{ id: string; body: string; created_at: string; updated_at: string }>(
    `SELECT id, body, created_at, updated_at FROM event_contact_notes
     WHERE shared_contact_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`,
    [sharedContactId],
  );
  return rows.map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at, updatedAt: r.updated_at }));
}

export async function addNote(eventId: string, sharedContactId: string, body: string, db: Database = getDatabase()): Promise<string> {
  const text = body.trim().slice(0, 4000);
  if (!text) throw new Error('Write something first.');
  const id = uuid();
  await insertRow('event_contact_notes', { id, event_id: eventId, shared_contact_id: sharedContactId, body: text }, db);
  return id;
}

export async function deleteNote(id: string, db: Database = getDatabase()): Promise<void> {
  await softDeleteById('event_contact_notes', id, db);
}
