import { UNCLAIMED_ROW_SQL } from '@/features/account/ownerSql';
import { emitChange } from '@/db/events';
import { getMeta, setMeta } from '@/db/repositories/meta';
import { SYNCED_TABLES, type BindValue, type Database, type SyncedTable } from '@/db/types';

import { backoffMs, resolveConflict } from './conflict';
import type { FileAdapter, RemoteAdapter } from './remote';
import {
  TABLE_CONFIG,
  fileContentType,
  fileExtension,
  fromRemote,
  toRemote,
  type LocalRow,
  type RemoteRow,
  type TableConfig,
} from './tables';

export interface SyncReport {
  pushed: number;
  pulled: number;
  conflicts: number;
  failed: number;
  filesUploaded: number;
  filesDownloaded: number;
  /** Public files deleted because no row references them any more. */
  filesRemoved: number;
}

export interface SyncEngineOptions {
  db: Database;
  remote: RemoteAdapter;
  files: FileAdapter;
  userId: string;
  now?: () => Date;
  /** Called after remote rows were written locally (e.g. to rebuild search text). */
  onRowsApplied?: (table: SyncedTable, ids: string[]) => Promise<void>;
  batchSize?: number;
}

interface QueueItem {
  id: number;
  table_name: SyncedTable;
  row_id: string;
  attempts: number;
  enqueued_at: string;
}

const PULL_OVERLAP_MS = 15_000;
const PULL_PAGE = 500;

/**
 * Offline-first replication between local SQLite and Supabase.
 *
 * 1. Upload pending files (card images, voice notes, card photos).
 * 2. Push queued rows, resolving conflicts with last-write-wins.
 * 3. Pull rows changed on the server since the last cursor.
 *
 * Every step is idempotent, so an interrupted run can simply be retried.
 */
export class SyncEngine {
  private readonly db: Database;
  private readonly remote: RemoteAdapter;
  private readonly files: FileAdapter;
  private readonly userId: string;
  private readonly now: () => Date;
  private readonly onRowsApplied?: SyncEngineOptions['onRowsApplied'];
  private readonly batchSize: number;
  private columnCache = new Map<string, Set<string>>();

  constructor(opts: SyncEngineOptions) {
    this.db = opts.db;
    this.remote = opts.remote;
    this.files = opts.files;
    this.userId = opts.userId;
    this.now = opts.now ?? (() => new Date());
    this.onRowsApplied = opts.onRowsApplied;
    this.batchSize = opts.batchSize ?? 100;
  }

  async run(): Promise<SyncReport> {
    const report: SyncReport = { pushed: 0, pulled: 0, conflicts: 0, failed: 0, filesUploaded: 0, filesDownloaded: 0, filesRemoved: 0 };
    await this.claimLocalRows();
    await this.push(report);
    await this.pull(report);
    await this.downloadMissingFiles(report);
    emitChange(...SYNCED_TABLES, 'sync_queue');
    return report;
  }

  /** Rows created before sign-in (or by a retired legacy account) belong to whoever signs in on this device. */
  private async claimLocalRows() {
    for (const table of SYNCED_TABLES) {
      const orphans = await this.db.getAllAsync<{ id: string }>(`SELECT id FROM ${table} WHERE ${UNCLAIMED_ROW_SQL}`);
      if (!orphans.length) continue;
      await this.db.runAsync(`UPDATE ${table} SET user_id = ? WHERE ${UNCLAIMED_ROW_SQL}`, [this.userId]);
      for (const { id } of orphans) await this.enqueue(table, id);
    }
  }

  private async enqueue(table: SyncedTable, id: string) {
    const ts = this.now().toISOString();
    await this.db.runAsync(
      `INSERT INTO sync_queue (table_name, row_id, attempts, next_attempt_at, enqueued_at) VALUES (?, ?, 0, ?, ?)
       ON CONFLICT(table_name, row_id) DO NOTHING`,
      [table, id, ts, ts],
    );
  }

