# Collaborative events and QR invitations

An event owner invites other Event Card Scanner users with a QR code. Members scan business cards for the event, and every member sees them live. Nothing else about anyone's account is shared.

## How it works

| Step | Where | What happens |
|---|---|---|
| 1 | Owner: event page → **Invite Members** | The app asks the server for an invitation (`create_event_invitation`). The owner becomes the event's `owner` member. A random 64-hex token (2 × 122 bits from `gen_random_uuid`) is returned once; only its SHA-256 is stored. |
| 2 | Owner shows the QR / shares the link | The QR holds `tessera://events/join?token=<token>`. The share message also includes the bare code. |
| 3 | Invitee: Events → **Join event** (or any in-app QR scan) | The app calls `get_event_invitation`, which shows the event name, dates, place, organizer and member count. Expired, revoked, used-up or unknown invitations reveal nothing about the event. **Nothing is joined yet.** |
| 4 | Invitee taps **Accept & join** | `accept_event_invitation` adds the membership. Running it twice does nothing extra (one row per event and user). **Decline** makes no server call. |
| 5 | Any member: **Scan Business Card** | The normal scan, OCR and review flow runs. On save, the card goes into the scanner's own contacts as before, and a copy of its shareable fields is written to `event_shared_contacts`. That copy holds the name, company, designation, phones, emails, websites, address, lead status and the card photo. |
| 6 | All members | The dashboard (Overview · Shared contacts · Members · Activity · Invitations) is updated through Supabase Realtime. |

A private contact can also be shared later: open the contact, then ••• → **Share with an event team**. It is never shared unless the user does this.

## Data model (migration `20261216000000_shared_events.sql`)

These tables are new. The existing `networking_events` (the event itself, owned by `user_id`) and `contacts` tables are reused unchanged.

- **`event_members`**: `(event_id, user_id)` is unique. `role` is `owner` or `member`. `status` is `active`, `removed` or `left`. Also holds `display_name`.
- **`event_invitations`**: `token_hash` (unique), `expires_at`, `revoked_at`, `max_uses`, `use_count`. Clients cannot read the hash.
- **`event_shared_contacts`**: the shared card, owned by the scanner (`user_id`). `source_contact_id` points to the scanner's private contact, and `(event_id, source_contact_id)` must be unique among live rows. Rows are soft-deleted.
- **`event_contact_notes`**: private notes on a shared card. Only the author can read them.
- **`event_activity`**: the feed. It is written only by triggers and functions.

## Security model

- **Identity.** Every id is `requesting_user_id()`, the Clerk `sub` taken from the verified JWT. Client-supplied ids are never trusted.
- **Membership.** `is_event_member(event)` means an active membership in an event that has not been deleted. Deleting the event ends everyone's access.
- **RLS.**
  - Members read the event's members, shared cards and activity.
  - Scanners insert and update only their own cards, and only while they are members.
  - Notes are readable only by their author.
  - Only the owner can read invitations.
  - `anon` gets nothing.
  - Clients have no write privilege on members, invitations or activity. All changes go through `SECURITY DEFINER` functions that check the caller: `create_event_invitation`, `accept_event_invitation`, `revoke_event_invitation`, `remove_event_member`, `leave_event` and `remove_shared_contact`.
- **Triggers.** A shared card can't be moved to another event or re-pointed at a different source contact. It also can't be restored after removal or have its image path pointed at someone else's folder.
- **Removal is immediate.** Each request re-checks RLS. Realtime only delivers rows the subscriber may read. A removed member can still read their own membership row, so their open screen learns at once that access has ended.
- **Rejoining.** A removed member cannot rejoin with an invitation created before the removal. The owner has to issue a new one.
- **Images.** Images stay in the scanner's private `card-images/<uid>/…` folder. An extra storage SELECT policy lets members read exactly the objects that live shared cards point at. The existing owner-folder policies are unchanged.
- **Unchanged.** `networking_events` and `contacts` stay owner-only. Members read event details through `my_shared_events()` and `get_event_invitation()`. Older app versions and the sync engine therefore never receive other people's events.

## Offline

- **Scanning offline.** A card shared offline is saved in the local `event_shared_contacts` table (SQLite v4) and queued like any other row. The sync engine uploads its image to the scanner's folder, then upserts the row by its device-generated id, so retries never duplicate it.
- **Pulling.** The engine pulls only the user's own shared rows (`ownRowsOnly`). Other members' cards are read live by the event screens and never stored as the user's data, so the "data from another account" check is unaffected.
- **Rejected rows.** If a row is refused (for example the user was removed while offline), the batch is retried row by row. Other uploads are not held back, and the refused row stays queued with its error rather than being dropped.
- **Offline list.** The list of shared and joined events is cached per account, so a joined event can still be chosen for scanning offline.

## Tests

- `supabase/tests/shared_events_test.sql` covers three identities (owner A, member B, unrelated C): invite, preview without joining, accept (idempotent), sharing, visibility, private notes, outsider denial, cross-event denial, removal, re-join rules, single-use, revoked and expired invitations, moderation, leaving, event deletion and `anon`.
- Run all SQL checks: `psql -f supabase/tests/supabase_stubs.sql`, every migration, then `rls_test.sql`, `ai_quota_test.sql` and `shared_events_test.sql`.
- Jest:
  - `src/features/events/shared/__tests__/*`: invite parsing, list merge, the Join screen (no auto-join) and the dashboard.
  - `src/db/__tests__/sharedContacts.test.ts`: schema v4 and the repository.
  - `src/features/sync/__tests__/sharedEventSync.test.ts`: offline upload, own-rows pull and per-row retry.
  - The auth-gate test now also covers invitation and shared-event deep links.

## Rollback

`supabase/rollback/20261216000000_shared_events.down.sql` removes only what the migration added. It deletes all collaboration data.
