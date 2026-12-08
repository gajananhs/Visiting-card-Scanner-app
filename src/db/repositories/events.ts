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
}

export async function createEvent(input: EventInput, db: Database = getDatabase()): Promise<string> {
  const id = uuid();
  await insertRow(
    'networking_events',
    {
      id,
      name: input.name.trim(),
      location: input.location.trim(),
      description: input.description.trim(),
      starts_on: input.startsOn,
      ends_on: input.endsOn,
    },
    db,
  );
  return id;
}

export async function updateEvent(id: string, input: EventInput, db: Database = getDatabase()) {
  await updateRow(
    'networking_events',
    id,
    {
      name: input.name.trim(),
      location: input.location.trim(),
      description: input.description.trim(),
      starts_on: input.startsOn,
      ends_on: input.endsOn,
    },
    db,
  );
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
