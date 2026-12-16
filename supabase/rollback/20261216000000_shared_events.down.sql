-- Rollback for 20261216000000_shared_events.sql (collaborative events).
-- Removes only the objects that migration created. Existing tables, rows and
-- policies (contacts, networking_events, storage owner policies, …) are untouched.
-- WARNING: deletes every membership, invitation, shared card, private note on a
-- shared card and activity entry. Back up those tables first if they matter.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime drop table public.event_shared_contacts, public.event_members, public.event_activity;
    exception when undefined_object then null;
    end;
  end if;
end $$;

drop policy if exists "card-images: event members can read shared cards" on storage.objects;
drop trigger if exists networking_events_shared_activity on public.networking_events;

drop function if exists public.create_event_invitation(uuid, integer, text, integer);
drop function if exists public.get_event_invitation(text);
drop function if exists public.accept_event_invitation(text, text);
drop function if exists public.revoke_event_invitation(uuid);
drop function if exists public.remove_event_member(uuid, text);
drop function if exists public.leave_event(uuid);
drop function if exists public.remove_shared_contact(uuid);
drop function if exists public.my_shared_events();
drop function if exists public.set_event_display_name(uuid, text);

drop table if exists public.event_activity;
drop table if exists public.event_contact_notes;
drop table if exists public.event_shared_contacts;
drop table if exists public.event_invitations;
drop table if exists public.event_members;

drop function if exists public.shared_event_updated();
drop function if exists public.shared_contact_activity();
drop function if exists public.guard_shared_contact();
drop function if exists public.enforce_shared_contact_owner();
drop function if exists public.can_read_shared_card_image(text);
drop function if exists public.log_event_activity(uuid, text, text, text, uuid);
drop function if exists public.member_display_name(uuid, text);
drop function if exists public.clean_display_name(text);
drop function if exists public.is_event_owner(uuid);
drop function if exists public.is_event_member(uuid);
