/**
 * Minimal database contract used by repositories and the sync engine.
 *
 * In the app it is backed by `expo-sqlite`; in unit tests by Node's built-in
 * `node:sqlite`, so repository and sync logic is exercised against a real
 * SQLite engine.
 */
export type BindValue = string | number | null | boolean | Uint8Array;

export interface RunResult {
  changes: number;
  lastInsertRowId: number;
}

export interface Database {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: BindValue[]): Promise<RunResult>;
  getAllAsync<T>(sql: string, params?: BindValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: BindValue[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

/** Tables replicated to Supabase. Order matters: parents before children. */
export const SYNCED_TABLES = [
  'contacts',
  'tags',
  'networking_events',
  'digital_cards',
  'contact_tags',
  'contact_card_images',
  'contact_notes',
  'contact_interactions',
  'follow_up_reminders',
  'contact_follow_ups',
  'event_contacts',
  'message_templates',
  'documents',
  'document_links',
  'event_shared_contacts',
  'event_contact_notes',
  'event_contact_follow_ups',
] as const;

export type SyncedTable = (typeof SYNCED_TABLES)[number];
export type TableName = SyncedTable | 'sync_queue' | 'app_meta';
