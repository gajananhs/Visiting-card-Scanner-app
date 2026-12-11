import { insertRow } from '@/db/mutations';
import { getMeta, setMeta } from '@/db/repositories/meta';
import type { Database } from '@/db/types';
import { createMigratedTestDatabase } from '@/test-utils/sqlite';

import { hasForeignData, removeForeignData } from '../ownership';

let db: Database & { close(): void };

beforeEach(async () => {
  db = await createMigratedTestDatabase();
  // Account A synced a contact with a scanned image; then signed out and kept the data.
  await insertRow('contacts', { id: 'a-contact', user_id: 'user_a', full_name: 'Priya Rao' }, db);
  await insertRow('contact_card_images', { id: 'a-img', user_id: 'user_a', contact_id: 'a-contact', local_uri: 'file:///cards/a.jpg' }, db);
  await setMeta('pull_cursor:user_a:contacts', '2026-12-01T00:00:00Z', db);
  // Created later while signed out: belongs to whoever signs in next.
  await insertRow('contacts', { id: 'anon-contact', full_name: 'Met at the café' }, db);
});
afterEach(() => db.close());

const ids = async (table: string) => (await db.getAllAsync<{ id: string }>(`SELECT id FROM ${table} ORDER BY id`)).map((r) => r.id);

it('detects data from another account, but not unclaimed or own rows', async () => {
  expect(await hasForeignData('user_b', db)).toBe(true);
  expect(await hasForeignData('user_a', db)).toBe(false);
});

it("removes only the other account's rows, queue entries, cursors and reports its files", async () => {
  await setMeta('pull_cursor:user_b:contacts', '2026-12-02T00:00:00Z', db);

  const files = await removeForeignData('user_b', db);

  expect(files).toEqual(['file:///cards/a.jpg']);
  expect(await ids('contacts')).toEqual(['anon-contact']);
  expect(await ids('contact_card_images')).toEqual([]);
  const queued = await db.getAllAsync<{ row_id: string }>('SELECT row_id FROM sync_queue');
  expect(queued.map((q) => q.row_id)).toEqual(['anon-contact']);
  expect(await getMeta('pull_cursor:user_a:contacts', db)).toBeNull();
  expect(await getMeta('pull_cursor:user_b:contacts', db)).toBe('2026-12-02T00:00:00Z');
  expect(await hasForeignData('user_b', db)).toBe(false);
});

it('never treats signed-out or legacy (pre-Clerk) rows as another account', async () => {
  await insertRow('contacts', { id: 'signed-out', full_name: 'Local only' }, db);
  await insertRow('contacts', { id: 'legacy', user_id: '0b5f2c4e-1d2a-4f3b-9c8d-7e6f5a4b3c2d', full_name: 'Old' }, db);
  await removeForeignData('user_a', db);
  const left = await db.getAllAsync<{ id: string }>('SELECT id FROM contacts ORDER BY id');
  expect(left.map((r) => r.id)).toEqual(['a-contact', 'anon-contact', 'legacy', 'signed-out']);
  expect(await hasForeignData('user_a', db)).toBe(false);
});
