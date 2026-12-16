import type { SupabaseClient } from '@supabase/supabase-js';

import type { SyncedTable } from '@/db/types';
import { downloadTo, fileExists, readBytes } from '@/services/files';

import { SyncError, type FileAdapter, type RemoteAdapter } from './remote';
import type { RemoteRow } from './tables';

export function createSupabaseRemote(client: SupabaseClient): RemoteAdapter {
  return {
    async fetchRows(table: SyncedTable, ids: string[]) {
      if (!ids.length) return [];
      const out: RemoteRow[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await client.from(table).select('*').in('id', ids.slice(i, i + 100));
        if (error) throw new SyncError(`${table}: ${error.message}`);
        out.push(...((data ?? []) as RemoteRow[]));
      }
      return out;
    },
    async upsert(table: SyncedTable, rows: RemoteRow[]) {
      for (let i = 0; i < rows.length; i += 100) {
        const { error } = await client.from(table).upsert(rows.slice(i, i + 100), { onConflict: 'id' });
        if (error) throw new SyncError(`${table}: ${error.message}`, error.code !== '42501');
      }
    },
    async pullSince(table: SyncedTable, since: string | null, limit: number, ownerId?: string) {
      let query = client.from(table).select('*').order('server_updated_at', { ascending: true }).limit(limit);
      if (ownerId) query = query.eq('user_id', ownerId);
      if (since) query = query.gt('server_updated_at', since);
      const { data, error } = await query;
      if (error) throw new SyncError(`${table}: ${error.message}`);
      return (data ?? []) as RemoteRow[];
    },
  };
}

export function createSupabaseFiles(client: SupabaseClient): FileAdapter {
  return {
    exists: (uri) => fileExists(uri),
    async upload(bucket, path, localUri, contentType) {
      const bytes = await readBytes(localUri);
      const { error } = await client.storage.from(bucket).upload(path, bytes, { contentType, upsert: true });
      if (error) throw new SyncError(`Upload failed: ${error.message}`);
    },
    publicUrl(bucket, path) {
      return client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    },
    async download(bucket, path, name, ext) {
      const { data, error } = await client.storage.from(bucket).createSignedUrl(path, 300);
      if (error || !data?.signedUrl) throw new SyncError(`Download failed: ${error?.message ?? 'no URL'}`);
      const area = bucket === 'voice-notes' ? 'audio' : bucket === 'documents' ? 'docs' : 'cards';
      return downloadTo(data.signedUrl, area, name, ext);
    },
    pathFromPublicUrl(bucket, url) {
      // storage-js builds public URLs as encodeURI(`<storage>/object/public/<bucket>/<path>`).
      const marker = `/object/public/${bucket}/`;
      const at = url.indexOf(marker);
      if (at < 0) return null;
      try {
        return decodeURI(url.slice(at + marker.length).split('?')[0]) || null;
      } catch {
        return null;
      }
    },
    async remove(bucket, paths) {
      if (!paths.length) return;
      const { error } = await client.storage.from(bucket).remove(paths);
      if (error) throw new SyncError(`Remove failed: ${error.message}`);
    },
  };
}
