-- Rollback for 20261218000000_member_invites_follow_ups.sql.
-- WARNING: drops every follow-up record (private and shared) and the
-- activity details column. Run only to undo a failed deployment, after
-- exporting anything worth keeping. Restores the owner-only invitation rules
-- by re-running the function definitions from 20261216000000_shared_events.sql
-- and 20261217000000_public_invitation_preview.sql afterwards.

do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'event_contact_follow_ups') then
    alter publication supabase_realtime drop table public.event_contact_follow_ups;
  end if;
end $$;

drop function if exists public.my_event_overview();
drop function if exists public.event_follow_up_overview(uuid);
drop table if exists public.event_contact_follow_ups;
drop function if exists public.event_follow_up_activity();
drop function if exists public.guard_event_follow_up();
drop table if exists public.contact_follow_ups;
drop function if exists public.guard_contact_follow_up();

delete from public.event_activity where kind in ('contact_scanned', 'follow_up_recorded', 'follow_up_status_changed',
  'lead_converted', 'customer_converted', 'follow_up_scheduled');
alter table public.event_activity drop constraint event_activity_kind_check;
alter table public.event_activity add constraint event_activity_kind_check check (kind in (
  'event_shared', 'event_updated', 'invitation_created', 'invitation_revoked',
  'member_joined', 'member_removed', 'member_left',
  'contact_shared', 'contact_updated', 'contact_removed'));
alter table public.event_activity drop column if exists details;

alter table public.event_shared_contacts drop column if exists origin;
alter table public.event_members drop column if exists invited_by;

drop policy if exists "event_invitations: owner or creator can read" on public.event_invitations;
create policy "event_invitations: owner can read" on public.event_invitations
  for select to authenticated using ((select public.is_event_owner(event_id)));

drop table if exists public.follow_up_statuses;
-- Then re-apply the function bodies from the two earlier migrations (they use
-- create or replace), which also restores the original activity functions.
drop function if exists public.log_event_activity_ex(uuid, text, text, text, uuid, jsonb);
drop function if exists public.invitation_creator_active(uuid, text);
