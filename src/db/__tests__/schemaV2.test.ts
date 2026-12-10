import { emptyDraft } from '@/features/contacts/draft';
import { nextOccurrence } from '@/features/reminders/recurrence';
import { derivedId } from '@/lib/ids';
import { createMigratedTestDatabase, createTestDatabase } from '@/test-utils/sqlite';

import { migrate } from '../migrate';
import {
  createContact,
  deleteContact,
  getContact,
  listCompanies,
  listContacts,
  mergeContacts,
  setDealValue,
  setLeadRating,
  setLeadStatus,
} from '../repositories/contacts';
import {
  contactsForDocument,
  createDocument,
  deleteDocument,
  documentsForContact,
  linkDocument,
  listDocuments,
} from '../repositories/documents';
import { addContactToEvent, createEvent, eventFollowUpStats, getEvent } from '../repositories/events';
import { addNote, notesForEvent } from '../repositories/notes';
import {
  completeReminder,
  createReminder,
  deleteReminder,
  getReminder,
  listReminders,
  reopenReminder,
} from '../repositories/reminders';
import { createTemplate, listTemplates, updateTemplate } from '../repositories/templates';
import { MIGRATIONS } from '../schema';
import type { Database } from '../types';

jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));

let db: Database & { close(): void };

beforeEach(async () => {
  db = await createMigratedTestDatabase();
});
afterEach(() => db.close());

const queued = async (table: string) =>
  (await db.getAllAsync<{ row_id: string }>('SELECT row_id FROM sync_queue WHERE table_name = ?', [table])).map((r) => r.row_id);

describe('schema v2 upgrade', () => {
  it('upgrades a v1 database in place without losing contacts', async () => {
    const old = createTestDatabase();
    await old.execAsync(MIGRATIONS[0]);
    await old.execAsync('PRAGMA user_version = 1');
    await old.runAsync(
      `INSERT INTO contacts (id, full_name, company, lead_rating, created_at, updated_at) VALUES ('c1', 'Asha Rao', 'Acme', 'hot', '2026-01-01', '2026-01-01')`,
    );
    await old.runAsync(
      `INSERT INTO follow_up_reminders (id, title, due_at, created_at, updated_at) VALUES ('r1', 'Call', '2026-02-01T09:00:00.000Z', '2026-01-01', '2026-01-01')`,
    );

    await migrate(old);

    const c = await getContact('c1', old);
    expect(c).toMatchObject({ fullName: 'Asha Rao', company: 'Acme', leadRating: 'hot', leadStatus: 'new', dealValue: null });
    expect((await getReminder('r1', old))?.recurrence).toBe('none');
    const v = await old.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(v?.user_version).toBe(MIGRATIONS.length);
    old.close();
  });
});

