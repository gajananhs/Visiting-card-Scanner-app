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
  bucket: 'card-images' | 'voice-notes' | 'card-assets' | 'documents';
  /** `path` stores the object path (private buckets), `publicUrl` stores a URL. */
  store: 'path' | 'publicUrl';
  contentType: string;
  ext: string;
  /** Row column holding the MIME type, when it varies per row (documents). */
  contentTypeColumn?: string;
  /** Row column holding the original file name; its extension is used instead of `ext`. */
  fileNameColumn?: string;
  /** Not downloaded automatically on other devices; fetched when the user opens it. */
  lazy?: boolean;
}

export interface TableConfig {
  name: SyncedTable;
  jsonColumns: string[];
  boolColumns: string[];
  localOnly: string[];
  files: FileColumn[];
  /** Column used to build storage paths (`<uid>/<parent>/<id>.<ext>`). */
  parentColumn?: string;
  /**
   * Pull only this user's own rows. For tables whose RLS also lets other people
   * read rows (cards shared with an event are readable by every member): those
   * are fetched live by the event screens, never stored as this user's data.
   */
  ownRowsOnly?: boolean;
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
  networking_events: {
    name: 'networking_events',
    jsonColumns: [],
    boolColumns: [],
    localOnly: ['poster_local_uri'],
    files: [
      { local: 'poster_local_uri', remote: 'poster_path', bucket: 'card-images', store: 'path', contentType: 'image/jpeg', ext: 'jpg' },
    ],
    parentColumn: 'id',
  },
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
  // Append-only history of the user's own follow-ups (private, owner-only).
  contact_follow_ups: { name: 'contact_follow_ups', jsonColumns: [], boolColumns: [], localOnly: [], files: [] },
  event_contacts: { name: 'event_contacts', jsonColumns: [], boolColumns: [], localOnly: [], files: [] },
  message_templates: { name: 'message_templates', jsonColumns: [], boolColumns: [], localOnly: [], files: [] },
  documents: {
    name: 'documents',
    jsonColumns: [],
    boolColumns: [],
    localOnly: ['local_uri'],
    files: [
      {
        local: 'local_uri',
        remote: 'storage_path',
        bucket: 'documents',
        store: 'path',
        contentType: 'application/octet-stream',
        ext: 'bin',
        contentTypeColumn: 'mime_type',
        fileNameColumn: 'file_name',
        lazy: true,
      },
    ],
    parentColumn: 'id',
  },
  document_links: { name: 'document_links', jsonColumns: [], boolColumns: [], localOnly: [], files: [] },
  event_shared_contacts: {
    name: 'event_shared_contacts',
    jsonColumns: ['phones', 'emails', 'websites'],
    boolColumns: [],
    localOnly: ['card_image_local_uri'],
    files: [
      { local: 'card_image_local_uri', remote: 'card_image_path', bucket: 'card-images', store: 'path', contentType: 'image/jpeg', ext: 'jpg' },
    ],
    parentColumn: 'id',
    ownRowsOnly: true,
  },
  event_contact_notes: {
    name: 'event_contact_notes',
    jsonColumns: [],
    boolColumns: [],
    localOnly: [],
    files: [],
    ownRowsOnly: true,
  },
  // Follow-ups this user recorded on cards shared with an event. Saved here
  // first (so they work offline) and uploaded like any other row; the server
  // fills in actor_name, previous_status and recorded_at and refuses changes
  // to a record once stored. Other members' records are read live.
  event_contact_follow_ups: {
    name: 'event_contact_follow_ups',
    jsonColumns: [],
    boolColumns: [],
    localOnly: [],
    files: [],
    ownRowsOnly: true,
  },
};

/** File extension for an upload: from the row's file name when the column says so. */
export function fileExtension(f: FileColumn, row: Record<string, unknown>): string {
  if (f.fileNameColumn) {
    const m = /\.([A-Za-z0-9]{1,8})$/.exec(String(row[f.fileNameColumn] ?? ''));
    if (m) return m[1].toLowerCase();
  }
  return f.ext;
}

/** MIME type for an upload: from the row when the column says so. */
export function fileContentType(f: FileColumn, row: Record<string, unknown>): string {
  const v = f.contentTypeColumn ? row[f.contentTypeColumn] : null;
  return typeof v === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(v) ? v : f.contentType;
}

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
