import { addContactToEvent, createEvent, eventNamesByContact, getEvent, listEvents, updateEvent } from '@/db/repositories/events';
import { createContact, listContacts, setDealValue, setLeadStatus } from '@/db/repositories/contacts';
import { addNote, logInteraction, notesAndActivityFor } from '@/db/repositories/notes';
import type { Database } from '@/db/types';
import { emptyDraft } from '@/features/contacts/draft';
import { createMigratedTestDatabase } from '@/test-utils/sqlite';

import { EXPORT_COLUMNS } from '../csv';
import { buildExportSheets, formatNoteLine, type ExportData } from '../exportModel';
import { buildXlsx, readXlsx } from '../xlsx';

jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));

let db: Database & { close(): void };
beforeEach(async () => {
  db = await createMigratedTestDatabase();
});
afterEach(() => db.close());

async function seed(): Promise<ExportData> {
  const eventId = await createEvent({ name: 'Fake Expo 2026', location: 'Hall 1', description: 'Trade fair', startsOn: null, endsOn: null }, db);
  await updateEvent(
    eventId,
    { name: 'Fake Expo 2026', location: 'Hall 1', description: 'Trade fair', exhibition: 'Fake Fair', category: 'Trade show', notes: 'SECRET personal note', startsOn: null, endsOn: null },
    db,
  );
  const a = (await createContact(emptyDraft({ fullName: 'Test Lead A', company: 'Demo Co' }), {}, db)).id;
  const b = (await createContact(emptyDraft({ fullName: 'Test Lead B' }), {}, db)).id;
  await createContact(emptyDraft({ fullName: 'Not In Event' }), {}, db);
  await addContactToEvent(eventId, a, '', db);
  await addContactToEvent(eventId, b, '', db);
  await setLeadStatus(a, 'qualified', db);
  await setDealValue(a, 250000, 'INR', db);
  await addNote({ contactId: a, kind: 'text', body: 'Wants pricing', eventId }, db);
  await logInteraction(a, 'call', 'Called about demo', db);

  const contacts = await listContacts({ eventId, sort: 'name' }, db);
  const ids = contacts.map((c) => c.id);
  const { notes, activity } = await notesAndActivityFor(ids, db);
  return {
    contacts,
    notes,
    activity,
    eventsByContact: await eventNamesByContact(ids, db),
    event: await getEvent(eventId, db),
    eventNames: new Map((await listEvents(db)).map((e) => [e.id, e.name])),
  };
}

describe('event export workbook', () => {
  it('builds leads, notes & activity and event sheets from real rows', async () => {
    const data = await seed();
    expect(data.contacts.map((c) => c.fullName)).toEqual(['Test Lead A', 'Test Lead B']);
    const sheets = buildExportSheets(data);
    expect(sheets.map((s) => s.name)).toEqual(['Leads', 'Notes & activity', 'Event']);

    const leads = sheets[0];
    const col = (row: number, name: (typeof EXPORT_COLUMNS)[number]) => leads.rows[row][leads.headers.indexOf(name)];
    expect(col(0, 'Lead status')).toBe('Qualified');
    expect(col(0, 'Deal value')).toBe(250000);
    expect(col(0, 'Events')).toBe('Fake Expo 2026');
    expect(String(col(0, 'Meeting notes'))).toContain('Wants pricing');
    expect(col(1, 'Lead status')).toBe('New');

    const activity = sheets[1];
    const kinds = activity.rows.map((r) => r[4]);
    expect(kinds).toEqual(expect.arrayContaining(['Note', 'Call', 'Status change']));
    expect(activity.rows.find((r) => r[4] === 'Note')?.[6]).toBe('Fake Expo 2026');

    const event = sheets[2];
    const flat = JSON.stringify(event.rows);
    expect(flat).toContain('Fake Fair');
    expect(flat).toContain('Trade show');
    expect(flat).not.toContain('SECRET');
    expect(event.rows.find((r) => r[0] === 'Qualified')?.[1]).toBe(1);

    // And the workbook survives a write/read round trip.
    const back = readXlsx(buildXlsx(sheets));
    expect(back.headers).toEqual([...EXPORT_COLUMNS]);
    expect(back.rows).toHaveLength(2);
  });

  it('describes voice notes without transcribing them', () => {
    const line = formatNoteLine({
      id: 'n',
      contactId: 'c',
      kind: 'voice',
      body: '',
      audioLocalUri: null,
      audioStoragePath: null,
      durationMs: 83_000,
      transcript: null,
      eventId: null,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      deletedAt: null,
    } as never);
    expect(line).toMatch(/Voice note \(1:23\)$/);
  });
});