  /* ---------------------------------- push --------------------------------- */

  private async push(report: SyncReport) {
    const nowIso = this.now().toISOString();
    for (const table of SYNCED_TABLES) {
      // Process in batches until nothing ready is left for this table.
      for (;;) {
        const items = await this.db.getAllAsync<QueueItem>(
          `SELECT id, table_name, row_id, attempts, enqueued_at FROM sync_queue
           WHERE table_name = ? AND next_attempt_at <= ? ORDER BY id LIMIT ?`,
          [table, nowIso, this.batchSize],
        );
        if (!items.length) break;
        let done = await this.pushBatch(TABLE_CONFIG[table], items, report, items.length > 1);
        if (!done && items.length > 1) {
          // One rejected row (for example a card shared with an event the user
          // was removed from) must not hold back the others: retry one by one.
          for (const item of items) await this.pushBatch(TABLE_CONFIG[table], [item], report, false);
          done = false;
        }
        if (!done) break; // something failed; retry later with backoff
      }
    }
  }

  /** With `quiet`, a failure is left for the caller to retry row by row (no backoff, not counted). */
  private async pushBatch(cfg: TableConfig, items: QueueItem[], report: SyncReport, quiet = false): Promise<boolean> {
    const ids = items.map((i) => i.row_id);
    const locals = await this.selectByIds(cfg.name, ids);
    const localById = new Map(locals.map((r) => [r.id, r]));

    try {
      // 1. Upload files referenced by these rows.
      for (const row of locals) {
        report.filesUploaded += await this.uploadFiles(cfg, row);
      }

      // 2. Detect conflicts against the server copy.
      const remoteRows = await this.remote.fetchRows(cfg.name, ids);
      const remoteById = new Map(remoteRows.map((r) => [r.id, r]));
      const toPush: RemoteRow[] = [];
      const takeRemote: RemoteRow[] = [];

      for (const id of ids) {
        const local = localById.get(id);
        if (!local) continue; // row vanished locally (hard-deleted) — nothing to push
        const remote = remoteById.get(id);
        if (remote && resolveConflict(local.updated_at, remote.updated_at) === 'takeRemote' && !sameInstant(remote.updated_at, local.updated_at)) {
          takeRemote.push(remote);
          report.conflicts++;
        } else {
          toPush.push(toRemote(cfg, local, this.userId));
        }
      }

      if (toPush.length) await this.remote.upsert(cfg.name, toPush);
      if (takeRemote.length) await this.applyRemoteRows(cfg, takeRemote);
      report.pushed += toPush.length;
      report.filesRemoved += await this.removeStalePublicFiles(cfg, toPush, remoteById);

      // 3. Clear queue entries that were not re-enqueued meanwhile.
      for (const item of items) {
        await this.db.runAsync('DELETE FROM sync_queue WHERE id = ? AND enqueued_at = ?', [item.id, item.enqueued_at]);
      }
      return true;
    } catch (e) {
      if (quiet) return false;
      const message = e instanceof Error ? e.message : String(e);
      for (const item of items) {
        const attempts = item.attempts + 1;
        const next = new Date(this.now().getTime() + backoffMs(attempts)).toISOString();
        await this.db.runAsync(
          'UPDATE sync_queue SET attempts = ?, last_error = ?, next_attempt_at = ? WHERE id = ?',
          [attempts, message.slice(0, 500), next, item.id],
        );
      }
      report.failed += items.length;
      return false;
    }
  }

