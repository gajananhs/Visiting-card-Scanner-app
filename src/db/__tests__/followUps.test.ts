import { createMigratedTestDatabase, createTestDatabase } from '@/test-utils/sqlite';

import { migrate } from '../migrate';
import { deleteContact, listContacts } from '../repositories/contacts';
import {
  currentStatuses,
  listContactFollowUps,
  listOwnSharedFollowUps,
  pendingSharedFollowUps,
  recordContactFollowUp,
  recordSharedFollowUp,
} from '../repositories/followUps';
import { shareContactWithEvent } from '../repositories/sharedContacts';
import { MIGRATIONS } from '../schema';
import type { Database } from '../types';

jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));
jest.mock('@/services/files', () => ({
  fileExists: () => false,
  persistFile: jest.fn(),
}));

const T0 = '2027-01-20T10:00:00.000Z';
const at = (iso: string) => new Date(iso);
const NOW = at('2027-02-01T12:00:00.000Z');

async function seedContact(db: Database, id: string, name = 'Priya Sharma') {
  await db.runAsync(`INSERT INTO contacts (id, full_name, company, created_at, updated_at) VALUES (?, ?, 'Acme', ?, ?)`, [
    id,
    name,
    T0,
    T0,
  ]);
}

describe('schema v5: follow-ups', () => {
  it('upgrades a v4 database: shared cards keep their rows and become origin "share"', async () => {
    const old = createTestDatabase();
    for (let i = 0; i < 4; i++) await old.execAsync(MIGRATIONS[i]);
    await old.execAsync('PRAGMA user_version = 4');
    await old.runAsync("INSERT INTO contacts (id, full_name, created_at, updated_at) VALUES ('c1', 'Kept', ?, ?)", [T0, T0]);
    await old.runAsync(
      `INSERT INTO event_shared_contacts (id, event_id, source_contact_id, full_name, scanned_at, created_at, updated_at)
       VALUES ('s1', 'e1', 'c1', 'Kept', ?, ?, ?)`,
      [T0, T0, T0],
    );
    await migrate(old);
    expect(await old.getFirstAsync("SELECT origin FROM event_shared_contacts WHERE id = 's1'")).toEqual({ origin: 'share' });
    expect(await old.getAllAsync('SELECT * FROM contact_follow_ups')).toEqual([]);
    expect(await old.getAllAsync('SELECT * FROM event_contact_follow_ups')).toEqual([]);
    old.close();
  });
});

describe('private follow-ups', () => {
  let db: Database & { close(): void };
  beforeEach(async () => {
    db = await createMigratedTestDatabase();
    await seedContact(db, 'c1');
    await seedContact(db, 'c2', 'Rahul Mehta');
  });
  afterEach(() => db.close());

  it('appends records, works out the previous status and queues them for upload', async () => {
    const first = await recordContactFollowUp(
      'c1',
      {
        status: 'discussing',
        notes: '  Asked for pricing  ',
        followedUpAt: at('2027-01-25T09:00:00Z'),
        nextFollowUpAt: at('2027-02-05T09:00:00Z'),
      },
      db,
      NOW,
    );
    expect(first.previousStatus).toBe('pending');
    const second = await recordContactFollowUp(
      'c1',
      {
        status: 'lead',
        notes: '',
        followedUpAt: at('2027-01-30T09:00:00Z'),
        nextFollowUpAt: null,
      },
      db,
      NOW,
    );
    expect(second.previousStatus).toBe('discussing');
    // A record dated in between changes from the status in force at that time.
    const backdated = await recordContactFollowUp(
      'c1',
      {
        status: 'follow_up_required',
        notes: '',
        followedUpAt: at('2027-01-27T09:00:00Z'),
        nextFollowUpAt: null,
      },
      db,
      NOW,
    );
    expect(backdated.previousStatus).toBe('discussing');

    const history = await listContactFollowUps('c1', db);
    expect(history.map((r) => r.status)).toEqual(['lead', 'follow_up_required', 'discussing']);
    expect(history[2].notes).toBe('Asked for pricing');
    const queued = await db.getAllAsync<{ row_id: string }>(
      "SELECT row_id FROM sync_queue WHERE table_name = 'contact_follow_ups'",
    );
    expect(queued).toHaveLength(3);

    const current = await currentStatuses(['c1', 'c2'], db);
    expect(current.get('c1')?.status).toBe('lead');
    expect(current.has('c2')).toBe(false);
  });

  it('rejects invalid input', async () => {
    const base = {
      status: 'discussing',
      notes: '',
      followedUpAt: at('2027-01-25T09:00:00Z'),
      nextFollowUpAt: null,
    };
    await expect(recordContactFollowUp('c1', { ...base, followedUpAt: at('2027-03-01T00:00:00Z') }, db, NOW)).rejects.toThrow(
      /future/,
    );
    await expect(recordContactFollowUp('c1', { ...base, nextFollowUpAt: at('2027-01-24T00:00:00Z') }, db, NOW)).rejects.toThrow(
      /after this one/,
    );
    await expect(recordContactFollowUp('c1', { ...base, status: 'Bad Status!' }, db, NOW)).rejects.toThrow(/status/);
    await expect(recordContactFollowUp('missing', base, db, NOW)).rejects.toThrow(/no longer exists/);
    expect(await db.getAllAsync('SELECT * FROM contact_follow_ups')).toEqual([]);
  });

  it('feeds the contacts list: status, next date and status filter (pending includes contacts without records)', async () => {
    await recordContactFollowUp(
      'c1',
      {
        status: 'customer',
        notes: '',
        followedUpAt: at('2027-01-25T09:00:00Z'),
        nextFollowUpAt: at('2027-03-01T09:00:00Z'),
      },
      db,
      NOW,
    );
    const all = await listContacts({}, db);
    const c1 = all.find((c) => c.id === 'c1');
    expect(c1?.followUpStatus).toBe('customer');
    expect(c1?.followUpNextAt).toBe('2027-03-01T09:00:00.000Z');
    expect(all.find((c) => c.id === 'c2')?.followUpStatus).toBeNull();
    expect((await listContacts({ followUpStatuses: ['customer'] }, db)).map((c) => c.id)).toEqual(['c1']);
    expect((await listContacts({ followUpStatuses: ['pending'] }, db)).map((c) => c.id)).toEqual(['c2']);
  });

  it('deleting a contact deletes its follow-up history', async () => {
    await recordContactFollowUp(
      'c1',
      {
        status: 'discussing',
        notes: '',
        followedUpAt: at('2027-01-25T09:00:00Z'),
        nextFollowUpAt: null,
      },
      db,
      NOW,
    );
    await deleteContact('c1', db);
    expect(await listContactFollowUps('c1', db)).toEqual([]);
    const row = await db.getFirstAsync<{ deleted_at: string | null }>('SELECT deleted_at FROM contact_follow_ups');
    expect(row?.deleted_at).not.toBeNull();
  });
});

