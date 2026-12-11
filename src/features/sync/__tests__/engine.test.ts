import { getMeta } from '@/db/repositories/meta';
import { insertRow, softDeleteById } from '@/db/mutations';
import type { Database, SyncedTable } from '@/db/types';
import { createMigratedTestDatabase } from '@/test-utils/sqlite';

import { SyncEngine, pendingCount } from '../engine';
import type { FileAdapter, RemoteAdapter } from '../remote';
import type { RemoteRow } from '../tables';

const USER = 'user_1';

/** Postgres renders timestamptz as `+00:00`, the device writes `Z`. */
const pg = (iso: string) => iso.replace('Z', '+00:00');

/** In-memory stand-in for Supabase with a server clock, like `server_updated_at`. */
class FakeRemote implements RemoteAdapter {
  private store = new Map<SyncedTable, Map<string, RemoteRow>>();
  private tick = Date.parse('2026-12-01T00:00:00.000Z');
  failUpsert = false;
  upsertCalls = 0;

  private table(name: SyncedTable) {
    let t = this.store.get(name);
    if (!t) this.store.set(name, (t = new Map()));
    return t;
  }

  private stamp() {
    this.tick += 1000;
    return pg(new Date(this.tick).toISOString());
  }

  get(table: SyncedTable, id: string) {
    return this.table(table).get(id);
  }

  all(table: SyncedTable) {
    return [...this.table(table).values()];
  }

  /** Simulates a write from another device. */
  serverWrite(table: SyncedTable, row: Partial<RemoteRow> & { id: string; updated_at: string }) {
    this.table(table).set(row.id, {
      user_id: USER,
      created_at: row.updated_at,
      deleted_at: null,
      ...row,
      updated_at: pg(row.updated_at),
      server_updated_at: this.stamp(),
    } as RemoteRow);
  }

  async fetchRows(table: SyncedTable, ids: string[]) {
    return ids.flatMap((id) => {
      const r = this.table(table).get(id);
      return r ? [{ ...r }] : [];
    });
  }

  async upsert(table: SyncedTable, rows: RemoteRow[]) {
    this.upsertCalls++;
    if (this.failUpsert) throw new Error('network down');
    for (const r of rows) {
      this.table(table).set(r.id, { ...r, updated_at: pg(r.updated_at), server_updated_at: this.stamp() });
    }
  }

  async pullSince(table: SyncedTable, since: string | null, limit: number) {
    const from = since ? Date.parse(since) : -Infinity;
    return this.all(table)
      .filter((r) => Date.parse(r.server_updated_at as string) > from)
      .sort((a, b) => Date.parse(a.server_updated_at as string) - Date.parse(b.server_updated_at as string))
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }
}

class FakeFiles implements FileAdapter {
  onDevice = new Set<string>();
  uploads: { bucket: string; path: string; localUri: string; contentType?: string }[] = [];
  downloads: { bucket: string; path: string }[] = [];
  removed: { bucket: string; paths: string[] }[] = [];
  failRemove = false;

  exists(uri: string) {
    return this.onDevice.has(uri);
  }
  async upload(bucket: string, path: string, localUri: string, contentType?: string) {
    this.uploads.push({ bucket, path, localUri, contentType });
  }
  publicUrl(bucket: string, path: string) {
    return `https://cdn.test/${bucket}/${path}`;
  }
  async download(bucket: string, path: string, name: string, ext: string) {
    this.downloads.push({ bucket, path });
    const uri = `file:///docs/${name}.${ext}`;
    this.onDevice.add(uri);
    return uri;
  }
  pathFromPublicUrl(bucket: string, url: string) {
    const prefix = `https://cdn.test/${bucket}/`;
    return url.startsWith(prefix) ? url.slice(prefix.length) : null;
  }
  async remove(bucket: string, paths: string[]) {
    if (this.failRemove) throw new Error('storage down');
    this.removed.push({ bucket, paths });
  }
}

let db: Database & { close(): void };
let remote: FakeRemote;
let files: FakeFiles;
let clock: number;
let applied: { table: SyncedTable; ids: string[] }[];

function engine() {
  return new SyncEngine({
    db,
    remote,
    files,
    userId: USER,
    now: () => new Date(clock),
    onRowsApplied: async (table, ids) => {
      applied.push({ table, ids });
    },
  });
}

const at = (offsetMs: number) => new Date(clock + offsetMs).toISOString();

