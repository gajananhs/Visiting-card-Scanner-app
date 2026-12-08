import type { SyncedTable } from '@/db/types';

/**
 * How each local table maps onto its Supabase counterpart. Column names are
 * identical on both sides except for device-only columns, which are never
 * uploaded and are preserved when remote rows are applied locally.
 */
export interface FileColumn {
  /** Device path column. */
  local: string;
  /** Remote column receiving the storage path or public URL. */
  remote: string;
  bucket: 'card-images' | 'voice-notes' | 'card-assets';
  /** `path` stores the object path (private buckets), `publicUrl` stores a URL. */
  store: 'path' | 'publicUrl';
  contentType: string;
  ext: string;
}

export interface TableConfig {
  name: SyncedTable;
  jsonColumns: string[];
  boolColumns: string[];
  localOnly: string[];
  files: FileColumn[];
  /** Column used to build storage paths (`<uid>/<parent>/<id>.<ext>`). */
  parentColumn?: string;
}

export const TABLE_CONFIG: Record<SyncedTable, TableConfig> = {
  contacts: {
    name: 'contacts',
    jsonColumns: ['phones', 'emails', 'websites', 'socials', 'custom_fields'],
    boolColumns: ['is_favorite'],
    localOnly: ['search_text', 'avatar_uri'],
    files: [],
  },
  tags: { name: 'tags', jsonColumns: [], boolColumns: [], localOnly: [], files: [] },
  networking_events: { name: 'networking_events', jsonColumns: [], boolColumns: [], localOnly: [], files: [] },
  digital_cards: {
    name: 'digital_cards',
    jsonColumns: ['theme', 'fields', 'visibility'],
    boolColumns: ['is_active', 'is_primary'],
    localOnly: ['photo_local_uri', 'logo_local_uri', 'view_count'],
    files: [
      { local: 'photo_local_uri', remote: 'photo_url', bucket: 'card-assets', store: 'publicUrl', contentType: 'image/jpeg', ext: 'jpg' },
      { local: 'logo_local_uri', remote: 'logo_url', bucket: 'card-assets', store: 'publicUrl', contentType: 'image/png', ext: 'png' },
    ],
    parentColumn: 'id',
  },
  contact_tags: { name: 'contact_tags', jsonColumns: [], boolColumns: [], localOnly: [], files: [] },
  contact_card_images: {
    name: 'contact_card_images',
    jsonColumns: [],
    boolColumns: [],
    localOnly: ['local_uri'],
    files: [
      { local: 'local_uri', remote: 'storage_path', bucket: 'card-images', store: 'path', contentType: 'image/jpeg', ext: 'jpg' },
    ],
    parentColumn: 'contact_id',
  },
  contact_notes: {
    name: 'contact_notes',
    jsonColumns: [],
    boolColumns: [],
    localOnly: ['audio_local_uri'],
    files: [
      { local: 'audio_local_uri', remote: 'audio_storage_path', bucket: 'voice-notes', store: 'path', contentType: 'audio/mp4', ext: 'm4a' },
    ],
    parentColumn: 'contact_id',
  },
  contact_interactions: { name: 'contact_interactions', jsonColumns: [], boolColumns: [], localOnly: [], files: [] },
  follow_up_reminders: {
    name: 'follow_up_reminders',
    jsonColumns: [],
    boolColumns: [],
    localOnly: ['notification_id'],
    files: [],
  },
  event_contacts: { name: 'event_contacts', jsonColumns: [], boolColumns: [], localOnly: [], files: [] },
};

export type LocalRow = Record<string, unknown> & { id: string; updated_at: string };
export type RemoteRow = Record<string, unknown> & { id: string; updated_at: string; server_updated_at?: string };

/** Local SQLite row → payload for Supabase upsert. */
export function toRemote(cfg: TableConfig, row: LocalRow, userId: string): RemoteRow {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (cfg.localOnly.includes(key)) continue;
    if (cfg.jsonColumns.includes(key)) {
      out[key] = typeof value === 'string' ? safeParse(value) : value;
    } else if (cfg.boolColumns.includes(key)) {
      out[key] = value === 1 || value === true;
    } else {
      out[key] = value;
    }
  }
  out.user_id = userId;
  return out as RemoteRow;
}

/** Supabase row → columns to write locally (device-only columns untouched). */
export function fromRemote(cfg: TableConfig, row: RemoteRow, localColumns: Set<string>): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const [key, value] of Object.entries(row)) {
    if (!localColumns.has(key) || cfg.localOnly.includes(key)) continue;
    if (cfg.jsonColumns.includes(key)) out[key] = JSON.stringify(value ?? (key.endsWith('s') ? [] : {}));
    else if (cfg.boolColumns.includes(key)) out[key] = value ? 1 : 0;
    else if (value === undefined) continue;
    else out[key] = value as string | number | null;
  }
  return out;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