describe('team follow-ups saved on the phone', () => {
  let db: Database & { close(): void };
  beforeEach(async () => {
    db = await createMigratedTestDatabase();
    await seedContact(db, 'c1');
  });
  afterEach(() => db.close());

  it('cards scanned into an event are marked as scans; shared ones as shares', async () => {
    const scanned = await shareContactWithEvent('e1', 'c1', db, 'scan');
    const shared = await shareContactWithEvent('e2', 'c1', db);
    expect(await db.getFirstAsync('SELECT origin FROM event_shared_contacts WHERE id = ?', [scanned.id])).toEqual({
      origin: 'scan',
    });
    expect(await db.getFirstAsync('SELECT origin FROM event_shared_contacts WHERE id = ?', [shared.id])).toEqual({
      origin: 'share',
    });
  });

  it('records wait in the outbox without an author name; the server fills it in', async () => {
    const known = [
      {
        id: 'r0',
        subjectId: 's1',
        eventId: 'e1',
        userId: 'user_B',
        actorName: 'Bala',
        status: 'discussing',
        previousStatus: 'pending',
        notes: '',
        followedUpAt: '2027-01-21T09:00:00.000Z',
        nextFollowUpAt: null,
        recordedAt: '2027-01-21T09:00:01.000Z',
        createdAt: '2027-01-21T09:00:00.000Z',
      },
    ];
    const res = await recordSharedFollowUp(
      'e1',
      's1',
      {
        status: 'lead',
        notes: 'Demo booked',
        followedUpAt: at('2027-01-25T09:00:00Z'),
        nextFollowUpAt: null,
      },
      known,
      db,
      NOW,
    );
    expect(res.previousStatus).toBe('discussing');
    const row = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM event_contact_follow_ups WHERE id = ?', [res.id]);
    expect(row).toMatchObject({
      event_id: 'e1',
      shared_contact_id: 's1',
      actor_name: '',
      recorded_at: null,
      status: 'lead',
    });
    const pending = await pendingSharedFollowUps('e1', db);
    expect(pending.map((r) => [r.id, r.pending])).toEqual([[res.id, true]]);
    expect((await listOwnSharedFollowUps('s1', db)).map((r) => r.id)).toEqual([res.id]);
    // Once uploaded (queue entry gone) it is no longer pending.
    await db.runAsync("DELETE FROM sync_queue WHERE table_name = 'event_contact_follow_ups'");
    expect(await pendingSharedFollowUps('e1', db)).toEqual([]);
  });
});