async function localContact(id: string) {
  return db.getFirstAsync<Record<string, unknown>>('SELECT * FROM contacts WHERE id = ?', [id]);
}

/** Simulates an edit made on this device at a specific time. */
async function editLocally(id: string, fullName: string, updatedAt: string) {
  await db.runAsync('UPDATE contacts SET full_name = ?, updated_at = ? WHERE id = ?', [fullName, updatedAt, id]);
  await db.runAsync(
    `INSERT INTO sync_queue (table_name, row_id, attempts, next_attempt_at, enqueued_at) VALUES ('contacts', ?, 0, ?, ?)
     ON CONFLICT(table_name, row_id) DO UPDATE SET attempts = 0, next_attempt_at = excluded.next_attempt_at`,
    [id, at(-1), at(-1)],
  );
}

/** Simulates a card edit made on this device at a specific time. */
async function editCardLocally(id: string, patch: Record<string, string | null>, updatedAt: string) {
  const sets = Object.keys(patch).map((k) => `${k} = ?`);
  await db.runAsync(`UPDATE digital_cards SET ${[...sets, 'updated_at = ?'].join(', ')} WHERE id = ?`, [
    ...Object.values(patch),
    updatedAt,
    id,
  ]);
  await db.runAsync(
    `INSERT INTO sync_queue (table_name, row_id, attempts, next_attempt_at, enqueued_at) VALUES ('digital_cards', ?, 0, ?, ?)
     ON CONFLICT(table_name, row_id) DO UPDATE SET attempts = 0, next_attempt_at = excluded.next_attempt_at`,
    [id, at(-1), at(-1)],
  );
}

const storagePath = (url: unknown) => String(url).replace('https://cdn.test/card-assets/', '');

beforeEach(async () => {
  db = await createMigratedTestDatabase();
  remote = new FakeRemote();
  files = new FakeFiles();
  clock = Date.now() + 1000; // a little ahead so rows queued "now" are ready
  applied = [];
});

afterEach(() => db.close());

