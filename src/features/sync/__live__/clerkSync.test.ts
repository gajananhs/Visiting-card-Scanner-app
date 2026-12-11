/**
 * Live offline-first sync test: the app's real SyncEngine against a real
 * Supabase project, authenticated with Clerk session tokens of throwaway test
 * users. Not part of `npm test`; run with
 *
 *   SUPABASE_URL=… SUPABASE_ANON_KEY=… CLERK_SECRET_KEY=… npx jest -c jest.live.config.js
 *
 * Covers: rows created offline and from a retired (pre-Clerk) account, the
 * retry queue while the network is down, offline-to-online upload, a second
 * device pulling the data, and a second account seeing none of it. Test users
 * and their rows are removed afterwards via the delete-account function.
 */
import { createClient } from '@supabase/supabase-js';

import { insertRow } from '@/db/mutations';
import type { Database } from '@/db/types';
import { createMigratedTestDatabase } from '@/test-utils/sqlite';

import { SyncEngine, pendingCount } from '../engine';
import { SyncError, type FileAdapter, type RemoteAdapter } from '../remote';
import { createSupabaseRemote } from '../supabaseRemote';

jest.mock('@/services/files', () => ({ downloadTo: jest.fn(), fileExists: () => false, readBytes: jest.fn() }));

const URL = process.env.SUPABASE_URL ?? '';
const ANON = process.env.SUPABASE_ANON_KEY ?? '';
const SECRET = process.env.CLERK_SECRET_KEY ?? '';
const live = URL && ANON && SECRET ? describe : describe.skip;
jest.setTimeout(120_000);

async function clerk(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(`https://api.clerk.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok && !(method === 'DELETE' && res.status === 404)) throw new Error(`Clerk ${path}: ${res.status} ${JSON.stringify(json)}`);
  return json ?? {};
}

interface TestUser {
  id: string;
  token: () => Promise<string>;
}

async function testUser(label: string): Promise<TestUser> {
  const u = await clerk('/users', 'POST', { external_id: `sync-${Date.now()}-${label}`, first_name: 'Sync', last_name: label, skip_password_requirement: true });
  const s = await clerk('/sessions', 'POST', { user_id: u.id });
  return { id: u.id as string, token: async () => (await clerk(`/sessions/${s.id}/tokens`, 'POST')).jwt as string };
}

const clientFor = (u: TestUser) => createClient(URL, ANON, { accessToken: () => u.token() });

// File uploads are covered by supabase/tests/live/clerk_e2e.mjs; these rows carry none.
const noFiles: FileAdapter = {
  exists: () => false,
  upload: async () => undefined,
  publicUrl: () => '',
  download: async () => '',
  pathFromPublicUrl: () => null,
  remove: async () => undefined,
};

/** A remote that fails like a dropped connection until `online` is set. */
function flaky(inner: RemoteAdapter) {
  const state = { online: false };
  const guard = <T>(fn: () => Promise<T>) => (state.online ? fn() : Promise.reject(new SyncError('Network request failed', true)));
  const remote: RemoteAdapter = {
    fetchRows: (t, ids) => guard(() => inner.fetchRows(t, ids)),
    upsert: (t, rows) => guard(() => inner.upsert(t, rows)),
    pullSince: (t, since, limit) => guard(() => inner.pullSince(t, since, limit)),
  };
  return { remote, state };
}

live('live sync with Clerk tokens', () => {
  let A: TestUser;
  let B: TestUser;
  let phone1: Database & { close(): void };
  let phone2: Database & { close(): void };
  let clock = Date.now();
  const now = () => new Date(clock);

  beforeAll(async () => {
    A = await testUser('a');
    B = await testUser('b');
    phone1 = await createMigratedTestDatabase();
    phone2 = await createMigratedTestDatabase();
  });

  afterAll(async () => {
    for (const u of [A, B]) {
      if (!u) continue;
      await fetch(`${URL}/functions/v1/delete-account`, {
        method: 'POST',
        headers: { apikey: ANON, Authorization: `Bearer ${await u.token()}`, 'Content-Type': 'application/json' },
        body: '{}',
      }).catch(() => undefined);
      await clerk(`/users/${u.id}`, 'DELETE').catch(() => undefined);
    }
    phone1?.close();
    phone2?.close();
  });

  it('keeps offline work queued, retries, and uploads it when back online', async () => {
    // Created while signed out, and by a retired Supabase Auth account.
    await insertRow('contacts', { id: crypto.randomUUID(), full_name: 'Scanned offline' }, phone1);
    const legacyId = crypto.randomUUID();
    await insertRow('contacts', { id: legacyId, full_name: 'Legacy scan', user_id: '0b5f2c4e-1d2a-4f3b-9c8d-7e6f5a4b3c2d' }, phone1);
    await insertRow('tags', { id: crypto.randomUUID(), name: 'expo-2026' }, phone1);

    const net = flaky(createSupabaseRemote(clientFor(A)));
    const engine = () => new SyncEngine({ db: phone1, remote: net.remote, files: noFiles, userId: A.id, now });

    const offline = await engine().run();
    expect(offline.pushed).toBe(0);
    expect(offline.failed).toBeGreaterThan(0);
    expect(await pendingCount(phone1)).toBe(3);
    const queued = await phone1.getAllAsync<{ attempts: number }>('SELECT attempts FROM sync_queue');
    expect(queued.every((q) => q.attempts >= 1)).toBe(true);

    net.state.online = true;
    clock += 60 * 60_000; // past any backoff
    const online = await engine().run();
    expect(online.failed).toBe(0);
    expect(online.pushed).toBe(3);
    expect(await pendingCount(phone1)).toBe(0);

    const { data } = await clientFor(A).from('contacts').select('full_name, user_id').order('full_name');
    expect(data).toEqual([
      { full_name: 'Legacy scan', user_id: A.id },
      { full_name: 'Scanned offline', user_id: A.id },
    ]);
  });

  it('brings the same data to a second phone signed in to the same account', async () => {
    const engine = new SyncEngine({ db: phone2, remote: createSupabaseRemote(clientFor(A)), files: noFiles, userId: A.id, now });
    const report = await engine.run();
    expect(report.pulled).toBe(3);
    const names = await phone2.getAllAsync<{ full_name: string }>('SELECT full_name FROM contacts ORDER BY full_name');
    expect(names.map((n) => n.full_name)).toEqual(['Legacy scan', 'Scanned offline']);
  });

  it('gives another account none of it', async () => {
    const phone3 = await createMigratedTestDatabase();
    const engine = new SyncEngine({ db: phone3, remote: createSupabaseRemote(clientFor(B)), files: noFiles, userId: B.id, now });
    const report = await engine.run();
    expect(report.pulled).toBe(0);
    expect(await phone3.getAllAsync('SELECT id FROM contacts')).toEqual([]);
    phone3.close();
  });
});
