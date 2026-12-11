# Clerk migration — data-preservation audit (read-only, nothing changed)

Audited 2026-12-11 against Supabase project `zxtprlmajnvzktznzqzp` (the only project on the account) and the app code on branch `claude/relaxed-ramanujan-0a8yq7`. Every query was read-only, and no migration was written or applied.

## 1. Existing Supabase Auth users

| Table | Rows |
|---|---|
| `auth.users` | **0** |
| `auth.identities` | 0 |
| `auth.sessions` | 0 |

There are no Supabase accounts, so there are no UUIDs to map.

## 2. Server-side records and storage

Every application table holds **0 rows**: contacts, card images, notes, interactions, tags, contact_tags, digital cards, events, event_contacts, reminders, profiles, documents, document_links, message templates and ai_usage.

Storage buckets `card-images`, `voice-notes`, `card-assets` and `documents` hold **0 objects**.

**Conclusion: none of your existing data is in Supabase.** Google sign-in has never been enabled, so no device has ever synced.

## Where the existing data is

It is in the app's **local SQLite database and files on the phone(s)** where you used Tessera. Sign-in is optional, so the app works fully while signed out. Rows created while signed out have `user_id = NULL`.

What happens on first sign-in, with any identity provider (`features/sync/engine.ts`, `claimLocalRows`):

1. Every row with `user_id IS NULL` is assigned to the signed-in account and queued for upload.
2. Nothing is deleted, and local files (card images, voice notes, documents) stay on the device until they are uploaded.

### The one data-loss risk

If a phone's rows carry a **non-null** `user_id`, they were created while signed in to an older build that used email sign-in, before commit `735c3a7`. In that case, signing in with a new identity of any kind (Supabase Google, Clerk or anything else) shows the dialog **"Data from another account"**. Its destructive button, **"Remove and continue"**, deletes those rows and files from the phone. Because the cloud is empty, there is no other copy.

**Until this is resolved, on any phone that has real data: do not tap "Remove and continue". Tap "Sign out".** That keeps everything.

## 3–4. Identity mapping if Clerk is adopted

With zero server users, there is nothing to map. The real risks are structural:

- **IDs.** Clerk user IDs look like `user_2abc…`, not UUIDs.
  - Every RLS policy uses `auth.uid()` (35 places).
  - Every `user_id` column is a `uuid` with a foreign key to `auth.users`, which Clerk users would not have.
  - The storage policies and the `delete-account` function depend on the same things.
- **Recommended design if Clerk is required:**
  - Turn on Supabase's *third-party auth* integration for Clerk.
  - Add a table `app_users(id uuid primary key, clerk_user_id text unique not null)`.
  - Add a `SECURITY DEFINER` function `app_uid()` that maps `auth.jwt()->>'sub'` to that UUID. A row is created on first sign-in only for a verified Clerk token.
  - Switch policy checks and column defaults from `auth.uid()` to `app_uid()`.
  - Move the `user_id` foreign keys to `app_users`.
  - Keep `user_id` columns as UUIDs, so device rows and the sync queue need no change.
  - Rewrite `delete-account` to delete the Clerk user plus the `app_users` row.
- **Effort:** about 2–3 days. It touches every security policy and needs the live RLS suite rerun.
- **Cost:** Clerk adds an external service with its own pricing.
- **Alternative:** Supabase Google sign-in is already built and tested. It only needs the Google Web client ID and secret entered in the dashboard.

## 5. SQLite offline data and the pending sync queue

- Changing the identity provider changes nothing in SQLite. Rows keep their IDs, `sync_queue` is untouched, and orphan rows are claimed on first sign-in.
- The only path that deletes local data is the "Remove and continue" button described above.

**Proposed safeguard (not implemented, needs approval):**

- In the foreign-data dialog, offer **"Keep on this phone and sign out"** as the default.
- Offer **"Move into this account"** for rows whose owning account no longer exists on the server. This is checked online.
- Require typing a confirmation before anything is deleted.

## 6. Storage files

There are no server objects. Device files are referenced by local rows and uploaded on first sync under `<user uuid>/…`. Keeping the UUID-based `user_id`, as in the design above, keeps those paths valid.

## 7. Backup and rollback plan (before any production migration)

**A. Phones (where the real data is). Before installing any new build or signing in:**

1. In the app, go to Import & export, export **Excel** and **VCF**, and keep the files off the phone (Drive or email to yourself). This covers contacts, leads, notes, activity and events. It does not include images, voice notes or documents.
2. A full copy, including images and audio, is only possible with a cable, because the app's private storage is not readable without root. If you need a guaranteed full copy, I can add an in-app "Full backup (.zip)": the SQLite file plus every image, voice note and document, shared to Drive. This needs approval because it is a new feature.
3. **Install the new APK over the old one. Do not uninstall first.** Uninstalling erases the local database. The new APK uses the same package (`app.tessera.cards`) and the same EAS-managed signing key, and the SQLite schema upgrade (v1 → v2) only adds columns and tables.

**B. Supabase:**

1. Before applying a migration, take a logical dump: schema, data, RLS policies, functions, storage policies, and the auth config JSON. This is done through the Management API and stored off-project.
2. Every migration is additive, wrapped in one transaction, and has a written down-migration.
3. Rehearse first on a separate test project: apply, run the live RLS suite (110+ checks), roll back, and run it again.
4. Rollback means running the down-migration, or restoring the dump, and reverting the auth config. The app keeps working offline throughout, and unsynced rows stay queued on the phones.

## Questions before anything is changed

1. Is Clerk actually required? Nothing in the cloud needs migrating, and Supabase Google sign-in is built and only needs the two credentials.
2. Did you ever sign in on a phone with an older (email) build? If yes, that phone has the risk described above, and the safeguard should ship before anyone signs in.
3. Should I add the in-app full backup (.zip) and the safer foreign-data dialog before the beta APK?