describe('SyncEngine push', () => {
  it('uploads new rows, claims them for the user and clears the queue', async () => {
    await insertRow(
      'contacts',
      { id: 'c1', full_name: 'Priya Rao', phones: JSON.stringify([{ kind: 'mobile', value: '+91 98450 12345' }]), is_favorite: true, search_text: 'priya rao' },
      db,
    );
    expect(await pendingCount(db)).toBe(1);

    const report = await engine().run();

    expect(report).toMatchObject({ pushed: 1, pulled: 0, conflicts: 0, failed: 0 });
    const server = remote.get('contacts', 'c1')!;
    expect(server.user_id).toBe(USER);
    expect(server.full_name).toBe('Priya Rao');
    expect(server.phones).toEqual([{ kind: 'mobile', value: '+91 98450 12345' }]);
    expect(server.is_favorite).toBe(true);
    expect(server).not.toHaveProperty('search_text'); // device-only column
    expect((await localContact('c1'))!.user_id).toBe(USER);
    expect(await pendingCount(db)).toBe(0);
  });

  it('adopts rows from a retired Supabase Auth account (UUID owner) without losing files or queue entries', async () => {
    const legacy = '0b5f2c4e-1d2a-4f3b-9c8d-7e6f5a4b3c2d';
    await insertRow('contacts', { id: 'old1', full_name: 'Old Scan', user_id: legacy }, db);
    await insertRow(
      'contact_card_images',
      { id: 'oimg', contact_id: 'old1', user_id: legacy, local_uri: 'file:///old-card.jpg', side: 'front' },
      db,
    );
    files.onDevice.add('file:///old-card.jpg');
    // Another Clerk account's row is never adopted.
    await db.runAsync("INSERT INTO tags (id, name, user_id, created_at, updated_at) VALUES ('tB', 'b', 'user_other', '2026-01-01', '2026-01-01')");

    await engine().run();

    expect((await localContact('old1'))!.user_id).toBe(USER);
    expect(remote.get('contacts', 'old1')!.user_id).toBe(USER);
    const img = await db.getFirstAsync<{ user_id: string; local_uri: string }>(
      "SELECT user_id, local_uri FROM contact_card_images WHERE id = 'oimg'",
    );
    expect(img).toEqual({ user_id: USER, local_uri: 'file:///old-card.jpg' });
    expect(files.uploads.map((u) => u.path)).toContain(`${USER}/old1/oimg.jpg`);
    expect((await db.getFirstAsync<{ user_id: string }>("SELECT user_id FROM tags WHERE id = 'tB'"))!.user_id).toBe('user_other');
    expect(remote.get('tags', 'tB')).toBeUndefined();
  });

  it('does not re-apply its own rows or report conflicts on the next sync', async () => {
    await insertRow('contacts', { id: 'c1', full_name: 'Priya Rao' }, db);
    await engine().run();
    applied = [];

    const second = await engine().run();

    expect(second).toMatchObject({ pushed: 0, pulled: 0, conflicts: 0 });
    expect(applied).toEqual([]);
  });

  it('propagates soft deletes', async () => {
    await insertRow('contacts', { id: 'c1', full_name: 'Priya Rao' }, db);
    await engine().run();

    await softDeleteById('contacts', 'c1', db);
    await engine().run();

    expect(remote.get('contacts', 'c1')!.deleted_at).toEqual(expect.any(String));
  });

  it('keeps a newer local edit over an older server copy', async () => {
    await insertRow('contacts', { id: 'c1', full_name: 'Priya Rao' }, db);
    await engine().run();
    remote.serverWrite('contacts', { id: 'c1', full_name: 'Edited on tablet', updated_at: at(-60_000) });
    await editLocally('c1', 'Edited on phone', at(-1000));

    const report = await engine().run();

    expect(report.conflicts).toBe(0);
    expect(remote.get('contacts', 'c1')!.full_name).toBe('Edited on phone');
    expect((await localContact('c1'))!.full_name).toBe('Edited on phone');
  });

  it('takes the server copy when it was edited later (last write wins)', async () => {
    await insertRow('contacts', { id: 'c1', full_name: 'Priya Rao' }, db);
    await engine().run();
    await editLocally('c1', 'Edited on phone', at(-60_000));
    remote.serverWrite('contacts', { id: 'c1', full_name: 'Edited on tablet', updated_at: at(-1000) });

    const report = await engine().run();

    expect(report.conflicts).toBe(1);
    expect(report.pushed).toBe(0);
    expect(remote.get('contacts', 'c1')!.full_name).toBe('Edited on tablet');
    expect((await localContact('c1'))!.full_name).toBe('Edited on tablet');
    expect(await pendingCount(db)).toBe(0);
  });

  it('backs off after a failed upload and retries once the delay has passed', async () => {
    remote.failUpsert = true;
    await insertRow('contacts', { id: 'c1', full_name: 'Priya Rao' }, db);

    const failed = await engine().run();
    expect(failed.failed).toBe(1);
    const item = await db.getFirstAsync<{ attempts: number; last_error: string }>('SELECT attempts, last_error FROM sync_queue');
    expect(item).toEqual({ attempts: 1, last_error: 'network down' });

    remote.failUpsert = false;
    const callsBefore = remote.upsertCalls;
    await engine().run(); // still inside the 10 s backoff window
    expect(remote.upsertCalls).toBe(callsBefore);

    clock += 11_000;
    const retried = await engine().run();
    expect(retried.pushed).toBe(1);
    expect(remote.get('contacts', 'c1')).toBeDefined();
    expect(await pendingCount(db)).toBe(0);
  });

  it('uploads scanned card images to the user folder before pushing the row', async () => {
    await insertRow('contacts', { id: 'c1', full_name: 'Priya Rao' }, db);
    await insertRow('contact_card_images', { id: 'img1', contact_id: 'c1', side: 'front', local_uri: 'file:///scan.jpg', width: 1000, height: 600 }, db);
    files.onDevice.add('file:///scan.jpg');

    const report = await engine().run();

    expect(report.filesUploaded).toBe(1);
    expect(files.uploads).toEqual([
      { bucket: 'card-images', path: `${USER}/c1/img1.jpg`, localUri: 'file:///scan.jpg', contentType: 'image/jpeg' },
    ]);
    const server = remote.get('contact_card_images', 'img1')!;
    expect(server.storage_path).toBe(`${USER}/c1/img1.jpg`);
    expect(server).not.toHaveProperty('local_uri');
    const local = await db.getFirstAsync<{ storage_path: string; local_uri: string }>(
      'SELECT storage_path, local_uri FROM contact_card_images WHERE id = ?',
      ['img1'],
    );
    expect(local).toEqual({ storage_path: `${USER}/c1/img1.jpg`, local_uri: 'file:///scan.jpg' });
  });

  it('deletes the old public card photo once a replacement is pushed, and a removed logo', async () => {
    await insertRow('digital_cards', { id: 'k1', slug: 'abc', photo_local_uri: 'file:///a.jpg', logo_local_uri: 'file:///logo.png' }, db);
    files.onDevice.add('file:///a.jpg').add('file:///logo.png').add('file:///b.jpg');
    await engine().run();
    const first = remote.get('digital_cards', 'k1')!;
    expect(first.photo_url).toMatch(new RegExp(`^https://cdn.test/card-assets/${USER}/k1/photo-\\d+\\.jpg$`));
    expect(files.removed).toEqual([]);

    await editCardLocally('k1', { photo_local_uri: 'file:///b.jpg', photo_url: null, logo_local_uri: null, logo_url: null }, at(-500));
    const report = await engine().run();

    const second = remote.get('digital_cards', 'k1')!;
    expect(second.photo_url).not.toBe(first.photo_url);
    expect(second.logo_url).toBeNull();
    expect(files.removed).toEqual([{ bucket: 'card-assets', paths: [storagePath(first.photo_url), storagePath(first.logo_url)] }]);
    expect(report.filesRemoved).toBe(2);
  });

  it('deletes the public files of a deleted card, but only inside the user folder', async () => {
    remote.serverWrite('digital_cards', {
      id: 'k2',
      slug: 'xyz',
      photo_url: 'https://cdn.test/card-assets/someone-else/k2/photo-1.jpg',
      updated_at: at(-120_000),
    });
    await insertRow('digital_cards', { id: 'k1', slug: 'abc', photo_local_uri: 'file:///a.jpg' }, db);
    files.onDevice.add('file:///a.jpg');
    await engine().run();
    const photo = remote.get('digital_cards', 'k1')!.photo_url;

    await softDeleteById('digital_cards', 'k1', db);
    await softDeleteById('digital_cards', 'k2', db);
    const report = await engine().run();

    expect(report).toMatchObject({ pushed: 2, filesRemoved: 1 });
    expect(files.removed).toEqual([{ bucket: 'card-assets', paths: [storagePath(photo)] }]);
  });

  it('still pushes the row when deleting the old file fails', async () => {
    await insertRow('digital_cards', { id: 'k1', slug: 'abc', photo_local_uri: 'file:///a.jpg' }, db);
    files.onDevice.add('file:///a.jpg');
    await engine().run();
    files.failRemove = true;

    await softDeleteById('digital_cards', 'k1', db);
    const report = await engine().run();

    expect(report).toMatchObject({ pushed: 1, failed: 0, filesRemoved: 0 });
    expect(remote.get('digital_cards', 'k1')!.deleted_at).toEqual(expect.any(String));
    expect(await pendingCount(db)).toBe(0);
  });
});

