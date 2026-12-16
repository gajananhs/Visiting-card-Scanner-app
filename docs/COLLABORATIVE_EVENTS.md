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
| 6 | All members | The dashboard (Overview · Follow-ups · Shared contacts · Members · Activity · Invitations) is updated through Supabase Realtime. |

A private contact can also be shared later: open the contact, then ••• → **Share with an event team**. It is never shared unless the user does this.

## Inviting people who don't have the app (deferred invitations)

The QR code holds `https://<card site>/invite/<token>`. Production uses `https://gajanan12-tessera.expo.app`, the EAS Hosting site that already serves card pages, with Android App Links verified for it. A Canares subdomain such as `events.canares.com` can replace it later: point DNS at the host, set `EXPO_PUBLIC_CARD_BASE_URL`, serve `assetlinks.json` there and rebuild the app. That has **not** been configured.

| Who scans | What happens |
|---|---|
| Has the app (new build) | Android App Links open the link in the app. The link is held through sign-in if needed, then the **Join** screen shows the event with Accept / Decline. Scanning never joins anyone. |
| Has the app (in-app scanner) | Same Join screen. Older `tessera://events/join?token=` codes still work. |
| No app | The web invitation page (`web-card/invite.html`) shows the event name, dates, place, organizer and inviter, and a **Download App** button. It states that downloading and signing in with Google joins the event. |

**Recovering the invitation after install.** The app tries these in order:

1. **Google Play Install Referrer.**
   - The page's Play button adds `referrer=invite=<token>` to the listing URL.
   - On the first launch after a fresh install, the app reads it once with `expo-application`'s `getInstallReferrerAsync()`.
   - This is the reliable path, but it only applies to installs from Google Play.
2. **Clipboard, for direct APK downloads while the app is not on Play.**
   - The Download button copies the invitation link, and the page says so.
   - On the first launch after a fresh install (nobody signed in, intro never seen), the app reads the clipboard **once**. It accepts only a link of the form `https://<our card site>/invite/<64 hex>`.
   - Android 12+ shows its "pasted from clipboard" notice when this happens.
   - Existing users who update the app never have their clipboard read.
3. **Fallbacks.**
   - The page remembers the invitation in that browser. The home page `/` links back to it.
   - The page offers **Open invitation in the app**, an Android `intent://` link carrying `?via=web`.
   - It shows the code for Events → Join event.

Paid deferred-link services and IP/device fingerprinting were not used. Fingerprinting is unreliable on mobile networks and would identify people without their knowledge.

**After Google sign-in** (`PendingInviteHandler`):

- An invitation recovered from Play, the clipboard or the web page's button calls `accept_event_invitation`, then opens the event dashboard. The web page asked for that consent.
- A plain link opens the Join screen instead.
- Expired, revoked, used or "removed" invitations open the Join screen, which explains why. Nothing is joined.
- Offline: the invitation is kept and retried when the connection returns.
- The pending invitation is stored on the phone (AsyncStorage, at most 31 days), survives restarts, is handled once and then deleted. Install-time recovery runs once per install, so leaving an event later never re-joins it.

**Server.** `20261217000000_public_invitation_preview.sql` adds `get_public_event_invitation(token)`, which the page calls with the anon key.

- It returns status only for unusable invitations.
- For valid invitations it returns the name, dates, venue, city, organizer, inviter and expiry.
- It never returns the event id, description, address, members or contacts. It never joins.
- Joining still requires a signed-in Clerk user and every check in `accept_event_invitation`.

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
  - The owner reads every invitation of the event; a member reads only the invitations they created (while still a member).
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

## Member invitations, follow-ups and statistics (migration `20261218000000_member_invites_follow_ups.sql`)

### Permissions

| Action | Owner | Member | Removed / former member | Outsider |
|---|---|---|---|---|
| Create an invitation (QR / link) | yes | yes (max 10 active each, 100 per event) | no | no |
| See invitations | all | own | no | no |
| Revoke an invitation | any | own | no | no |
| Remove members, edit the event, remove others' cards | yes | no | no | no |
| Record / read team follow-ups on shared cards | yes | yes | no | no |
| Follow-up statistics | yes | yes | no | no |