describe('lead pipeline', () => {
  it('moves a lead through statuses, timestamps it and logs the change once', async () => {
    const c = await createContact(emptyDraft({ fullName: 'Ravi K' }), {}, db);
    expect(c.leadStatus).toBe('new');

    expect(await setLeadStatus(c.id, 'qualified', db)).toBe(true);
    expect(await setLeadStatus(c.id, 'qualified', db)).toBe(false); // unchanged → no-op

    const after = await getContact(c.id, db);
    expect(after?.leadStatus).toBe('qualified');
    expect(after?.statusChangedAt).toBeTruthy();
    const log = await db.getAllAsync<{ type: string; summary: string }>(
      "SELECT type, summary FROM contact_interactions WHERE contact_id = ? AND type = 'status_changed'",
      [c.id],
    );
    expect(log).toEqual([{ type: 'status_changed', summary: 'Status changed to Qualified' }]);
    expect(await queued('contacts')).toContain(c.id);
  });

  it('stores a deal value and rejects negative amounts', async () => {
    const c = await createContact(emptyDraft({ fullName: 'Deal Person' }), {}, db);
    await setDealValue(c.id, 250000, 'inr', db);
    expect(await getContact(c.id, db)).toMatchObject({ dealValue: 250000, dealCurrency: 'INR' });
    await expect(setDealValue(c.id, -5, 'INR', db)).rejects.toThrow(/positive/);
    await setDealValue(c.id, null, '', db);
    expect((await getContact(c.id, db))?.dealValue).toBeNull();
  });

  it('filters by status, priority, company and follow-up, and reports the next follow-up', async () => {
    const a = await createContact(emptyDraft({ fullName: 'A', company: 'Acme' }), {}, db);
    const b = await createContact(emptyDraft({ fullName: 'B', company: 'acme' }), {}, db);
    const c = await createContact(emptyDraft({ fullName: 'C', company: 'Zen' }), {}, db);
    await setLeadStatus(a.id, 'interested', db);
    await setLeadStatus(b.id, 'converted', db);
    await setLeadRating(c.id, 'hot', db);
    await createReminder({ contactId: a.id, title: 'late', dueAt: '2000-01-01T00:00:00.000Z' }, db);
    await createReminder({ contactId: a.id, title: 'later', dueAt: '2999-01-01T00:00:00.000Z' }, db);
    await createReminder({ contactId: b.id, title: 'future', dueAt: '2999-01-01T00:00:00.000Z' }, db);

    const names = async (q: Parameters<typeof listContacts>[0]) => (await listContacts(q, db)).map((x) => x.fullName).sort();

    expect(await names({ statuses: ['interested', 'converted'] })).toEqual(['A', 'B']);
    expect(await names({ priority: 'hot' })).toEqual(['C']);
    expect(await names({ priority: 'none' })).toEqual(['A', 'B']);
    expect(await names({ company: 'ACME' })).toEqual(['A', 'B']);
    expect(await names({ followUp: 'overdue' })).toEqual(['A']);
    expect(await names({ followUp: 'none' })).toEqual(['C']);
    expect(await names({ followUp: 'due', followUpBefore: '3000-01-01T00:00:00.000Z' })).toEqual(['A', 'B']);

    const rowA = (await listContacts({}, db)).find((x) => x.id === a.id);
    expect(rowA?.nextFollowUpAt).toBe('2000-01-01T00:00:00.000Z');
    expect(await listCompanies(db)).toEqual([
      { company: expect.stringMatching(/acme/i), count: 2 },
      { company: 'Zen', count: 1 },
    ]);
  });

  it('merging keeps the further-along status, fills a missing deal and re-points document links', async () => {
    const primary = await createContact(emptyDraft({ fullName: 'Primary' }), {}, db);
    const dup = await createContact(emptyDraft({ fullName: 'Dup' }), {}, db);
    await setLeadStatus(primary.id, 'contacted', db);
    await setLeadStatus(dup.id, 'proposal_sent', db);
    await setDealValue(dup.id, 1000, 'USD', db);
    const doc = await createDocument(
      { title: 'Brochure', category: '', company: '', fileName: 'b.pdf', mimeType: 'application/pdf', sizeBytes: 10, localUri: 'file:///b.pdf' },
      db,
    );
    await linkDocument(doc, primary.id, db);
    await linkDocument(doc, dup.id, db);

    await mergeContacts(primary.id, dup.id, emptyDraft({ fullName: 'Primary' }), db);

    expect(await getContact(primary.id, db)).toMatchObject({ leadStatus: 'proposal_sent', dealValue: 1000, dealCurrency: 'USD' });
    const links = await db.getAllAsync<{ contact_id: string }>(
      'SELECT contact_id FROM document_links WHERE document_id = ? AND deleted_at IS NULL',
      [doc],
    );
    expect(links).toEqual([{ contact_id: primary.id }]);
  });

  it('deleting a contact soft-deletes its document links', async () => {
    const c = await createContact(emptyDraft({ fullName: 'Gone' }), {}, db);
    const doc = await createDocument(
      { title: 'Doc', category: '', company: '', fileName: 'd.pdf', mimeType: 'application/pdf', sizeBytes: 1, localUri: 'file:///d.pdf' },
      db,
    );
    await linkDocument(doc, c.id, db);
    await deleteContact(c.id, db);
    const live = await db.getAllAsync('SELECT id FROM document_links WHERE deleted_at IS NULL');
    expect(live).toHaveLength(0);
  });
});

