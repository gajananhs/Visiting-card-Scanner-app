# Offline-first sync

Tessera works with no network and no account. SQLite on the phone is the source of truth for the UI. When you're signed in, a sync engine replicates changes to and from Supabase in the background.

## Writing locally

Every write to a synced table goes through `src/db/mutations.ts`:

1. The row is written with `updated_at = now` (the client clock).
2. One entry per row goes into `sync_queue`. If the row is edited again before it uploads, the entry is reset rather than duplicated.
3. A change event re-runs any live queries on screen and schedules a sync.

Deletes are **soft** (`deleted_at` is set), so they replicate like any other edit. Deleting a contact soft-deletes its tags, images, notes, interactions, reminders and event links in one transaction.

## When sync runs

`src/features/sync/syncService.ts` starts a run (one at a time; extra requests are coalesced):

- 4 s after the last local change (debounced)
- when the app returns to the foreground
- when connectivity comes back
- when a user signs in
- every 5 minutes while the app is open
- when you tap **Sync now** (Profile → Sync & backup)

Automatic triggers respect **Settings → Sync → Auto sync**.

## One run

`SyncEngine.run()` (`src/features/sync/engine.ts`). Every step is idempotent, so an interrupted run can simply run again.

1. **Check ownership:** local rows must belong to the signed-in account (see [Accounts on a shared phone](#accounts-on-a-shared-phone)).
2. **Claim:** rows created while signed out (`user_id IS NULL`) are assigned to the user and queued.
3. **Push**, table by table with parents before children, in batches of 100:
   1. Upload files the rows reference: card images and voice notes to private buckets as `<uid>/<contact>/<row>.<ext>`; card photos and logos to the public bucket, with a versioned name so caches refresh.
   2. Fetch the server copies of the batch and resolve conflicts (below).
   3. Upsert the rows that win. Device-only columns (`search_text`, local file paths, `notification_id`, `view_count`) are never sent.
   4. Delete public files the server row no longer points to: a card photo or logo that was replaced or removed, or the files of a deleted card. Anyone with a public URL can open it, so old files shouldn't stay reachable. This is best effort, and only inside the user's own folder.
   5. Clear the queue entries, unless the row was edited again during the push.
4. **Pull**, table by table: fetch rows whose `server_updated_at` is after the saved cursor, 500 at a time, and merge them.
   - The first page re-reads a 15-second window before the cursor, because a transaction that committed late can carry a slightly older server timestamp. Re-reading is harmless: unchanged rows are skipped.
   - The cursor is stored per user and per table in `app_meta`, and it only moves forward.
5. **Download** private files that rows reference but this phone doesn't have yet (for example, scans made on another device).
6. **Follow-up:** rebuild contact search text for pulled contacts, and schedule or cancel local notifications for reminders that changed on another device.

## Conflict policy: last write wins

`resolveConflict(local.updated_at, remote.updated_at)` (`conflict.ts`):

| Situation | Result |
| --- | --- |
| Local edit newer than the server copy | local is pushed |
| Server copy newer than an unsynced local edit | server copy replaces local; counted as a conflict |
| Same instant | server wins (it's the shared source of truth) |
| Edit on one device, delete on another | whichever happened later wins; an edit after a delete brings the row back |

Postgres returns timestamps as `+00:00` while devices write `Z`, so comparisons use instants, never strings. Profile → Sync & backup shows when conflicts were resolved.

The policy is whole-row, not per field: if two devices edit different fields of the same contact while both are offline, the later edit wins entirely. That's a deliberate trade-off for predictability. A field-level merge could be added on top of `updated_at` per column if it's ever needed.

## Failures and retries

- If a batch fails (network, server error), each entry is retried with exponential backoff: 10 s, 20 s, 40 s … up to 30 minutes. `last_error` is kept on the queue entry, and the UI shows "N changes will be retried automatically".
- If the engine stops mid-run, the next run picks up where it left off. Nothing is marked done until the server has accepted it.
- A file that can't be uploaded keeps its row in the queue. Downloads are best effort and retried on the next run.
- Private files (card scans, voice notes) of deleted contacts stay in storage, readable only by their owner, until the account is deleted. A public file that fails to delete is not retried.

## Server guarantees

These come from `supabase/migrations`:

- `server_updated_at` comes from the server clock (`clock_timestamp()`), so clients can't skew the cursor.
- `user_id` defaults to `auth.uid()`. A trigger rejects any other value and any later change to it, and RLS limits every row to its owner.
- Data tables have no delete policy (only the user's own storage files do), so clients can only soft-delete rows, and every device sees deletions. Rows are removed for real only when the account is deleted (`on delete cascade`).

## Accounts on a shared phone

Each row records its owner (`user_id`). When someone signs out they choose:

- **Keep data on this phone:** they'll sign back in on their own phone.
- **Remove data from this phone:** Tessera syncs first, warns about changes that couldn't upload, then wipes the device.

If a *different* account signs in while the previous account's rows are still on the phone, nothing syncs until the new user removes them (they're still backed up in their own account) or signs out. This stops one account's contacts from being shown to, or uploaded into, another account. `src/features/account/ownership.ts` implements this check.

## Tests

`src/features/sync/__tests__/engine.test.ts` runs the engine against the real SQLite schema (`node:sqlite`) and an in-memory Supabase stand-in with a server clock. It covers push, claim, soft deletes, both conflict directions, backoff and retry, file upload and download, removing replaced public files, pull paging and the overlap window. See [TESTING.md](TESTING.md).
