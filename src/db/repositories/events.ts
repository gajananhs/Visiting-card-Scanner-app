import { uuid } from '@/lib/ids';
import type { NetworkingEvent } from '@/types/models';

import { getDatabase } from '../client';
import { mapEvent, type EventRow } from '../mappers';
import { insertRow, softDeleteWhere, updateRow } from '../mutations';
import type { Database } from '../types';

export interface EventWithCount extends NetworkingEvent {
  contactCount: number;
}

export async function listEvents(db: Database = getDatabase()): Promise<EventWithCount[]> {
  const rows = await db.getAllAsync<EventRow & { contact_count: number }>(
    `SELECT e.*, (SELECT COUNT(*) FROM event_contacts ec JOIN contacts c ON c.id = ec.contact_id
        WHERE ec.event_id = e.id AND ec.deleted_at IS NULL AND c.deleted_at IS NULL) AS contact_count
     FROM networking_events e WHERE e.deleted_at IS NULL
     ORDER BY COALESCE(e.starts_on, e.created_at) DESC`,
  );
  return rows.map((r) => ({ ...mapEvent(r), contactCount: r.contact_count }));
}

export async function getEvent(id: string, db: Database = getDatabase()): Promise<NetworkingEvent | null> {
  const row = await db.getFirstAsync<EventRow>('SELECT * FROM networking_events WHERE id = ? AND deleted_at IS NULL', [id]);
  return row ? mapEvent(row) : null;
}

export interface EventInput {
  name: string;
  location: string;
  description: string;
  startsOn: string | null;
  endsOn: string | null;
  exhibition?: string;
  category?: string;
  notes?: string;
  organizer?: string;
  startTime?: string;
  endTime?: string;
  address?: string;
  city?: string;
  website?: string;
  registrationUrl?: string;
  contactPhone?: string;
  contactEmail?: string;
  /** `undefined` keeps the current poster; `null` removes it; a URI sets a new one. */
  posterLocalUri?: string | null;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const time = (v: string | undefined) => (v && TIME.test(v.trim()) ? v.trim() : '');

function eventRow(input: EventInput) {
  const row: Record<string, string | null> = {
    name: input.name.trim(),
    location: input.location.trim(),
    description: input.description.trim(),
    starts_on: input.startsOn,
    ends_on: input.endsOn,
    exhibition: (input.exhibition ?? '').trim(),
    category: (input.category ?? '').trim(),
    notes: (input.notes ?? '').trim(),
    organizer: (input.organizer ?? '').trim(),
    start_time: time(input.startTime),
    end_time: time(input.endTime),
    address: (input.address ?? '').trim(),
    city: (input.city ?? '').trim(),
    website: (input.website ?? '').trim(),
    registration_url: (input.registrationUrl ?? '').trim(),
    contact_phone: (input.contactPhone ?? '').trim(),
    contact_email: (input.contactEmail ?? '').trim(),
  };
  if (input.posterLocalUri !== undefined) {
    row.poster_local_uri = input.posterLocalUri;
    // A new (or removed) poster is uploaded again on the next sync.
    row.poster_path = null;
  }
  return row;
}

export async function createEvent(input: EventInput, db: Database = getDatabase()): Promise<string> {
  const id = uuid();
  await insertRow('networking_events', { id, ...eventRow(input) }, db);
  return id;
}

export async function updateEvent(id: string, input: EventInput, db: Database = getDatabase()) {
  await updateRow('networking_events', id, eventRow(input), db);
}

export async function deleteEvent(id: string, db: Database = getDatabase()) {
  await db.withTransactionAsync(async () => {
    await softDeleteWhere('event_contacts', 'event_id = ?', [id], db);
    await softDeleteWhere('networking_events', 'id = ?', [id], db);
  });
}

export async function addContactToEvent(eventId: string, contactId: string, notes = '', db: Database = getDatabase()) {
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM event_contacts WHERE event_id = ? AND contact_id = ? AND deleted_at IS NULL',
    [eventId, contactId],
  );
  if (existing) return existing.id;
  const id = uuid();
  await insertRow('event_contacts', { id, event_id: eventId, contact_id: contactId, notes }, db);
  return id;
}

