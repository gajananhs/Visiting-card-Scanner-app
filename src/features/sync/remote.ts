import type { SyncedTable } from '@/db/types';

import type { RemoteRow } from './tables';

/** Server operations the sync engine depends on (Supabase in the app, a fake in tests). */
export interface RemoteAdapter {
  /** Full rows for the given ids that exist on the server. */
  fetchRows(table: SyncedTable, ids: string[]): Promise<RemoteRow[]>;
  upsert(table: SyncedTable, rows: RemoteRow[]): Promise<void>;
  /**
   * Rows changed after `since` (server clock), ascending by `server_updated_at`.
   * With `ownerId`, only rows whose `user_id` is that user.
   */
  pullSince(table: SyncedTable, since: string | null, limit: number, ownerId?: string): Promise<RemoteRow[]>;
}

export interface FileAdapter {
  exists(localUri: string): boolean;
  upload(bucket: string, path: string, localUri: string, contentType: string): Promise<void>;
  publicUrl(bucket: string, path: string): string;
  /** Downloads a private object into app storage and returns the local URI. */
  download(bucket: string, path: string, name: string, ext: string): Promise<string>;
  /** Storage path of an object in `bucket` from its public URL, or null if the URL is not one. */
  pathFromPublicUrl(bucket: string, url: string): string | null;
  /** Deletes objects from a bucket. */
  remove(bucket: string, paths: string[]): Promise<void>;
}

export class SyncError extends Error {
  constructor(
    message: string,
    readonly retryable = true,
  ) {
    super(message);
    this.name = 'SyncError';
  }
}