describe('recurring reminders', () => {
  it('computes the next occurrence after now, keeping time of day and month-end', () => {
    const due = new Date(2026, 0, 31, 9, 30); // 31 Jan 09:30 local
    expect(nextOccurrence(due, 'none', due)).toBeNull();
    expect(nextOccurrence(due, 'daily', due)).toEqual(new Date(2026, 1, 1, 9, 30));
    expect(nextOccurrence(due, 'weekly', due)).toEqual(new Date(2026, 1, 7, 9, 30));
    expect(nextOccurrence(due, 'monthly', due)).toEqual(new Date(2026, 1, 28, 9, 30));
    // Completed late: skips past occurrences rather than creating overdue ones.
    expect(nextOccurrence(due, 'monthly', new Date(2026, 3, 1))).toEqual(new Date(2026, 3, 30, 9, 30));
    expect(nextOccurrence(due, 'daily', new Date(2026, 1, 3, 12))).toEqual(new Date(2026, 1, 4, 9, 30));
  });

  it('completing a recurring reminder creates exactly one successor with a derived id', async () => {
    const id = await createReminder(
      { contactId: null, title: 'Weekly check-in', dueAt: new Date(2026, 0, 5, 10).toISOString(), recurrence: 'weekly' },
      db,
    );
    const nextId = await completeReminder(id, db, new Date(2026, 0, 5, 11));
    expect(nextId).toBe(derivedId(`${id}:next`));
    // A second completion (e.g. from the notification action) does not duplicate it.
    expect(await completeReminder(id, db, new Date(2026, 0, 5, 12))).toBe(nextId);

    const pending = await listReminders({ status: 'pending' }, db);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ id: nextId, title: 'Weekly check-in', recurrence: 'weekly' });
    expect(new Date(pending[0].dueAt)).toEqual(new Date(2026, 0, 12, 10));
    expect((await getReminder(id, db))?.status).toBe('done');
  });

  it('undo then complete again brings the next occurrence back', async () => {
    const id = await createReminder(
      { contactId: null, title: 'Monthly report', dueAt: new Date(2026, 0, 5, 9).toISOString(), recurrence: 'monthly' },
      db,
    );
    const nextId = (await completeReminder(id, db, new Date(2026, 0, 5, 12)))!;
    // Undo: reopen the original and remove the successor.
    await reopenReminder(id, db);
    await deleteReminder(nextId, db);
    expect(await listReminders({ status: 'pending' }, db)).toHaveLength(1);

    expect(await completeReminder(id, db, new Date(2026, 0, 6, 12))).toBe(nextId);
    const pending = await listReminders({ status: 'pending' }, db);
    expect(pending.map((r) => r.id)).toEqual([nextId]);
    expect(new Date(pending[0].dueAt)).toEqual(new Date(2026, 1, 5, 9));
  });

  it('one-off reminders create no successor', async () => {
    const id = await createReminder({ contactId: null, title: 'Once', dueAt: '2026-01-05T10:00:00.000Z' }, db);
    expect(await completeReminder(id, db)).toBeNull();
    expect(await listReminders({ status: 'pending' }, db)).toHaveLength(0);
  });

  it('derivedId is stable, UUID-shaped and distinct per seed', () => {
    const a = derivedId('3b241101-e2bb-4255-8caf-4136c566a962:next');
    expect(a).toBe(derivedId('3b241101-e2bb-4255-8caf-4136c566a962:next'));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(derivedId('x:next')).not.toBe(derivedId('y:next'));
  });
});

