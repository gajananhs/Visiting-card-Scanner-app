# Team workspaces — design proposal (not implemented)

Status: **deferred — Option C chosen for the beta (single-user).** Kept for a future release. Per-event collaboration (members, QR invitations, shared cards) is now built separately — see [COLLABORATIVE_EVENTS.md](COLLABORATIVE_EVENTS.md); organisation-wide workspaces below are still not built. Today every row in Supabase is visible only to the user who owns it (`user_id = auth.uid()` in every RLS policy).

## Requirements from the brief

- Teams share contacts and leads; leads can be assigned to a teammate.
- RLS must enforce access. Hiding things in the UI is not security.
- Private contacts must never become visible to a team automatically.

## Recommended design (option A — explicit sharing)

### Tables

- `workspaces (id, name, created_by, created_at, …)`
- `workspace_members (workspace_id, user_id, role owner|admin|member, joined_at)`
- `workspace_invites (id, workspace_id, token_hash, role, expires_at, used_by, used_at)`. An invite is a code or link that the admin passes on (no email service). Only a hash of the token is stored, and it is redeemed through a `SECURITY DEFINER` RPC that checks expiry and single use.
- `contacts` gains two nullable columns: `workspace_id` and `assigned_to`. **Null means private.** A contact is shared only when its owner explicitly moves it into a workspace (one by one, or by selecting several).

### RLS

- `is_member(ws uuid)`: a `SECURITY DEFINER` SQL function with a fixed `search_path`, so policies do not recurse.
- `contacts` select and update: `user_id = auth.uid() OR (workspace_id IS NOT NULL AND is_member(workspace_id))`. Insert stays owner-only.
- Child tables (notes, reminders, event links, images, documents links): access goes through `EXISTS` on the parent contact. Voice-note and image storage policies join on the contact in the same way.
- `enforce_owner` changes so that a member editing a shared contact cannot change `user_id` or `workspace_id`. Only the owner, or a workspace admin, can move a contact out of a workspace.
- `assigned_to` must reference a member of the same workspace, enforced by a trigger.
- No `anon` grants, and no DELETE policies (soft delete), as today.

### App changes

- **Sync pull:** RLS already decides which rows are returned, but local "foreign data" cleanup (`features/account/ownership.ts`) currently deletes every row whose `user_id` is not the signed-in user's. That would erase teammates' shared rows, so it must change to "not mine and not in one of my workspaces".
- When a member is removed, the next sync purges the shared rows from their device. The server already refuses them access at that point.
- UI:
  - workspace switcher on the Profile tab;
  - "Share with team" action on a contact or a selection;
  - assignee picker in the lead panel;
  - an "Assigned to me" filter.

### Effort and risk

This is about two to three days of careful work. It touches every RLS policy and the account-isolation code, both of which are security-critical, so it would ship with an extended live RLS test suite: member, non-member and removed-member cases for every table and storage bucket.

## Alternatives

- **B — all data owned by the workspace.** Simpler queries, but every contact would belong to a team by default. This conflicts with "private contacts must never become visible automatically". Not recommended.
- **C — defer.** Keep the app single-user for the beta. Everything else in the expansion works without teams.

## Questions

1. Option A, B or C?
2. Do members see every shared contact in the workspace, or only those assigned to them (admins see all)?
3. Are invite codes or links acceptable, given there is no email service?
4. When a member leaves, do their shared contacts stay with the workspace (ownership moves to the workspace owner) or leave with them?