  /**
   * Public files (card photo and logo) can be fetched by anyone who has the
   * URL. Once the server row no longer points at the file it used to (the
   * photo was replaced or removed, or the card was deleted), the old object is
   * deleted so it stops being reachable. Best effort: a failure only leaves an
   * unreferenced file behind, so it never fails the batch. Private files are
   * readable only by their owner and are removed with the account.
   */
  private async removeStalePublicFiles(cfg: TableConfig, pushed: RemoteRow[], before: Map<string, RemoteRow>): Promise<number> {
    const publicFiles = cfg.files.filter((f) => f.store === 'publicUrl');
    if (!publicFiles.length) return 0;
    const stale = new Map<string, string[]>();
    for (const row of pushed) {
      const previous = before.get(row.id);
      if (!previous) continue;
      for (const f of publicFiles) {
        const oldUrl = previous[f.remote];
        const newUrl = row.deleted_at ? null : row[f.remote];
        if (typeof oldUrl !== 'string' || !oldUrl || oldUrl === newUrl) continue;
        const path = this.files.pathFromPublicUrl(f.bucket, oldUrl);
        // Only ever touch this user's own folder.
        if (!path || !path.startsWith(`${this.userId}/`)) continue;
        stale.set(f.bucket, [...(stale.get(f.bucket) ?? []), path]);
      }
    }
    let removed = 0;
    for (const [bucket, paths] of stale) {
      try {
        await this.files.remove(bucket, paths);
        removed += paths.length;
      } catch {
        // Leave it; the file is no longer referenced by any row.
      }
    }
    return removed;
  }

  private async uploadFiles(cfg: TableConfig, row: LocalRow): Promise<number> {
    let uploaded = 0;
    for (const f of cfg.files) {
      const localUri = row[f.local] as string | null;
      if (!localUri || row[f.remote] || !this.files.exists(localUri)) continue;
      const parent = cfg.parentColumn ? String(row[cfg.parentColumn]) : 'misc';
      const version = Date.parse(row.updated_at) || Date.now();
      const name = f.store === 'publicUrl' ? `${f.local.replace('_local_uri', '')}-${version}` : row.id;
      const path = `${this.userId}/${parent}/${name}.${fileExtension(f, row)}`;
      await this.files.upload(f.bucket, path, localUri, fileContentType(f, row));
      const value = f.store === 'publicUrl' ? this.files.publicUrl(f.bucket, path) : path;
      await this.db.runAsync(`UPDATE ${cfg.name} SET ${f.remote} = ? WHERE id = ?`, [value, row.id]);
      row[f.remote] = value;
      uploaded++;
    }
    return uploaded;
  }

  /* ---------------------------------- pull --------------------------------- */

  private async pull(report: SyncReport) {
    for (const table of SYNCED_TABLES) {
      const cfg = TABLE_CONFIG[table];
      const cursorKey = `pull_cursor:${this.userId}:${table}`;
      let cursor = await getMeta(cursorKey, this.db);
      // First page re-reads a short window before the cursor: a transaction that
      // committed late can carry a slightly older server timestamp. Re-reading is
      // idempotent because equal rows are skipped in mergePulled.
      let since = cursor ? new Date(Date.parse(cursor) - PULL_OVERLAP_MS).toISOString() : null;
      for (;;) {
        const rows = await this.remote.pullSince(table, since, PULL_PAGE, cfg.ownRowsOnly ? this.userId : undefined);
        if (!rows.length) break;
        report.pulled += await this.mergePulled(cfg, rows, report);
        const last = rows[rows.length - 1].server_updated_at;
        if (typeof last === 'string') {
          if (!cursor || Date.parse(last) > Date.parse(cursor)) {
            cursor = last;
            await setMeta(cursorKey, cursor, this.db);
          }
          since = last;
        }
        if (rows.length < PULL_PAGE) break;
      }
    }
  }

