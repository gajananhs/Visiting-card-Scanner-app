import { createMigratedTestDatabase, createTestDatabase } from '@/test-utils/sqlite';

import { migrate } from '../migrate';
import {
  addNote,
  deleteNote,
  eventsSharedTo,
  listNotes,
  listOwnShared,
  pendingSharedIds,
  shareContactWithEvent,
  unshare,
  updateShared,
} from '../repositories/sharedContacts';
import { MIGRATIONS } from '../schema';
import type { Database } from '../types';

jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));
jest.mock('@/services/files', () => ({
  fileExists: (uri: string | null) => !!uri && uri.startsWith('file:///cards/'),
  persistFile: jest.fn(async (_src: string, _area: string, name: string) => `file:///cards/${name}.jpg`),
}));

const now = '2027-01-20T10:00:00.000Z';

async function seedContact(db: Database, id: string, extra = '') {
  await db.runAsync(
    `INSERT INTO contacts (id, full_name, company, job_title, phones, emails, websites, notes, city, lead_status, created_at, updated_at)
     VALUES (?, 'Priya Sharma', 'Acme', 'CTO', '[{"kind":"mobile","value":"+91 90000 00001"}]', '[{"kind":"work","value":"priya@acme.test"}]',
             '[{"value":"https://acme.test"}]', ?, 'Pune', 'interested', ?, ?)`,
    [id, `PRIVATE NOTE ${extra}`, now, now],
  );
  await db.runAsync(
    `INSERT INTO contact_card_images (id, contact_id, side, local_uri, created_at, updated_at) VALUES (?, ?, 'front', 'file:///cards/front.jpg', ?, ?)`,
    [`img-${id}`, id, now, now],
  );
}

describe('schema v4: collaborative events', () => {
  it('upgrades a v3 database and keeps existing rows', async () => {
    const old = createTestDatabase();
    for (let i = 0; i < 3; i++) await old.execAsync(MIGRATIONS[i]);
    await old.execAsync('PRAGMA user_version = 3');
    await old.runAsync("INSERT INTO contacts (id, full_name, created_at, updated_at) VALUES ('c1', 'Kept', ?, ?)", [now, now]);
    await migrate(old);
    expect(await old.getFirstAsync<{ full_name: string }>("SELECT full_name FROM contacts WHERE id = 'c1'")).toEqual({ full_name: 'Kept' });
    expect(await old.getAllAsync('SELECT * FROM event_shared_contacts')).toEqual([]);
    expect(await old.getAllAsync('SELECT * FROM event_contact_notes')).toEqual([]);
    old.close();
  });
});

describe('sharing a contact with an event', () => {
  let db: Database & { close(): void };
  beforeEach(async () => {
    db = await createMigratedTestDatabase();
    await seedContact(db, 'c1');
  });
  afterEach(() => db.close());

  it('copies only the shareable fields, with a separate image, and queues it for upload', async () => {
    const res = await shareContactWithEvent('e1', 'c1', db);
    expect(res.alreadyShared).toBe(false);
    const row = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM event_shared_contacts WHERE id = ?', [res.id]);
    expect(row).toMatchObject({
      event_id: 'e1',
      source_contact_id: 'c1',
      full_name: 'Priya Sharma',
      company: 'Acme',
      job_title: 'CTO',
      city: 'Pune',
      lead_status: 'interested',
      card_image_local_uri: `file:///cards/shared-${res.id}.jpg`,
      card_image_path: null,
    });
    // Private fields never leave the contact.
    expect(Object.keys(row!)).not.toContain('notes');
    expect(JSON.stringify(row)).not.toContain('PRIVATE NOTE');
    expect(await pendingSharedIds(db)).toEqual(new Set([res.id]));
    expect(await eventsSharedTo('c1', db)).toEqual(['e1']);
  });

  it('does not create a duplicate when the same contact is shared again', async () => {
    const first = await shareContactWithEvent('e1', 'c1', db);
    const again = await shareContactWithEvent('e1', 'c1', db);
    expect(again).toEqual({ id: first.id, alreadyShared: true });
    expect(await listOwnShared('e1', db)).toHaveLength(1);
    // A different event is a separate share.
    await shareContactWithEvent('e2', 'c1', db);
    expect((await eventsSharedTo('c1', db)).sort()).toEqual(['e1', 'e2']);
  });

  it('lets the scanner edit and withdraw the card; other contacts are never touched', async () => {
    await seedContact(db, 'c2', 'two');
    const { id } = await shareContactWithEvent('e1', 'c1', db);
    await updateShared(id, { jobTitle: 'Chief Technology Officer', leadStatus: 'qualified' }, db);
    const [edited] = await listOwnShared('e1', db);
    expect(edited).toMatchObject({ jobTitle: 'Chief Technology Officer', leadStatus: 'qualified' });
    expect(await db.getFirstAsync('SELECT job_title FROM contacts WHERE id = ?', ['c1'])).toEqual({ job_title: 'CTO' });
    await unshare(id, db);
    expect(await listOwnShared('e1', db)).toEqual([]);
    expect(await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM event_shared_contacts WHERE source_contact_id = 'c2'")).toEqual({ n: 0 });
  });

  it('keeps private notes on a shared card in their own synced table', async () => {
    const { id } = await shareContactWithEvent('e1', 'c1', db);
    const noteId = await addNote('e1', id, '  Follow up on pricing  ', db);
    expect(await listNotes(id, db)).toMatchObject([{ id: noteId, body: 'Follow up on pricing' }]);
    expect(await db.getFirstAsync("SELECT 1 AS q FROM sync_queue WHERE table_name = 'event_contact_notes' AND row_id = ?", [noteId])).toEqual({ q: 1 });
    await expect(addNote('e1', id, '   ', db)).rejects.toThrow();
    await deleteNote(noteId, db);
    expect(await listNotes(id, db)).toEqual([]);
  });

  it('refuses to share a contact that does not exist', async () => {
    await expect(shareContactWithEvent('e1', 'missing', db)).rejects.toThrow(/no longer exists/);
  });
});
