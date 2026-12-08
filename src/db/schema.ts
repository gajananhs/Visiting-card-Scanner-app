/**
 * Local SQLite schema, versioned with `PRAGMA user_version`.
 *
 * Every replicated table carries:
 *   - `id` (UUID generated on device)
 *   - `user_id` (filled in once the user signs in)
 *   - `created_at`, `updated_at` (client clock, used for last-write-wins)
 *   - `deleted_at` (soft delete so deletions replicate)
 *
 * Columns ending in `_local_uri`, `local_uri`, `search_text` and
 * `notification_id` are device-only and never sent to the server.
 */

const timestamps = `
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT`;

export const MIGRATIONS: string[] = [
  /* v1 — initial schema */
  `
  CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    prefix TEXT NOT NULL DEFAULT '',
    first_name TEXT NOT NULL DEFAULT '',
    last_name TEXT NOT NULL DEFAULT '',
    full_name TEXT NOT NULL DEFAULT '',
    job_title TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    phones TEXT NOT NULL DEFAULT '[]',
    emails TEXT NOT NULL DEFAULT '[]',
    websites TEXT NOT NULL DEFAULT '[]',
    socials TEXT NOT NULL DEFAULT '[]',
    street TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    postal_code TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    custom_fields TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '',
    is_favorite INTEGER NOT NULL DEFAULT 0,
    lead_rating TEXT,
    source TEXT NOT NULL DEFAULT 'manual',
    met_at TEXT NOT NULL DEFAULT '',
    met_on TEXT,
    avatar_uri TEXT,
    raw_ocr_text TEXT NOT NULL DEFAULT '',
    search_text TEXT NOT NULL DEFAULT '',
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_contacts_alive ON contacts(deleted_at, full_name);
  CREATE INDEX IF NOT EXISTS idx_contacts_created ON contacts(created_at);
  CREATE INDEX IF NOT EXISTS idx_contacts_company ON contacts(company);

  CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#0D8A72',
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_tags_name ON tags(name);

  CREATE TABLE IF NOT EXISTS contact_tags (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    contact_id TEXT NOT NULL,
    tag_id TEXT NOT NULL,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_contact_tags_contact ON contact_tags(contact_id);
  CREATE INDEX IF NOT EXISTS idx_contact_tags_tag ON contact_tags(tag_id);

  CREATE TABLE IF NOT EXISTS contact_card_images (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    contact_id TEXT NOT NULL,
    side TEXT NOT NULL DEFAULT 'front',
    local_uri TEXT,
    storage_path TEXT,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_card_images_contact ON contact_card_images(contact_id);

  CREATE TABLE IF NOT EXISTS contact_notes (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    contact_id TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    body TEXT NOT NULL DEFAULT '',
    audio_local_uri TEXT,
    audio_storage_path TEXT,
    duration_ms INTEGER,
    transcript TEXT,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_notes_contact ON contact_notes(contact_id, created_at);

  CREATE TABLE IF NOT EXISTS contact_interactions (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    contact_id TEXT NOT NULL,
    type TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    occurred_at TEXT NOT NULL,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_interactions_contact ON contact_interactions(contact_id, occurred_at);

  CREATE TABLE IF NOT EXISTS follow_up_reminders (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    contact_id TEXT,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    due_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    completed_at TEXT,
    notification_id TEXT,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_reminders_due ON follow_up_reminders(status, due_at);
  CREATE INDEX IF NOT EXISTS idx_reminders_contact ON follow_up_reminders(contact_id);

  CREATE TABLE IF NOT EXISTS networking_events (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    name TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    starts_on TEXT,
    ends_on TEXT,
    ${timestamps}
  );

  CREATE TABLE IF NOT EXISTS event_contacts (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    event_id TEXT NOT NULL,
    contact_id TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_event_contacts_event ON event_contacts(event_id);
  CREATE INDEX IF NOT EXISTS idx_event_contacts_contact ON event_contacts(contact_id);

  CREATE TABLE IF NOT EXISTS digital_cards (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    kind TEXT NOT NULL DEFAULT 'personal',
    label TEXT NOT NULL DEFAULT '',
    slug TEXT NOT NULL UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1,
    is_primary INTEGER NOT NULL DEFAULT 0,
    theme TEXT NOT NULL DEFAULT '{}',
    fields TEXT NOT NULL DEFAULT '{}',
    visibility TEXT NOT NULL DEFAULT '{}',
    photo_local_uri TEXT,
    photo_url TEXT,
    logo_local_uri TEXT,
    logo_url TEXT,
    view_count INTEGER NOT NULL DEFAULT 0,
    ${timestamps}
  );

  CREATE TABLE IF NOT EXISTS sync_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name TEXT NOT NULL,
    row_id TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    next_attempt_at TEXT NOT NULL,
    enqueued_at TEXT NOT NULL,
    UNIQUE(table_name, row_id)
  );
  CREATE INDEX IF NOT EXISTS idx_sync_queue_ready ON sync_queue(next_attempt_at);

  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;
