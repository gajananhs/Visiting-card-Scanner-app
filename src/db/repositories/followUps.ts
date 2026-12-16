import { statusBefore, sortRecords } from '@/features/followups/history';
import type { FollowUpStatus } from '@/features/followups/status';
import type { FollowUpRecord } from '@/features/followups/types';
import { uuid } from '@/lib/ids';

import { getDatabase } from '../client';
import { insertRow } from '../mutations';
import type { BindValue, Database } from '../types';

/**
 * Follow-up history, saved on the phone first and synced:
 *   contact_follow_ups        the user's own (private) contacts
 *   event_contact_follow_ups  records this user made on cards shared with an
 *                             event; other members' records are read live
 * Records are only ever added, never edited. Deleting a contact deletes its
 * private records with it; merging contacts moves them.
 */

interface PrivateRow {
  id: string;
  user_id: string | null;
  contact_id: string;
  status: string;
  previous_status: string | null;
  notes: string;
  followed_up_at: string;
  next_follow_up_at: string | null;
  created_at: string;
}

interface SharedRow {
  id: string;
  user_id: string | null;
  event_id: string;
  shared_contact_id: string;
  actor_name: string;
  status: string;
  previous_status: string | null;
  notes: string;
  followed_up_at: string;
  next_follow_up_at: string | null;
  recorded_at: string | null;
  created_at: string;
}

const mapPrivate = (r: PrivateRow): FollowUpRecord => ({
  id: r.id,
  subjectId: r.contact_id,
  eventId: null,
  userId: r.user_id,
  actorName: '',
  status: r.status,
  previousStatus: r.previous_status,
  notes: r.notes,
  followedUpAt: r.followed_up_at,
  nextFollowUpAt: r.next_follow_up_at,
  recordedAt: r.created_at,
  createdAt: r.created_at,
});

export const mapSharedFollowUp = (r: SharedRow): FollowUpRecord => ({
  id: r.id,
  subjectId: r.shared_contact_id,
  eventId: r.event_id,
  userId: r.user_id,
  actorName: r.actor_name ?? '',
  status: r.status,
  previousStatus: r.previous_status,
  notes: r.notes ?? '',
  followedUpAt: r.followed_up_at,
  nextFollowUpAt: r.next_follow_up_at,
  recordedAt: r.recorded_at,
  createdAt: r.created_at,
});

export interface NewFollowUp {
  status: FollowUpStatus;
  notes: string;
  followedUpAt: Date;
  nextFollowUpAt: Date | null;
}

function validate(input: NewFollowUp, now: Date): { notes: string; at: string; next: string | null } {
  if (!/^[a-z][a-z_]{0,39}$/.test(input.status)) throw new Error('Choose a status.');
  const at = input.followedUpAt;
  if (!Number.isFinite(at.getTime())) throw new Error('Choose when the follow-up happened.');
  if (at.getTime() > now.getTime() + 60_000) throw new Error('The follow-up date cannot be in the future.');
  const next = input.nextFollowUpAt;
  if (next && !Number.isFinite(next.getTime())) throw new Error('Choose a valid next follow-up date.');
  if (next && next.getTime() <= at.getTime()) throw new Error('The next follow-up must be after this one.');
  return { notes: input.notes.trim().slice(0, 4000), at: at.toISOString(), next: next ? next.toISOString() : null };
}

/* ---------------------------------- private --------------------------------- */

export async function listContactFollowUps(contactId: string, db: Database = getDatabase()): Promise<FollowUpRecord[]> {
  const rows = await db.getAllAsync<PrivateRow>(
    'SELECT * FROM contact_follow_ups WHERE contact_id = ? AND deleted_at IS NULL',
    [contactId],
  );
  return sortRecords(rows.map(mapPrivate));
}

