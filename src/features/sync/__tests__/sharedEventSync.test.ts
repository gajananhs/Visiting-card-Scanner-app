import { hasForeignData } from '@/features/account/ownership';
import { recordContactFollowUp, recordSharedFollowUp } from '@/db/repositories/followUps';
import { shareContactWithEvent } from '@/db/repositories/sharedContacts';
import type { Database, SyncedTable } from '@/db/types';
import { createMigratedTestDatabase } from '@/test-utils/sqlite';

import { SyncEngine } from '../engine';
import { SyncError, type FileAdapter, type RemoteAdapter } from '../remote';
import type { RemoteRow } from '../tables';

jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));
jest.mock('@/services/files', () => ({
  fileExists: (uri: string | null) => !!uri,
  persistFile: jest.fn(async (_s: string, _a: string, name: string) => `file:///cards/${name}.jpg`),
}));
jest.mock('@/db/client', () => ({ getDatabase: () => (globalThis as { __db?: unknown }).__db }));

const B = 'user_2BBBBBBBB';
const A = 'user_2AAAAAAAA';
const now = '2027-01-20T10:00:00.000Z';

/**
 * Server stand-in that applies the same rules as the RLS policies on
 * event_shared_contacts: members may insert/update their own rows in events
 * they belong to, and everybody in the event can read every row.
 */
class TeamRemote implements RemoteAdapter {
  rows = new Map<SyncedTable, Map<string, RemoteRow>>();
  memberOf = new Set<string>();
  online = true;
  tick = Date.parse('2027-01-20T00:00:00Z');
  pulls: { table: SyncedTable; ownerId?: string }[] = [];

  t(name: SyncedTable) {
    let m = this.rows.get(name);
    if (!m) this.rows.set(name, (m = new Map()));
    return m;
  }
  async fetchRows(table: SyncedTable, ids: string[]) {
    if (!this.online) throw new SyncError('network down');
    return ids.flatMap((id) => (this.t(table).has(id) ? [{ ...this.t(table).get(id)! }] : []));
  }
  async upsert(table: SyncedTable, rows: RemoteRow[]) {
    if (!this.online) throw new SyncError('network down');
    if (table === 'event_shared_contacts' || table === 'event_contact_notes') {
      for (const r of rows) {
        if (r.user_id !== B || !this.memberOf.has(String(r.event_id))) {
          throw new SyncError('new row violates row-level security policy', false);
        }
      }
    }
    if (table === 'event_contact_follow_ups') {
      for (const r of rows) {
        if (r.user_id !== B || !this.memberOf.has(String(r.event_id))) {
          throw new SyncError('new row violates row-level security policy', false);
        }
        const old = this.t(table).get(r.id);
        // The server fills in the author's name and the time it stored the record; a resend keeps them.
        this.t(table).set(r.id, {
          ...r,
          actor_name: old?.actor_name ?? 'Bala',
          recorded_at: old?.recorded_at ?? new Date(this.tick).toISOString(),
          server_updated_at: new Date((this.tick += 1000)).toISOString(),
        });
      }
      return;
    }
    for (const r of rows) this.t(table).set(r.id, { ...r, server_updated_at: new Date((this.tick += 1000)).toISOString() });
  }
  async pullSince(table: SyncedTable, since: string | null, limit: number, ownerId?: string) {
    if (!this.online) throw new SyncError('network down');
    this.pulls.push({ table, ownerId });
    return [...this.t(table).values()]
      .filter((r) => !ownerId || r.user_id === ownerId)
      .filter((r) => !since || Date.parse(String(r.server_updated_at)) > Date.parse(since))
      .slice(0, limit);
  }
}

const files: FileAdapter = {
  exists: () => true,
  upload: jest.fn(async () => undefined),
  publicUrl: (b, p) => `https://cdn.test/${b}/${p}`,
  download: jest.fn(async (_b, _p, name, ext) => `file:///dl/${name}.${ext}`),
  pathFromPublicUrl: () => null,
  remove: jest.fn(async () => undefined),
};

let db: Database & { close(): void };
let remote: TeamRemote;
let clock: number;

const engine = () => new SyncEngine({ db, remote, files, userId: B, now: () => new Date(clock) });

async function seedContact(id: string) {
  await db.runAsync(
    `INSERT INTO contacts (id, user_id, full_name, company, created_at, updated_at) VALUES (?, ?, ?, 'Acme', ?, ?)`,
    [id, B, `Person ${id}`, now, now],
  );
  await db.runAsync(
    `INSERT INTO contact_card_images (id, user_id, contact_id, side, local_uri, created_at, updated_at) VALUES (?, ?, ?, 'front', ?, ?, ?)`,
    [`img-${id}`, B, id, `file:///cards/${id}.jpg`, now, now],
  );
}

beforeEach(async () => {
  db = await createMigratedTestDatabase();
  (globalThis as { __db?: unknown }).__db = db;
  remote = new TeamRemote();
  remote.memberOf.add('e1');
  clock = Date.now() + 1000;
});
afterEach(() => db.close());

