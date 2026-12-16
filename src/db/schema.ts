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
  /* v2 — lead pipeline, richer events, recurring reminders, templates, documents */
  `
  ALTER TABLE contacts ADD COLUMN lead_status TEXT NOT NULL DEFAULT 'new';
  ALTER TABLE contacts ADD COLUMN deal_value REAL;
  ALTER TABLE contacts ADD COLUMN deal_currency TEXT NOT NULL DEFAULT '';
  ALTER TABLE contacts ADD COLUMN status_changed_at TEXT;
  CREATE INDEX IF NOT EXISTS idx_contacts_status ON contacts(lead_status);

  ALTER TABLE networking_events ADD COLUMN exhibition TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN category TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN notes TEXT NOT NULL DEFAULT '';

  ALTER TABLE contact_notes ADD COLUMN event_id TEXT;
  CREATE INDEX IF NOT EXISTS idx_notes_event ON contact_notes(event_id);

  ALTER TABLE follow_up_reminders ADD COLUMN recurrence TEXT NOT NULL DEFAULT 'none';

  CREATE TABLE IF NOT EXISTS message_templates (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    name TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'any',
    subject TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    ${timestamps}
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    local_uri TEXT,
    storage_path TEXT,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_documents_alive ON documents(deleted_at, title);

  CREATE TABLE IF NOT EXISTS document_links (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    document_id TEXT NOT NULL,
    contact_id TEXT NOT NULL,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_document_links_contact ON document_links(contact_id);
  CREATE INDEX IF NOT EXISTS idx_document_links_document ON document_links(document_id);
  `,
  /* v3 — event details read from a poster or QR code (all optional, additive) */
  `
  ALTER TABLE networking_events ADD COLUMN organizer TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN start_time TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN end_time TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN address TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN city TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN website TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN registration_url TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN contact_phone TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN contact_email TEXT NOT NULL DEFAULT '';
  ALTER TABLE networking_events ADD COLUMN poster_local_uri TEXT;
  ALTER TABLE networking_events ADD COLUMN poster_path TEXT;
  `,
  /* v4 — collaborative events: cards this user shared with an event, and private notes on shared cards */
  `
  CREATE TABLE IF NOT EXISTS event_shared_contacts (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    event_id TEXT NOT NULL,
    source_contact_id TEXT,
    full_name TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    job_title TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    phones TEXT NOT NULL DEFAULT '[]',
    emails TEXT NOT NULL DEFAULT '[]',
    websites TEXT NOT NULL DEFAULT '[]',
    street TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    postal_code TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    lead_status TEXT NOT NULL DEFAULT 'new',
    card_image_local_uri TEXT,
    card_image_path TEXT,
    scanned_at TEXT NOT NULL,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_shared_contacts_event ON event_shared_contacts(event_id, scanned_at);
  CREATE INDEX IF NOT EXISTS idx_shared_contacts_source ON event_shared_contacts(source_contact_id);

  CREATE TABLE IF NOT EXISTS event_contact_notes (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    event_id TEXT NOT NULL,
    shared_contact_id TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_event_contact_notes_contact ON event_contact_notes(shared_contact_id, created_at);
  `,
  /* v5 — follow-up history (private contacts and cards shared with an event), how a shared card was added */
  `
  ALTER TABLE event_shared_contacts ADD COLUMN origin TEXT NOT NULL DEFAULT 'share';

  CREATE TABLE IF NOT EXISTS contact_follow_ups (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    contact_id TEXT NOT NULL,
    status TEXT NOT NULL,
    previous_status TEXT,
    notes TEXT NOT NULL DEFAULT '',
    followed_up_at TEXT NOT NULL,
    next_follow_up_at TEXT,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_contact_follow_ups_contact ON contact_follow_ups(contact_id, followed_up_at);

  CREATE TABLE IF NOT EXISTS event_contact_follow_ups (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    event_id TEXT NOT NULL,
    shared_contact_id TEXT NOT NULL,
    actor_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    previous_status TEXT,
    notes TEXT NOT NULL DEFAULT '',
    followed_up_at TEXT NOT NULL,
    next_follow_up_at TEXT,
    recorded_at TEXT,
    ${timestamps}
  );
  CREATE INDEX IF NOT EXISTS idx_event_follow_ups_contact ON event_contact_follow_ups(shared_contact_id, followed_up_at);
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;
