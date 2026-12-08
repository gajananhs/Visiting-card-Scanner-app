import { migrate } from './migrate';
import type { BindValue, Database, RunResult } from './types';

let instance: Database | null = null;
let opening: Promise<Database> | null = null;

const DB_NAME = 'tessera.db';

/** Wraps an expo-sqlite database in the minimal `Database` contract. */
async function openExpoDatabase(): Promise<Database> {
  const SQLite = await import('expo-sqlite');
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await db.execAsync('PRAGMA journal_mode = WAL;');
  return {
    execAsync: (sql) => db.execAsync(sql),
    runAsync: async (sql, params: BindValue[] = []): Promise<RunResult> => {
      const r = await db.runAsync(sql, params);
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    getAllAsync: <T,>(sql: string, params: BindValue[] = []) => db.getAllAsync<T>(sql, params),
    getFirstAsync: <T,>(sql: string, params: BindValue[] = []) => db.getFirstAsync<T>(sql, params),
    withTransactionAsync: (task) => db.withTransactionAsync(task),
  };
}

/** Opens and migrates the local database once. Safe to call repeatedly. */
export function initDatabase(): Promise<Database> {
  if (instance) return Promise.resolve(instance);
  if (!opening) {
    opening = (async () => {
      const db = await openExpoDatabase();
      await migrate(db);
      instance = db;
      return db;
    })().catch((e) => {
      opening = null;
      throw e;
    });
  }
  return opening;
}

export function getDatabase(): Database {
  if (!instance) throw new Error('Database not initialised. Call initDatabase() first.');
  return instance;
}

/** Test hook: inject an already-migrated database. */
export function setDatabaseForTesting(db: Database | null) {
  instance = db;
  opening = null;
}
