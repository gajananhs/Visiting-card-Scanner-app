import { migrate } from '@/db/migrate';
import type { BindValue, Database } from '@/db/types';

type SqliteModule = typeof import('node:sqlite');
type SqlParam = Exclude<BindValue, boolean>;

/**
 * In-memory SQLite database for Jest, backed by Node's built-in `node:sqlite`
 * and exposing the same `Database` contract the app gets from expo-sqlite.
 * Loaded with `process.getBuiltinModule` so Jest's resolver is not involved.
 */
export function createTestDatabase(): Database & { close(): void } {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as SqliteModule;
  const db = new DatabaseSync(':memory:');
  const bind = (params: BindValue[] = []): SqlParam[] =>
    params.map((v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v));

  return {
    async execAsync(sql) {
      db.exec(sql);
    },
    async runAsync(sql, params) {
      const r = db.prepare(sql).run(...bind(params));
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getAllAsync<T>(sql: string, params?: BindValue[]) {
      return db.prepare(sql).all(...bind(params)).map((row) => ({ ...row })) as T[];
    },
    async getFirstAsync<T>(sql: string, params?: BindValue[]) {
      const row = db.prepare(sql).get(...bind(params));
      return row ? ({ ...row } as T) : null;
    },
    async withTransactionAsync(task) {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close() {
      db.close();
    },
  };
}

/** A fresh database with the app's schema migrations applied. */
export async function createMigratedTestDatabase() {
  const db = createTestDatabase();
  await migrate(db);
  return db;
}