describe('events', () => {
  it('stores exhibition, category and private notes', async () => {
    const id = await createEvent(
      { name: 'Day 1', exhibition: 'IMTEX 2027', category: 'Trade show', location: 'Bengaluru', description: '', notes: 'Hall 3', startsOn: null, endsOn: null },
      db,
    );
    expect(await getEvent(id, db)).toMatchObject({ exhibition: 'IMTEX 2027', category: 'Trade show', notes: 'Hall 3' });
  });

  it('counts pending, overdue and done follow-ups for the event leads only', async () => {
    const ev = await createEvent({ name: 'Expo', location: '', description: '', startsOn: null, endsOn: null }, db);
    const inEvent = await createContact(emptyDraft({ fullName: 'Lead' }), {}, db);
    const outside = await createContact(emptyDraft({ fullName: 'Other' }), {}, db);
    await addContactToEvent(ev, inEvent.id, '', db);
    await createReminder({ contactId: inEvent.id, title: 'late', dueAt: '2000-01-01T00:00:00.000Z' }, db);
    await createReminder({ contactId: inEvent.id, title: 'soon', dueAt: '2999-01-01T00:00:00.000Z' }, db);
    const done = await createReminder({ contactId: inEvent.id, title: 'done', dueAt: '2000-01-01T00:00:00.000Z' }, db);
    await completeReminder(done, db);
    await createReminder({ contactId: outside.id, title: 'not counted', dueAt: '2000-01-01T00:00:00.000Z' }, db);

    expect(await eventFollowUpStats(ev, db)).toEqual({ pending: 2, overdue: 1, done: 1 });
  });

  it('links voice and meeting notes to an event', async () => {
    const ev = await createEvent({ name: 'Expo', location: '', description: '', startsOn: null, endsOn: null }, db);
    const c = await createContact(emptyDraft({ fullName: 'Lead' }), {}, db);
    await addNote({ contactId: c.id, kind: 'voice', body: '', audioLocalUri: 'file:///a.m4a', durationMs: 4000, eventId: ev }, db);
    await addNote({ contactId: c.id, kind: 'text', body: 'Not at the event' }, db);
    const notes = await notesForEvent(ev, db);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ kind: 'voice', eventId: ev });
  });
});

describe('templates and documents', () => {
  it('validates and trims templates', async () => {
    await expect(createTemplate({ name: ' ', channel: 'any', subject: '', body: 'x' }, db)).rejects.toThrow(/name/);
    await expect(createTemplate({ name: 'x', channel: 'any', subject: '', body: '  ' }, db)).rejects.toThrow(/text/);
    const id = await createTemplate({ name: ' Thanks ', channel: 'whatsapp', subject: '', body: ' Hi {first_name} ' }, db);
    await updateTemplate(id, { name: 'Thanks', channel: 'email', subject: 'Great meeting', body: 'Hi {first_name}' }, db);
    expect(await listTemplates(db)).toEqual([
      expect.objectContaining({ id, name: 'Thanks', channel: 'email', subject: 'Great meeting', body: 'Hi {first_name}' }),
    ]);
    expect(await queued('message_templates')).toEqual([id]);
  });

  it('finds documents linked to a contact or about their company', async () => {
    const c = await createContact(emptyDraft({ fullName: 'Buyer', company: 'Acme Corp' }), {}, db);
    const linked = await createDocument(
      { title: 'Price list', category: 'Pricing', company: '', fileName: 'p.pdf', mimeType: 'application/pdf', sizeBytes: 5, localUri: 'file:///p.pdf' },
      db,
    );
    const companyDoc = await createDocument(
      { title: 'Acme deck', category: 'Decks', company: 'acme corp', fileName: 'a.pptx', mimeType: 'application/vnd.ms-powerpoint', sizeBytes: 9, localUri: 'file:///a.pptx' },
      db,
    );
    await createDocument(
      { title: 'Unrelated', category: '', company: 'Other', fileName: 'u.pdf', mimeType: 'application/pdf', sizeBytes: 1, localUri: 'file:///u.pdf' },
      db,
    );
    await linkDocument(linked, c.id, db);

    const docs = await documentsForContact(c.id, c.company, db);
    expect(docs.map((d) => [d.id, d.linked])).toEqual([
      [linked, true],
      [companyDoc, false],
    ]);
    expect((await listDocuments({ search: 'deck' }, db)).map((d) => d.id)).toEqual([companyDoc]);
    expect((await listDocuments({ category: 'Pricing' }, db)).map((d) => d.id)).toEqual([linked]);

    expect((await contactsForDocument(linked, db)).map((x) => x.id)).toEqual([c.id]);
    expect(await linkDocument(linked, c.id, db)).toBeTruthy(); // linking twice keeps one link
    expect(await contactsForDocument(linked, db)).toHaveLength(1);

    expect(await deleteDocument(linked, db)).toBe('file:///p.pdf');
    expect(await contactsForDocument(linked, db)).toHaveLength(0);
    expect((await documentsForContact(c.id, '', db)).length).toBe(0);
  });
});