export async function removeContactFromEvent(eventId: string, contactId: string, db: Database = getDatabase()) {
  await softDeleteWhere('event_contacts', 'event_id = ? AND contact_id = ?', [eventId, contactId], db);
}

export async function eventsForContact(contactId: string, db: Database = getDatabase()): Promise<NetworkingEvent[]> {
  const rows = await db.getAllAsync<EventRow>(
    `SELECT e.* FROM event_contacts ec JOIN networking_events e ON e.id = ec.event_id
     WHERE ec.contact_id = ? AND ec.deleted_at IS NULL AND e.deleted_at IS NULL ORDER BY e.starts_on DESC`,
    [contactId],
  );
  return rows.map(mapEvent);
}

/** Distinct event categories already used, for suggestions. */
export async function listEventCategories(db: Database = getDatabase()): Promise<string[]> {
  const rows = await db.getAllAsync<{ category: string }>(
    `SELECT DISTINCT category FROM networking_events WHERE deleted_at IS NULL AND category <> '' ORDER BY category COLLATE NOCASE`,
  );
  return rows.map((r) => r.category);
}

/** Follow-up workload for an event's leads: pending reminders, overdue ones, and leads with none. */
export async function eventFollowUpStats(
  eventId: string,
  db: Database = getDatabase(),
  now: string = new Date().toISOString(),
): Promise<{ pending: number; overdue: number; done: number }> {
  const r = await db.getFirstAsync<{ pending: number | null; overdue: number | null; done: number | null }>(
    `SELECT
       SUM(CASE WHEN r.status = 'pending' THEN 1 ELSE 0 END) AS pending,
       SUM(CASE WHEN r.status = 'pending' AND r.due_at < ? THEN 1 ELSE 0 END) AS overdue,
       SUM(CASE WHEN r.status = 'done' THEN 1 ELSE 0 END) AS done
     FROM follow_up_reminders r
     JOIN event_contacts ec ON ec.contact_id = r.contact_id AND ec.event_id = ? AND ec.deleted_at IS NULL
     JOIN contacts c ON c.id = r.contact_id AND c.deleted_at IS NULL
     WHERE r.deleted_at IS NULL`,
    [now, eventId],
  );
  return { pending: r?.pending ?? 0, overdue: r?.overdue ?? 0, done: r?.done ?? 0 };
}

/** When each contact was added to the event (the capture time at the event). */
export async function eventCaptureTimes(eventId: string, db: Database = getDatabase()): Promise<Map<string, string>> {
  const rows = await db.getAllAsync<{ contact_id: string; created_at: string }>(
    'SELECT contact_id, MIN(created_at) AS created_at FROM event_contacts WHERE event_id = ? AND deleted_at IS NULL GROUP BY contact_id',
    [eventId],
  );
  return new Map(rows.map((r) => [r.contact_id, r.created_at]));
}

/** Event names per contact, for exports. */
export async function eventNamesByContact(contactIds: string[], db: Database = getDatabase()): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (let i = 0; i < contactIds.length; i += 400) {
    const ids = contactIds.slice(i, i + 400);
    const rows = await db.getAllAsync<{ contact_id: string; name: string }>(
      `SELECT ec.contact_id, e.name FROM event_contacts ec JOIN networking_events e ON e.id = ec.event_id
       WHERE ec.contact_id IN (${ids.map(() => '?').join(',')}) AND ec.deleted_at IS NULL AND e.deleted_at IS NULL
       ORDER BY e.starts_on`,
      ids,
    );
    for (const r of rows) out.set(r.contact_id, [...(out.get(r.contact_id) ?? []), r.name]);
  }
  return out;
}