describe('SyncEngine pull', () => {
  it('applies rows written on another device and stores the cursor', async () => {
    remote.serverWrite('contacts', {
      id: 'c2',
      full_name: 'Arjun Mehta',
      company: 'Northwind',
      phones: [{ kind: 'work', value: '+44 20 7946 0000' }],
      emails: [],
      websites: [],
      socials: [],
      custom_fields: {},
      is_favorite: true,
      updated_at: at(-5000),
    });

    const report = await engine().run();

    expect(report.pulled).toBe(1);
    const local = (await localContact('c2'))!;
    expect(local.full_name).toBe('Arjun Mehta');
    expect(JSON.parse(local.phones as string)).toEqual([{ kind: 'work', value: '+44 20 7946 0000' }]);
    expect(local.is_favorite).toBe(1);
    expect(await getMeta(`pull_cursor:${USER}:contacts`, db)).toBe(remote.get('contacts', 'c2')!.server_updated_at);
    expect(applied).toContainEqual({ table: 'contacts', ids: ['c2'] });
    expect(await pendingCount(db)).toBe(0); // pulled rows are not queued for upload
  });

  it('re-reads the overlap window without re-applying unchanged rows', async () => {
    remote.serverWrite('tags', { id: 't1', name: 'Investor', updated_at: at(-5000) });
    await engine().run();
    applied = [];

    const report = await engine().run();

    expect(report.pulled).toBe(0);
    expect(applied).toEqual([]);
  });

  it('pages through pulls larger than one page', async () => {
    for (let i = 0; i < 520; i++) remote.serverWrite('tags', { id: `t${i}`, name: `Tag ${i}`, updated_at: at(-10_000) });

    const report = await engine().run();

    expect(report.pulled).toBe(520);
    expect((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM tags'))!.n).toBe(520);
    expect(await getMeta(`pull_cursor:${USER}:tags`, db)).toBe(remote.get('tags', 't519')!.server_updated_at);
  });

  it('replaces a stuck local edit when the server has a later one', async () => {
    await insertRow('contacts', { id: 'c1', full_name: 'Priya Rao' }, db);
    await engine().run();
    remote.failUpsert = true; // the local edit cannot be uploaded
    await editLocally('c1', 'Edited offline', at(-60_000));
    remote.serverWrite('contacts', { id: 'c1', full_name: 'Edited on laptop', updated_at: at(-1000) });

    const report = await engine().run();

    expect((await localContact('c1'))!.full_name).toBe('Edited on laptop');
    expect(report.conflicts).toBe(1);
    expect(await pendingCount(db)).toBe(0);
  });

  it('downloads private files that are missing on this device', async () => {
    remote.serverWrite('contacts', { id: 'c9', full_name: 'Lena Fischer', updated_at: at(-5000) });
    remote.serverWrite('contact_card_images', {
      id: 'img2',
      contact_id: 'c9',
      side: 'front',
      storage_path: `${USER}/c9/img2.jpg`,
      width: 800,
      height: 480,
      updated_at: at(-5000),
    });

    const report = await engine().run();

    expect(report.filesDownloaded).toBe(1);
    expect(files.downloads).toEqual([{ bucket: 'card-images', path: `${USER}/c9/img2.jpg` }]);
    const local = await db.getFirstAsync<{ local_uri: string }>('SELECT local_uri FROM contact_card_images WHERE id = ?', ['img2']);
    expect(local!.local_uri).toBe('file:///docs/img2.jpg');
  });
});

describe('SyncEngine documents', () => {
  it('uploads a document with its own MIME type and extension, then syncs the row', async () => {
    files.onDevice.add('file:///docs/brochure.pdf');
    await insertRow(
      'documents',
      {
        id: 'd1',
        title: 'Brochure',
        category: 'Sales',
        company: '',
        file_name: 'Product Brochure 2027.PDF',
        mime_type: 'application/pdf',
        size_bytes: 1234,
        local_uri: 'file:///docs/brochure.pdf',
        storage_path: null,
      },
      db,
    );

    const report = await engine().run();

    expect(report).toMatchObject({ pushed: 1, failed: 0, filesUploaded: 1 });
    expect(files.uploads).toEqual([
      { bucket: 'documents', path: `${USER}/d1/d1.pdf`, localUri: 'file:///docs/brochure.pdf', contentType: 'application/pdf' },
    ]);
    const server = remote.get('documents', 'd1')!;
    expect(server.storage_path).toBe(`${USER}/d1/d1.pdf`);
    expect(server).not.toHaveProperty('local_uri'); // device-only
  });

  it('does not download documents automatically on another device', async () => {
    remote.serverWrite('documents', {
      id: 'd2',
      updated_at: '2026-12-01T00:00:00.000Z',
      title: 'Catalogue',
      category: '',
      company: '',
      file_name: 'cat.pdf',
      mime_type: 'application/pdf',
      size_bytes: 99,
      storage_path: `${USER}/d2/d2.pdf`,
    });

    const report = await engine().run();

    expect(report.pulled).toBe(1);
    expect(report.filesDownloaded).toBe(0);
    expect(files.downloads).toEqual([]);
    const local = await db.getFirstAsync<{ title: string; local_uri: string | null }>('SELECT title, local_uri FROM documents WHERE id = ?', ['d2']);
    expect(local).toEqual({ title: 'Catalogue', local_uri: null });
  });

  it('falls back to a safe content type when the row has an odd one', async () => {
    files.onDevice.add('file:///docs/x');
    await insertRow(
      'documents',
      { id: 'd3', title: 'X', category: '', company: '', file_name: 'noext', mime_type: 'not a mime', size_bytes: 1, local_uri: 'file:///docs/x', storage_path: null },
      db,
    );
    await engine().run();
    expect(files.uploads[0]).toMatchObject({ path: `${USER}/d3/d3.bin`, contentType: 'application/octet-stream' });
  });
});