  private async mergePulled(cfg: TableConfig, rows: RemoteRow[], report: SyncReport): Promise<number> {
    const locals = await this.selectByIds(
      cfg.name,
      rows.map((r) => r.id),
    );
    const localById = new Map(locals.map((r) => [r.id, r]));
    const pending = await this.pendingIds(
      cfg.name,
      rows.map((r) => r.id),
    );

    const apply: RemoteRow[] = [];
    for (const remote of rows) {
      const local = localById.get(remote.id);
      if (!local) {
        apply.push(remote);
      } else if (pending.has(remote.id)) {
        if (resolveConflict(local.updated_at, remote.updated_at) === 'takeRemote') {
          apply.push(remote);
          await this.db.runAsync('DELETE FROM sync_queue WHERE table_name = ? AND row_id = ?', [cfg.name, remote.id]);
          if (!sameInstant(remote.updated_at, local.updated_at)) report.conflicts++;
        }
      } else if (Date.parse(remote.updated_at) > Date.parse(local.updated_at)) {
        apply.push(remote);
      }
    }
    await this.applyRemoteRows(cfg, apply);
    return apply.length;
  }

  private async applyRemoteRows(cfg: TableConfig, rows: RemoteRow[]) {
    if (!rows.length) return;
    const columns = await this.columns(cfg.name);
    for (const remote of rows) {
      const values = fromRemote(cfg, remote, columns);
      const keys = Object.keys(values);
      const placeholders = keys.map(() => '?').join(', ');
      const updates = keys.filter((k) => k !== 'id').map((k) => `${k} = excluded.${k}`);
      await this.db.runAsync(
        `INSERT INTO ${cfg.name} (${keys.join(', ')}) VALUES (${placeholders})
         ON CONFLICT(id) DO UPDATE SET ${updates.join(', ')}`,
        keys.map((k) => values[k] as BindValue),
      );
    }
    await this.onRowsApplied?.(
      cfg.name,
      rows.map((r) => r.id),
    );
  }

  /* --------------------------------- files --------------------------------- */

  private async downloadMissingFiles(report: SyncReport) {
    for (const table of SYNCED_TABLES) {
      const cfg = TABLE_CONFIG[table];
      for (const f of cfg.files) {
        if (f.store !== 'path' || f.lazy) continue; // public URLs render directly; lazy files load on demand
        const rows = await this.db.getAllAsync<{ id: string; local: string | null; remote: string }>(
          `SELECT id, ${f.local} AS local, ${f.remote} AS remote FROM ${table}
           WHERE deleted_at IS NULL AND ${f.remote} IS NOT NULL LIMIT 50`,
        );
        for (const r of rows) {
          if (r.local && this.files.exists(r.local)) continue;
          try {
            const uri = await this.files.download(f.bucket, r.remote, r.id, f.ext);
            await this.db.runAsync(`UPDATE ${table} SET ${f.local} = ? WHERE id = ?`, [uri, r.id]);
            report.filesDownloaded++;
          } catch {
            // Best effort: retried on the next sync.
          }
        }
      }
    }
  }

  /* -------------------------------- helpers -------------------------------- */

  private async selectByIds(table: SyncedTable, ids: string[]): Promise<LocalRow[]> {
    if (!ids.length) return [];
    const out: LocalRow[] = [];
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400);
      out.push(
        ...(await this.db.getAllAsync<LocalRow>(
          `SELECT * FROM ${table} WHERE id IN (${chunk.map(() => '?').join(',')})`,
          chunk,
        )),
      );
    }
    return out;
  }

  private async pendingIds(table: SyncedTable, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await this.db.getAllAsync<{ row_id: string }>(
      `SELECT row_id FROM sync_queue WHERE table_name = ? AND row_id IN (${ids.map(() => '?').join(',')})`,
      [table, ...ids],
    );
    return new Set(rows.map((r) => r.row_id));
  }

  private async columns(table: string): Promise<Set<string>> {
    const cached = this.columnCache.get(table);
    if (cached) return cached;
    const rows = await this.db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    const set = new Set(rows.map((r) => r.name));
    this.columnCache.set(table, set);
    return set;
  }
}

/** Number of rows waiting to be uploaded. */
export async function pendingCount(db: Database): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM sync_queue');
  return r?.n ?? 0;
}

/** Postgres returns `+00:00` offsets while the device writes `Z`: compare instants, not strings. */
function sameInstant(a: string, b: string): boolean {
  return a === b || Date.parse(a) === Date.parse(b);
}