/** Adds a record to the contact's history. Returns its id and the status it changed from. */
export async function recordContactFollowUp(
  contactId: string,
  input: NewFollowUp,
  db: Database = getDatabase(),
  now: Date = new Date(),
): Promise<{ id: string; previousStatus: string }> {
  const v = validate(input, now);
  const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM contacts WHERE id = ? AND deleted_at IS NULL', [contactId]);
  if (!exists) throw new Error('This contact no longer exists.');
  const previousStatus = statusBefore(await listContactFollowUps(contactId, db), v.at);
  const id = uuid();
  await insertRow(
    'contact_follow_ups',
    {
      id,
      contact_id: contactId,
      status: input.status,
      previous_status: previousStatus,
      notes: v.notes,
      followed_up_at: v.at,
      next_follow_up_at: v.next,
    },
    db,
  );
  return { id, previousStatus };
}

/** Current status for many contacts at once (contacts without records are absent). */
export async function currentStatuses(contactIds: string[], db: Database = getDatabase()): Promise<Map<string, FollowUpRecord>> {
  const out = new Map<string, FollowUpRecord>();
  for (let i = 0; i < contactIds.length; i += 400) {
    const chunk = contactIds.slice(i, i + 400);
    const rows = await db.getAllAsync<PrivateRow>(
      `SELECT * FROM contact_follow_ups WHERE deleted_at IS NULL AND contact_id IN (${chunk.map(() => '?').join(',')})`,
      chunk as BindValue[],
    );
    for (const r of sortRecords(rows.map(mapPrivate))) {
      if (!out.has(r.subjectId)) out.set(r.subjectId, r);
    }
  }
  return out;
}

/* ---------------------------------- shared ---------------------------------- */

/**
 * Records a follow-up on a card shared with an event. Saved here and queued;
 * the server checks membership, names the author from the verified token and
 * works out the previous status when it arrives. `known` is what this phone
 * currently knows of the card's history, for an immediate optimistic display.
 */
export async function recordSharedFollowUp(
  eventId: string,
  sharedContactId: string,
  input: NewFollowUp,
  known: FollowUpRecord[],
  db: Database = getDatabase(),
  now: Date = new Date(),
): Promise<{ id: string; previousStatus: string }> {
  const v = validate(input, now);
  const previousStatus = statusBefore(known, v.at);
  const id = uuid();
  await insertRow(
    'event_contact_follow_ups',
    {
      id,
      event_id: eventId,
      shared_contact_id: sharedContactId,
      actor_name: '',
      status: input.status,
      previous_status: previousStatus,
      notes: v.notes,
      followed_up_at: v.at,
      next_follow_up_at: v.next,
      recorded_at: null,
    },
    db,
  );
  return { id, previousStatus };
}

/** This user's records on one shared card (uploaded or not). */
export async function listOwnSharedFollowUps(sharedContactId: string, db: Database = getDatabase()): Promise<FollowUpRecord[]> {
  const rows = await db.getAllAsync<SharedRow>(
    'SELECT * FROM event_contact_follow_ups WHERE shared_contact_id = ? AND deleted_at IS NULL',
    [sharedContactId],
  );
  return sortRecords(rows.map(mapSharedFollowUp));
}

/** This user's records in one event that are still waiting to upload. */
export async function pendingSharedFollowUps(eventId: string, db: Database = getDatabase()): Promise<FollowUpRecord[]> {
  const rows = await db.getAllAsync<SharedRow>(
    `SELECT f.* FROM event_contact_follow_ups f
     WHERE f.event_id = ? AND f.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM sync_queue q WHERE q.table_name = 'event_contact_follow_ups' AND q.row_id = f.id)`,
    [eventId],
  );
  return sortRecords(rows.map(mapSharedFollowUp)).map((r) => ({ ...r, pending: true }));
}

export async function pendingSharedFollowUpIds(db: Database = getDatabase()): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ row_id: string }>(
    "SELECT row_id FROM sync_queue WHERE table_name = 'event_contact_follow_ups'",
  );
  return new Set(rows.map((r) => r.row_id));
}
