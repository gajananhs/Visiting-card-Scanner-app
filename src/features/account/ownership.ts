import { getDatabase } from '@/db/client';
import { emitChange } from '@/db/events';
import { SYNCED_TABLES, type Database } from '@/db/types';
import { TABLE_CONFIG } from '@/features/sync/tables';

import { OTHER_ACCOUNT_ROW_SQL } from './ownerSql';

/**
 * Local rows remember which account they belong to (`user_id`: a Clerk user id;
 * null for rows created while signed out — see ownerSql.ts for legacy ids). If someone signs out and a *different* account
 * signs in on the same phone, the previous account's rows must neither be
 * shown to the new user nor uploaded into the new account, so sync refuses to
 * run until they are removed (they are still backed up in their own account).
 */

/** True when this device holds rows that belong to an account other than `userId`. */
export async function hasForeignData(userId: string, db: Database = getDatabase()): Promise<boolean> {
  for (const table of SYNCED_TABLES) {
    const row = await db.getFirstAsync<{ found: number }>(
      `SELECT 1 AS found FROM ${table} WHERE ${OTHER_ACCOUNT_ROW_SQL} LIMIT 1`,
      [userId],
    );
    if (row) return true;
  }
  return false;
}

/**
 * Deletes every row owned by another account, its queued uploads and its
 * pull cursors. Returns the device file URIs those rows referenced so the
 * caller can delete the files.
 */
export async function removeForeignData(userId: string, db: Database = getDatabase()): Promise<string[]> {
  const files: string[] = [];
  await db.withTransactionAsync(async () => {
    for (const table of [...SYNCED_TABLES].reverse()) {
      for (const f of TABLE_CONFIG[table].files) {
        const rows = await db.getAllAsync<{ uri: string | null }>(
          `SELECT ${f.local} AS uri FROM ${table} WHERE ${OTHER_ACCOUNT_ROW_SQL}`,
          [userId],
        );
        for (const r of rows) if (r.uri) files.push(r.uri);
      }
      await db.runAsync(
        `DELETE FROM sync_queue WHERE table_name = ? AND row_id IN (SELECT id FROM ${table} WHERE ${OTHER_ACCOUNT_ROW_SQL})`,
        [table, userId],
      );
      await db.runAsync(`DELETE FROM ${table} WHERE ${OTHER_ACCOUNT_ROW_SQL}`, [userId]);
    }
    await db.runAsync(`DELETE FROM app_meta WHERE key LIKE 'pull_cursor:%' AND key NOT LIKE ?`, [`pull_cursor:${userId}:%`]);
    // Cached list of another account's shared/joined events.
    await db.runAsync(`DELETE FROM app_meta WHERE key LIKE 'shared_events:%' AND key <> ?`, [`shared_events:${userId}`]);
    await db.runAsync(`DELETE FROM app_meta WHERE key LIKE 'event_overview:%' AND key <> ?`, [`event_overview:${userId}`]);
    // Invitation links another account created on this phone.
    await db.runAsync(`DELETE FROM app_meta WHERE key LIKE 'event_invite:%' AND key NOT LIKE ?`, [`event_invite:${userId}:%`]);
  });
  emitChange(...SYNCED_TABLES, 'sync_queue');
  return files;
}
