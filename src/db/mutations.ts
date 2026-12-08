import { nowIso } from '@/lib/dates';

import { getDatabase } from './client';
import { emitChange } from './events';
import { SYNCED_TABLES, type BindValue, type Database, type SyncedTable } from './types';

export type Row = Record<string, BindValue>;

const isSynced = (table: string): table is SyncedTable => (SYNCED_TABLES as readonly string[]).includes(table);

/** Marks a row as needing upload. One queue entry per row; re-enqueue resets backoff. */
export async function enqueueSync(db: Database, table: SyncedTable, rowId: string) {
  const now = nowIso();
  await db.runAsync(
    `INSERT INTO sync_queue (table_name, row_id, attempts, last_error, next_attempt_at, enqueued_at)
     VALUES (?, ?, 0, NULL, ?, ?)
     ON CONFLICT(table_name, row_id) DO UPDATE SET
       attempts = 0, last_error = NULL, next_attempt_at = excluded.next_attempt_at, enqueued_at = excluded.enqueued_at`,
    [table, rowId, now, now],
  );
}

function normalize(values: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(values)) {
    out[k] = typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v;
  }
  return out;
}

export async function insertRow(table: SyncedTable, values: Row, db: Database = getDatabase()): Promise<void> {
  const now = nowIso();
  const row = normalize({ created_at: now, updated_at: now, deleted_at: null, ...values });
  const cols = Object.keys(row);
  await db.runAsync(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    cols.map((c) => row[c]),
  );
  await enqueueSync(db, table, String(row.id));
  emitChange(table, 'sync_queue');
}

export async function updateRow(
  table: SyncedTable,
  id: string,
  patch: Row,
  db: Database = getDatabase(),
): Promise<void> {
  const row = normalize({ ...patch, updated_at: nowIso() });
  const cols = Object.keys(row);
  await db.runAsync(
    `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
    [...cols.map((c) => row[c]), id],
  );
  await enqueueSync(db, table, id);
  emitChange(table, 'sync_queue');
}

/** Soft-deletes every live row matching `where` and queues the deletions for sync. */
export async function softDeleteWhere(
  table: SyncedTable,
  where: string,
  params: BindValue[],
  db: Database = getDatabase(),
): Promise<number> {
  const ids = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM ${table} WHERE deleted_at IS NULL AND (${where})`,
    params,
  );
  if (ids.length === 0) return 0;
  const now = nowIso();
  for (const { id } of ids) {
    await db.runAsync(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now, now, id]);
    if (isSynced(table)) await enqueueSync(db, table, id);
  }
  emitChange(table, 'sync_queue');
  return ids.length;
}

export const softDeleteById = (table: SyncedTable, id: string, db?: Database) =>
  softDeleteWhere(table, 'id = ?', [id], db);