describe('collaborative events: offline-first sync', () => {
  it('a card scanned offline is kept, queued, and uploaded once when back online', async () => {
    await seedContact('c1');
    remote.online = false;
    const { id } = await shareContactWithEvent('e1', 'c1', db);

    const offline = await engine().run().catch(() => null);
    expect(offline === null || offline.failed > 0).toBe(true);
    expect(remote.t('event_shared_contacts' as SyncedTable).size).toBe(0);
    expect(await db.getFirstAsync("SELECT 1 AS q FROM sync_queue WHERE table_name = 'event_shared_contacts'")).toEqual({ q: 1 });

    remote.online = true;
    clock += 60 * 60 * 1000; // past any backoff
    await engine().run();
    const uploaded = remote.rows.get('event_shared_contacts')!;
    expect(uploaded.size).toBe(1);
    expect(uploaded.get(id)).toMatchObject({ user_id: B, event_id: 'e1', source_contact_id: 'c1' });
    // The card image went to the scanner's own folder and the row points at it.
    expect(uploaded.get(id)!.card_image_path).toBe(`${B}/${id}/${id}.jpg`);
    expect(uploaded.get(id)).not.toHaveProperty('card_image_local_uri');
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM sync_queue WHERE table_name = 'event_shared_contacts'")).toEqual({ n: 0 });

    // Syncing again (or sharing again) does not create a duplicate.
    await shareContactWithEvent('e1', 'c1', db);
    clock += 1000;
    await engine().run();
    expect(remote.rows.get('event_shared_contacts')!.size).toBe(1);
  });

  it("never stores other members' cards as this user's data", async () => {
    remote.rows.set(
      'event_shared_contacts',
      new Map([
        ['a1', { id: 'a1', user_id: A, event_id: 'e1', full_name: 'From A', phones: [], emails: [], websites: [], scanned_at: now, created_at: now, updated_at: now, deleted_at: null, server_updated_at: now } as RemoteRow],
      ]),
    );
    await engine().run();
    expect(remote.pulls.filter((p) => p.table === 'event_shared_contacts').every((p) => p.ownerId === B)).toBe(true);
    expect(await db.getAllAsync('SELECT id FROM event_shared_contacts')).toEqual([]);
    expect(await hasForeignData(B, db)).toBe(false);
  });

  it('a card for an event the user was removed from does not block the other uploads', async () => {
    await seedContact('c1');
    await seedContact('c2');
    const ok = await shareContactWithEvent('e1', 'c1', db);
    const refused = await shareContactWithEvent('e-removed', 'c2', db);
    await engine().run();
    const server = remote.rows.get('event_shared_contacts')!;
    expect(server.has(ok.id)).toBe(true);
    expect(server.has(refused.id)).toBe(false);
    // The refused one stays queued (retried later, never silently dropped) and stays on the phone.
    const left = await db.getAllAsync<{ row_id: string; last_error: string }>(
      "SELECT row_id, last_error FROM sync_queue WHERE table_name = 'event_shared_contacts'",
    );
    expect(left).toEqual([{ row_id: refused.id, last_error: expect.stringMatching(/row-level security/) }]);
    expect(await db.getFirstAsync('SELECT full_name FROM contacts WHERE id = ?', ['c2'])).toEqual({ full_name: 'Person c2' });
  });
});

describe('follow-ups: offline-first sync', () => {
  it('a team follow-up recorded offline uploads once, gets its author from the server and is not duplicated', async () => {
    await seedContact('c1');
    const { id: shared } = await shareContactWithEvent('e1', 'c1', db, 'scan');
    remote.online = false;
    const { id } = await recordSharedFollowUp(
      'e1',
      shared,
      { status: 'discussing', notes: 'Asked for pricing', followedUpAt: new Date('2027-01-20T09:00:00Z'), nextFollowUpAt: null },
      [],
      db,
      new Date('2027-01-20T10:00:00Z'),
    );
    await engine().run().catch(() => null);
    expect(remote.t('event_contact_follow_ups' as SyncedTable).size).toBe(0);

    remote.online = true;
    clock += 60 * 60 * 1000;
    await engine().run();
    const up = remote.rows.get('event_contact_follow_ups')!;
    expect(up.size).toBe(1);
    expect(up.get(id)).toMatchObject({ user_id: B, event_id: 'e1', shared_contact_id: shared, status: 'discussing' });
    // The card went up before its follow-up (parents first).
    expect(remote.rows.get('event_shared_contacts')!.has(shared)).toBe(true);
    // The server stamped the author's name (screens read other members' records from the server).
    expect(up.get(id)!.actor_name).toBe('Bala');
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM sync_queue WHERE table_name = 'event_contact_follow_ups'")).toEqual({ n: 0 });

    clock += 1000;
    await engine().run();
    expect(remote.rows.get('event_contact_follow_ups')!.size).toBe(1);
  });

  it('a follow-up refused by the server (removed from the event) stays queued and does not block other uploads', async () => {
    await seedContact('c1');
    remote.memberOf.clear();
    await recordSharedFollowUp(
      'e1',
      '5c000000-0000-0000-0000-000000000001',
      { status: 'lead', notes: '', followedUpAt: new Date('2027-01-20T09:00:00Z'), nextFollowUpAt: null },
      [],
      db,
      new Date('2027-01-20T10:00:00Z'),
    );
    await recordContactFollowUp(
      'c1',
      { status: 'customer', notes: '', followedUpAt: new Date('2027-01-20T09:00:00Z'), nextFollowUpAt: null },
      db,
      new Date('2027-01-20T10:00:00Z'),
    );
    await engine().run().catch(() => null);
    expect(remote.t('event_contact_follow_ups' as SyncedTable).size).toBe(0);
    expect(remote.t('contact_follow_ups' as SyncedTable).size).toBe(1);
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM sync_queue WHERE table_name = 'event_contact_follow_ups'")).toEqual({ n: 1 });
  });
});