- Invitees still have to accept. Duplicate memberships are impossible (`(event_id, user_id)` unique, accepting twice is a no-op). The app shows a member's open multi-use invitation again instead of creating a new one.
- `event_members.invited_by` records who invited each member; the activity feed shows "X joined the event · invited by Y".
- When a member is removed or leaves, every active invitation they created is revoked, and invitations they created stop working (the preview shows them as revoked).

### Follow-ups

- **Statuses** live in `follow_up_statuses` (pending, discussing, lead, customer, not_interested, wrong_contact, follow_up_required). New ones can be added there; the app shows unknown statuses with the server's label and a neutral badge.
- **Follow-up status is not the lead stage.** The lead pipeline (`contacts.lead_status`) is unchanged. Recording a follow-up on your own contact can optionally move the lead stage forward (never backwards), only when you leave that option ticked.
- **Private contacts**: `contact_follow_ups`, owner-only, synced like other personal data.
- **Shared cards**: `event_contact_follow_ups`, visible to the event's active members. The server checks membership on insert, takes the author from the token, fills in the author's name, the previous status and the time it stored the record. Records can't be edited or deleted; re-sending the same record (offline retry) is a no-op, so nothing is duplicated.
- The current status of a card is its latest record by the date of the follow-up. Each event keeps its own history. A contact shared with two events has two separate team histories plus your private one; the contact screen lists the team statuses under **In team events** and never mixes them with the private history.
- **Activity**: `follow_up_recorded`, `follow_up_status_changed`, `lead_converted`, `customer_converted`, `follow_up_scheduled` and `contact_scanned` (cards scanned straight into the event; `contact_shared` is used for existing contacts shared later). Entries are written by triggers when the record reaches the server, so offline follow-ups appear once they upload.
- **Statistics**: `event_follow_up_overview(event)` (members only) returns totals per status, overdue count, per-card current state and per-member Cards scanned / Follow-ups completed / Leads converted, counted from the records. `my_event_overview()` feeds the home screen's Events section.
- Account deletion (`delete-account`) removes the user's follow-up records with the rest of their data.

## Tests

- `supabase/tests/shared_events_test.sql` covers three identities (owner A, member B, unrelated C): invite, preview without joining, accept (idempotent), sharing, visibility, private notes, outsider denial, cross-event denial, removal, re-join rules, single-use, revoked and expired invitations, moderation, leaving, event deletion and `anon`.
- `supabase/tests/follow_ups_test.sql` covers four identities (owner A, member B invited by A, member C invited by B, outsider D): member invitations and limits, who sees and revokes which invitation, accept attribution, scanned vs shared cards, team follow-ups (author from the token, forged fields ignored, no edits or deletes, idempotent resend), statistics, private follow-ups, removal and leaving (access lost, invitations revoked, history kept), removed cards and `anon`.
- Run all SQL checks: `psql -f supabase/tests/supabase_stubs.sql`, every migration, then `rls_test.sql`, `ai_quota_test.sql`, `shared_events_test.sql` and `follow_ups_test.sql`.
- Jest:
  - `src/features/events/shared/__tests__/*`: invite parsing, list merge, the Join screen (no auto-join) and the dashboard.
  - `src/db/__tests__/sharedContacts.test.ts`: schema v4 and the repository.
  - `src/features/sync/__tests__/sharedEventSync.test.ts`: offline upload, own-rows pull and per-row retry.
  - The auth-gate test now also covers invitation and shared-event deep links.

## Rollback

`supabase/rollback/20261216000000_shared_events.down.sql` removes only what the migration added. It deletes all collaboration data.

`supabase/rollback/20261218000000_member_invites_follow_ups.down.sql` removes the follow-up tables, statuses and functions added later (deleting follow-up history); the earlier function bodies from `20261216000000`/`20261217000000` must then be re-applied.
