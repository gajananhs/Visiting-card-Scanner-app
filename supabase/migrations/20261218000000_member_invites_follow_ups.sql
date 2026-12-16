-- Member invitations, follow-up tracking and event statistics.
--
-- Additive only: new tables, new columns with defaults, replaced functions and
-- policies. No existing row is changed or removed.
--
-- 1. Every active member of an event may invite people (create invitation
--    links/QR codes). Ownership and moderation stay with the owner: only the
--    owner removes members, edits the event or revokes other people's
--    invitations. A member may revoke the invitations they created. When a
--    member is removed or leaves, the invitations they created stop working.
-- 2. Follow-ups: what happened when someone contacted a card holder.
--      contact_follow_ups        private follow-ups on the user's own contacts
--                                (owner-only, like contact_notes)
--      event_contact_follow_ups  follow-ups on a card shared with an event;
--                                every active member can read and add them
--    Both are append-only histories: a record can never be edited afterwards.
--    For shared records the server fills in who did it (from the verified
--    token) and the status before it, so neither can be forged by a client.
-- 3. Statuses live in follow_up_statuses, so new ones can be added later with
--    an INSERT (the app shows unknown statuses with a neutral badge).
-- 4. event_follow_up_overview() / my_event_overview(): statistics computed
--    from the records, only for members.

-- ---------------------------------------------------------------- statuses --

create table public.follow_up_statuses (
  key text primary key check (key ~ '^[a-z][a-z_]{0,39}$'),
  label text not null check (char_length(label) between 1 and 60),
  position integer not null,
  -- pending: nothing done yet · active: still being worked · won: became a
  -- lead/customer · closed: no further follow-up expected
  category text not null check (category in ('pending', 'active', 'won', 'closed')),
  -- Counted as a conversion in member statistics.
  is_conversion boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.follow_up_statuses (key, label, position, category, is_conversion) values
  ('pending',            'Pending',               10, 'pending', false),
  ('discussing',         'Still discussing',      20, 'active',  false),
  ('lead',               'Converted to lead',     30, 'won',     true),
  ('customer',           'Converted to customer', 40, 'won',     true),
  ('not_interested',     'Not interested',        50, 'closed',  false),
  ('wrong_contact',      'Wrong contact',         60, 'closed',  false),
  ('follow_up_required', 'Follow-up required',    70, 'active',  false);

alter table public.follow_up_statuses enable row level security;
create policy "follow_up_statuses: signed-in users can read" on public.follow_up_statuses
  for select to authenticated using (true);
revoke all on table public.follow_up_statuses from public, anon, authenticated;
grant select on table public.follow_up_statuses to authenticated;
grant all on table public.follow_up_statuses to service_role;

-- ---------------------------------------------------------- member invites --

alter table public.event_members
  add column invited_by text check (invited_by is null or invited_by ~ '^user_[A-Za-z0-9]+$');

-- Who created an invitation may still invite: the owner, or an active member.
create or replace function public.invitation_creator_active(p_event_id uuid, p_created_by text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.networking_events e
                 where e.id = p_event_id and e.deleted_at is null and e.user_id = p_created_by)
      or exists (select 1 from public.event_members m
                 where m.event_id = p_event_id and m.user_id = p_created_by and m.status = 'active')
$$;
revoke all on function public.invitation_creator_active(uuid, text) from public, anon, authenticated;

-- Invitations: the owner sees all of them; a member sees the ones they made.
drop policy "event_invitations: owner can read" on public.event_invitations;
create policy "event_invitations: owner or creator can read" on public.event_invitations
  for select to authenticated using (
    (select public.is_event_owner(event_id))
    or (created_by = (select public.requesting_user_id()) and (select public.is_event_member(event_id)))
  );

-- ---------------------------------------------------------------- activity --

alter table public.event_activity drop constraint event_activity_kind_check;
alter table public.event_activity add constraint event_activity_kind_check check (kind in (
  'event_shared', 'event_updated', 'invitation_created', 'invitation_revoked',
  'member_joined', 'member_removed', 'member_left',
  'contact_shared', 'contact_scanned', 'contact_updated', 'contact_removed',
  'follow_up_recorded', 'follow_up_status_changed', 'lead_converted', 'customer_converted', 'follow_up_scheduled'));
-- Structured extras for the feed (statuses, dates, who invited whom).
alter table public.event_activity
  add column details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 2048);

create or replace function public.log_event_activity_ex(
  p_event_id uuid, p_user_id text, p_kind text, p_subject text, p_shared_contact_id uuid, p_details jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.event_activity (event_id, user_id, actor_name, kind, subject_name, shared_contact_id, details)
  values (p_event_id, p_user_id, public.member_display_name(p_event_id, p_user_id), p_kind,
          left(coalesce(p_subject, ''), 200), p_shared_contact_id, coalesce(p_details, '{}'::jsonb))
$$;
revoke all on function public.log_event_activity_ex(uuid, text, text, text, uuid, jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------ invitations --

-- Any active member (or the owner) creates an invitation. The owner becomes
-- the event's owner member on the first one, as before.
create or replace function public.create_event_invitation(
  p_event_id uuid, p_expires_in_hours integer default 168, p_display_name text default '', p_max_uses integer default null)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.requesting_user_id();
  ev public.networking_events%rowtype;
  raw text;
  hours integer := least(greatest(coalesce(p_expires_in_hours, 168), 1), 720);
  inv public.event_invitations%rowtype;
  first_share boolean;
  is_owner boolean;
begin
  if uid is null then
    raise exception 'Sign in to invite members.' using errcode = '42501';
  end if;
  select * into ev from public.networking_events e where e.id = p_event_id and e.deleted_at is null;
  if not found then
    raise exception 'This event is not on the server yet. Connect to the internet, wait for it to sync and try again.' using errcode = 'P0002';
  end if;
  is_owner := ev.user_id = uid;
  if not is_owner and not public.is_event_member(p_event_id) then
    raise exception 'Only members of this event can invite people.' using errcode = '42501';
  end if;
  if p_max_uses is not null and (p_max_uses < 1 or p_max_uses > 1000) then
    raise exception 'An invitation can be used 1 to 1000 times.' using errcode = '22023';
  end if;
  if (select count(*) from public.event_invitations i
      where i.event_id = p_event_id and i.created_by = uid and i.revoked_at is null and i.expires_at > now()) >= 10 then
    raise exception 'You already have 10 active invitations for this event. Revoke one first.' using errcode = '54000';
  end if;
  if (select count(*) from public.event_invitations i
      where i.event_id = p_event_id and i.revoked_at is null and i.expires_at > now()) >= 100 then
    raise exception 'This event already has 100 active invitations. Ask the organizer to revoke some first.' using errcode = '54000';
  end if;

  if is_owner then
    first_share := not exists (select 1 from public.event_members m where m.event_id = p_event_id);
    insert into public.event_members as m (event_id, user_id, role, status, display_name)
    values (p_event_id, uid, 'owner', 'active', public.clean_display_name(p_display_name))
    on conflict (event_id, user_id) do update
      set display_name = coalesce(nullif(public.clean_display_name(p_display_name), ''), m.display_name),
          updated_at = now();
    if first_share then
      perform public.log_event_activity(p_event_id, uid, 'event_shared', ev.name);
    end if;
  end if;

  -- 2 × 122 random bits from the server's CSPRNG.
  raw := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.event_invitations (event_id, created_by, token_hash, expires_at, max_uses)
  values (p_event_id, uid, encode(sha256(convert_to(raw, 'UTF8')), 'hex'), now() + make_interval(hours => hours), p_max_uses)
  returning * into inv;
  perform public.log_event_activity_ex(p_event_id, uid, 'invitation_created', '', null,
    jsonb_build_object('singleUse', p_max_uses = 1, 'expiresAt', inv.expires_at));

  invitation_id := inv.id;
  token := raw;
  expires_at := inv.expires_at;
  return next;
end;
$$;

create or replace function public.get_event_invitation(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid text := public.requesting_user_id();
  inv public.event_invitations%rowtype;
  ev public.networking_events%rowtype;
  mem public.event_members%rowtype;
  state text;
begin
  if uid is null then
    raise exception 'Sign in to open this invitation.' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into inv from public.event_invitations i where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into ev from public.networking_events e where e.id = inv.event_id and e.deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into mem from public.event_members m where m.event_id = inv.event_id and m.user_id = uid;

  state := case
    when ev.user_id = uid then 'owner'
    when mem.status = 'active' then 'member'
    when inv.revoked_at is not null then 'revoked'
    -- The member who created it was removed or left.
    when not public.invitation_creator_active(inv.event_id, inv.created_by) then 'revoked'
    when inv.expires_at <= now() then 'expired'
    when inv.max_uses is not null and inv.use_count >= inv.max_uses then 'used_up'
    when mem.status = 'removed' and mem.removed_at >= inv.created_at then 'removed'
    else 'valid'
  end;
  if state not in ('valid', 'member', 'owner') then
    return jsonb_build_object('status', state);
  end if;

  return jsonb_build_object(
    'status', state,
    'expiresAt', inv.expires_at,
    'event', jsonb_build_object(
      'id', ev.id, 'name', ev.name, 'location', ev.location, 'city', ev.city, 'address', ev.address,
      'startsOn', ev.starts_on, 'endsOn', ev.ends_on, 'startTime', ev.start_time, 'endTime', ev.end_time,
      'organizer', ev.organizer, 'description', left(ev.description, 1000)),
    'ownerName', public.member_display_name(ev.id, ev.user_id),
    'inviterName', public.member_display_name(ev.id, inv.created_by),
    'memberCount', (select count(*) from public.event_members m where m.event_id = ev.id and m.status = 'active')
  );
end;
$$;

-- Joins the event the invitation is for. Idempotent for current members.
create or replace function public.accept_event_invitation(p_token text, p_display_name text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.requesting_user_id();
  inv public.event_invitations%rowtype;
  ev public.networking_events%rowtype;
  mem public.event_members%rowtype;
  name text := public.clean_display_name(p_display_name);
  inviter text;
begin
  if uid is null then
    raise exception 'Sign in to join an event.' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'This invitation is not valid.' using errcode = '22023';
  end if;
  select * into inv from public.event_invitations i
  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  for update;
  if not found then
    raise exception 'This invitation is not valid.' using errcode = '22023';
  end if;
  select * into ev from public.networking_events e where e.id = inv.event_id and e.deleted_at is null;
  if not found then
    raise exception 'This event no longer exists.' using errcode = 'P0002';
  end if;
  if ev.user_id = uid then
    return ev.id;
  end if;
  select * into mem from public.event_members m where m.event_id = ev.id and m.user_id = uid for update;
  if mem.id is not null and mem.status = 'active' then
    return ev.id;
  end if;
  if inv.revoked_at is not null then
    raise exception 'This invitation has been revoked.' using errcode = '42501';
  end if;
  if not public.invitation_creator_active(ev.id, inv.created_by) then
    raise exception 'This invitation is no longer valid. Ask a current member for a new one.' using errcode = '42501';
  end if;
  if inv.expires_at <= now() then
    raise exception 'This invitation has expired.' using errcode = '42501';
  end if;
  if inv.max_uses is not null and inv.use_count >= inv.max_uses then
    raise exception 'This invitation has already been used.' using errcode = '42501';
  end if;
  if mem.id is not null and mem.status = 'removed' and mem.removed_at >= inv.created_at then
    raise exception 'You were removed from this event. Ask the organizer for a new invitation.' using errcode = '42501';
  end if;

  if mem.id is not null then
    update public.event_members
       set status = 'active', removed_at = null, joined_at = now(), invitation_id = inv.id, invited_by = inv.created_by,
           updated_at = now(), display_name = coalesce(nullif(name, ''), display_name)
     where id = mem.id;
  else
    insert into public.event_members (event_id, user_id, role, status, display_name, invitation_id, invited_by)
    values (ev.id, uid, 'member', 'active', name, inv.id, inv.created_by);
  end if;
  update public.event_invitations set use_count = use_count + 1 where id = inv.id;
  inviter := public.member_display_name(ev.id, inv.created_by);
  perform public.log_event_activity_ex(ev.id, uid, 'member_joined', inviter, null,
    jsonb_build_object('invitedById', inv.created_by, 'invitedBy', inviter));
  return ev.id;
end;
$$;

-- The owner revokes any invitation; a member revokes the ones they made.
create or replace function public.revoke_event_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.requesting_user_id();
  inv public.event_invitations%rowtype;
begin
  select * into inv from public.event_invitations i where i.id = p_invitation_id for update;
  if not found or uid is null
     or not (public.is_event_owner(inv.event_id)
             or (inv.created_by = uid and public.is_event_member(inv.event_id))) then
    raise exception 'Only the event owner or the person who created this invitation can revoke it.' using errcode = '42501';
  end if;
  if inv.revoked_at is null then
    update public.event_invitations set revoked_at = now() where id = inv.id;
    perform public.log_event_activity(inv.event_id, uid, 'invitation_revoked');
  end if;
end;
$$;

-- Owner only. The removed member's own invitations stop working with them.
create or replace function public.remove_event_member(p_event_id uuid, p_user_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.requesting_user_id();
  mem public.event_members%rowtype;
begin
  if uid is null or not public.is_event_owner(p_event_id) then
    raise exception 'Only the event owner can remove members.' using errcode = '42501';
  end if;
  select * into mem from public.event_members m where m.event_id = p_event_id and m.user_id = p_user_id for update;
  if not found then
    raise exception 'That person is not a member of this event.' using errcode = 'P0002';
  end if;
  if mem.role = 'owner' then
    raise exception 'The owner cannot be removed.' using errcode = '42501';
  end if;
  if mem.status = 'active' then
    update public.event_members set status = 'removed', removed_at = now(), updated_at = now() where id = mem.id;
    update public.event_invitations set revoked_at = now()
     where event_id = p_event_id and created_by = mem.user_id and revoked_at is null;
    perform public.log_event_activity(p_event_id, uid, 'member_removed', mem.display_name);
  end if;
end;
$$;

create or replace function public.leave_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.requesting_user_id();
  mem public.event_members%rowtype;
begin
  select * into mem from public.event_members m where m.event_id = p_event_id and m.user_id = uid for update;
  if uid is null or not found or mem.status <> 'active' then
    raise exception 'You are not a member of this event.' using errcode = '42501';
  end if;
  if mem.role = 'owner' then
    raise exception 'The owner cannot leave their own event.' using errcode = '42501';
  end if;
  perform public.log_event_activity(p_event_id, uid, 'member_left');
  update public.event_members set status = 'left', updated_at = now() where id = mem.id;
  update public.event_invitations set revoked_at = now()
   where event_id = p_event_id and created_by = uid and revoked_at is null;
end;
$$;

-- Public web invitation page: the inviter is whoever created the link.
create or replace function public.get_public_event_invitation(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  inv public.event_invitations%rowtype;
  ev public.networking_events%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into inv from public.event_invitations i
  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into ev from public.networking_events e where e.id = inv.event_id and e.deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  if inv.revoked_at is not null or not public.invitation_creator_active(inv.event_id, inv.created_by) then
    return jsonb_build_object('status', 'revoked');
  end if;
  if inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  if inv.max_uses is not null and inv.use_count >= inv.max_uses then
    return jsonb_build_object('status', 'used_up');
  end if;

  return jsonb_build_object(
    'status', 'valid',
    'expiresAt', inv.expires_at,
    'singleUse', inv.max_uses = 1,
    'event', jsonb_build_object(
      'name', ev.name,
      'location', ev.location,
      'city', ev.city,
      'startsOn', ev.starts_on,
      'endsOn', ev.ends_on,
      'startTime', ev.start_time,
      'endTime', ev.end_time,
      'organizer', ev.organizer),
    'inviterName', public.member_display_name(ev.id, inv.created_by)
  );
end;
$$;

-- ----------------------------------------------- shared cards: scan origin --

-- 'scan' when the card was scanned straight into the event, 'share' when an
-- existing contact was shared. Only changes which activity is logged.
alter table public.event_shared_contacts
  add column origin text not null default 'share' check (origin in ('share', 'scan'));

create or replace function public.guard_shared_contact()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    if new.event_id is distinct from old.event_id
       or new.source_contact_id is distinct from old.source_contact_id
       or new.scanned_at is distinct from old.scanned_at
       or new.created_at is distinct from old.created_at
       or new.origin is distinct from old.origin then
      raise exception 'event_id, source_contact_id, scanned_at, created_at and origin cannot be changed';
    end if;
    -- A card removed from the event stays removed.
    if old.deleted_at is not null and new.deleted_at is null then
      raise exception 'a removed shared contact cannot be restored';
    end if;
  end if;
  -- The image must live in the scanner's own folder.
  if new.card_image_path is not null and split_part(new.card_image_path, '/', 1) is distinct from new.user_id then
    raise exception 'card_image_path must be in the owner''s folder';
  end if;
  return new;
end;
$$;

create or replace function public.shared_contact_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject text := coalesce(nullif(new.full_name, ''), nullif(new.company, ''), 'A contact');
begin
  if tg_op = 'INSERT' then
    if new.deleted_at is null then
      perform public.log_event_activity_ex(new.event_id, new.user_id,
        case new.origin when 'scan' then 'contact_scanned' else 'contact_shared' end, subject, new.id,
        jsonb_build_object('company', new.company));
    end if;
  elsif old.deleted_at is null and new.deleted_at is not null then
    perform public.log_event_activity(new.event_id, coalesce(public.requesting_user_id(), new.user_id), 'contact_removed', subject, new.id);
  elsif new.deleted_at is null
        and (to_jsonb(new) - 'updated_at' - 'server_updated_at' - 'card_image_path')
            is distinct from (to_jsonb(old) - 'updated_at' - 'server_updated_at' - 'card_image_path') then
    perform public.log_event_activity(new.event_id, new.user_id, 'contact_updated', subject, new.id);
  end if;
  return null;
end;
$$;

-- ------------------------------------------------ private follow-ups table --

create table public.contact_follow_ups (
  id uuid primary key,
  user_id text not null default public.requesting_user_id() check (user_id ~ '^user_[A-Za-z0-9]+$'),
  contact_id uuid not null,
  status text not null references public.follow_up_statuses (key),
  previous_status text references public.follow_up_statuses (key),
  notes text not null default '' check (char_length(notes) <= 4000),
  followed_up_at timestamptz not null,
  next_follow_up_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);
create index contact_follow_ups_pull_idx on public.contact_follow_ups (user_id, server_updated_at);
create index contact_follow_ups_contact_idx on public.contact_follow_ups (contact_id, followed_up_at desc);

-- A follow-up record is history: what was recorded never changes. It can move
-- to another contact (merging duplicates) and be deleted with its contact.
create or replace function public.guard_contact_follow_up()
returns trigger
language plpgsql
as $$
begin
  if new.followed_up_at > now() + interval '1 day' or new.followed_up_at < timestamptz '2000-01-01' then
    raise exception 'followed_up_at is out of range';
  end if;
  if new.next_follow_up_at is not null
     and (new.next_follow_up_at > now() + interval '5 years' or new.next_follow_up_at < timestamptz '2000-01-01') then
    raise exception 'next_follow_up_at is out of range';
  end if;
  if tg_op = 'UPDATE' then
    if (new.status, new.previous_status, new.notes, new.followed_up_at, new.next_follow_up_at, new.created_at)
       is distinct from
       (old.status, old.previous_status, old.notes, old.followed_up_at, old.next_follow_up_at, old.created_at) then
      raise exception 'a follow-up record cannot be changed after it was recorded';
    end if;
    if old.deleted_at is not null and new.deleted_at is null then
      raise exception 'a deleted follow-up record cannot be restored';
    end if;
  end if;
  return new;
end;
$$;

create trigger contact_follow_ups_server_ts before insert or update on public.contact_follow_ups
  for each row execute function public.set_server_updated_at();
create trigger contact_follow_ups_owner before insert or update on public.contact_follow_ups
  for each row execute function public.enforce_owner();
create trigger contact_follow_ups_guard before insert or update on public.contact_follow_ups
  for each row execute function public.guard_contact_follow_up();

alter table public.contact_follow_ups enable row level security;
create policy "contact_follow_ups: owner can read" on public.contact_follow_ups
  for select to authenticated using (user_id = (select public.requesting_user_id()));
create policy "contact_follow_ups: owner can insert" on public.contact_follow_ups
  for insert to authenticated with check (user_id = (select public.requesting_user_id()));
create policy "contact_follow_ups: owner can update" on public.contact_follow_ups
  for update to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));

revoke all on table public.contact_follow_ups from public, anon, authenticated;
grant select, insert, update on table public.contact_follow_ups to authenticated;
grant all on table public.contact_follow_ups to service_role;

-- ------------------------------------------------- shared follow-ups table --

create table public.event_contact_follow_ups (
  id uuid primary key,
  -- The member who followed up: always the verified caller (trigger below).
  user_id text not null default public.requesting_user_id() check (user_id ~ '^user_[A-Za-z0-9]+$'),
  event_id uuid not null references public.networking_events (id) on delete cascade,
  shared_contact_id uuid not null references public.event_shared_contacts (id) on delete cascade,
  -- Filled in by the server: the member's display name and the status before this record.
  actor_name text not null default '' check (char_length(actor_name) <= 120),
  status text not null references public.follow_up_statuses (key),
  previous_status text references public.follow_up_statuses (key),
  notes text not null default '' check (char_length(notes) <= 4000),
  followed_up_at timestamptz not null,
  next_follow_up_at timestamptz,
  -- Server time the record arrived (orders records with the same followed_up_at).
  recorded_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);
create index event_contact_follow_ups_contact_idx
  on public.event_contact_follow_ups (shared_contact_id, followed_up_at desc, recorded_at desc);
create index event_contact_follow_ups_event_idx on public.event_contact_follow_ups (event_id, user_id);
create index event_contact_follow_ups_pull_idx on public.event_contact_follow_ups (user_id, server_updated_at);

create or replace function public.guard_event_follow_up()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sc public.event_shared_contacts%rowtype;
  prev text;
begin
  if tg_op = 'UPDATE' then
    -- Append-only. Re-sending the same record (an upload retried after a lost
    -- reply) is accepted and changes nothing.
    if (new.user_id, new.event_id, new.shared_contact_id, new.status, new.notes, new.followed_up_at,
        new.next_follow_up_at, new.created_at, new.deleted_at)
       is distinct from
       (old.user_id, old.event_id, old.shared_contact_id, old.status, old.notes, old.followed_up_at,
        old.next_follow_up_at, old.created_at, old.deleted_at) then
      raise exception 'a follow-up record cannot be changed after it was recorded' using errcode = '42501';
    end if;
    new.actor_name := old.actor_name;
    new.previous_status := old.previous_status;
    new.recorded_at := old.recorded_at;
    new.updated_at := old.updated_at;
    return new;
  end if;

  -- INSERT: the author is the verified caller, never a client-supplied id.
  -- (This function runs as its owner, so current_user cannot tell who called;
  -- any request carrying a signed-in subject must be that subject.)
  if public.requesting_user_id() is not null and new.user_id is distinct from public.requesting_user_id() then
    raise exception 'user_id must match the authenticated user' using errcode = '42501';
  end if;
  -- Serialize records for the same card so "previous status" is consistent.
  select * into sc from public.event_shared_contacts s where s.id = new.shared_contact_id for no key update;
  if not found or sc.event_id is distinct from new.event_id or sc.deleted_at is not null then
    raise exception 'This contact is no longer shared with the event.' using errcode = '42501';
  end if;
  if new.followed_up_at > now() + interval '1 day' or new.followed_up_at < timestamptz '2000-01-01' then
    raise exception 'followed_up_at is out of range' using errcode = '22023';
  end if;
  if new.next_follow_up_at is not null
     and (new.next_follow_up_at > now() + interval '5 years' or new.next_follow_up_at < timestamptz '2000-01-01') then
    raise exception 'next_follow_up_at is out of range' using errcode = '22023';
  end if;

  select f.status into prev from public.event_contact_follow_ups f
   where f.shared_contact_id = new.shared_contact_id and f.deleted_at is null and f.followed_up_at <= new.followed_up_at
   order by f.followed_up_at desc, f.recorded_at desc, f.id desc
   limit 1;
  new.previous_status := coalesce(prev, 'pending');
  new.actor_name := public.member_display_name(new.event_id, new.user_id);
  new.recorded_at := clock_timestamp();
  new.deleted_at := null;
  return new;
end;
$$;

create trigger event_contact_follow_ups_guard before insert or update on public.event_contact_follow_ups
  for each row execute function public.guard_event_follow_up();
create trigger event_contact_follow_ups_server_ts before insert or update on public.event_contact_follow_ups
  for each row execute function public.set_server_updated_at();

-- Every new record shows up in the event's activity feed.
create or replace function public.event_follow_up_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sc public.event_shared_contacts%rowtype;
  st public.follow_up_statuses%rowtype;
  subject text;
  kind text;
  details jsonb;
begin
  select * into sc from public.event_shared_contacts s where s.id = new.shared_contact_id;
  select * into st from public.follow_up_statuses s where s.key = new.status;
  subject := coalesce(nullif(sc.full_name, ''), nullif(sc.company, ''), 'a contact');
  kind := case
    when new.status = new.previous_status then 'follow_up_recorded'
    when new.status = 'lead' then 'lead_converted'
    when new.status = 'customer' then 'customer_converted'
    else 'follow_up_status_changed'
  end;
  details := jsonb_build_object('status', new.status, 'previousStatus', new.previous_status,
                                'statusLabel', st.label, 'company', sc.company, 'followUpId', new.id);
  perform public.log_event_activity_ex(new.event_id, new.user_id, kind, subject, new.shared_contact_id, details);
  if new.next_follow_up_at is not null then
    perform public.log_event_activity_ex(new.event_id, new.user_id, 'follow_up_scheduled', subject, new.shared_contact_id,
      jsonb_build_object('nextFollowUpAt', new.next_follow_up_at, 'company', sc.company, 'followUpId', new.id));
  end if;
  return null;
end;
$$;

create trigger event_contact_follow_ups_activity after insert on public.event_contact_follow_ups
  for each row execute function public.event_follow_up_activity();

alter table public.event_contact_follow_ups enable row level security;
create policy "event_contact_follow_ups: members can read" on public.event_contact_follow_ups
  for select to authenticated using ((select public.is_event_member(event_id)));
create policy "event_contact_follow_ups: members can record" on public.event_contact_follow_ups
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()) and (select public.is_event_member(event_id)));
-- Needed for idempotent upserts only; the guard refuses any actual change.
create policy "event_contact_follow_ups: author can resend" on public.event_contact_follow_ups
  for update to authenticated
  using (user_id = (select public.requesting_user_id()) and (select public.is_event_member(event_id)))
  with check (user_id = (select public.requesting_user_id()) and (select public.is_event_member(event_id)));

revoke all on table public.event_contact_follow_ups from public, anon, authenticated;
grant select, insert, update on table public.event_contact_follow_ups to authenticated;
grant all on table public.event_contact_follow_ups to service_role;

revoke all on function public.guard_event_follow_up(), public.event_follow_up_activity() from public, anon, authenticated;

-- -------------------------------------------------------------- statistics --

-- Follow-up statistics for one event, from the records. Members only.
--   totals.cards        live shared cards
--   totals.followedUp   cards whose current status is past "pending"
--   totals.byStatus     cards per current status (no record = pending)
--   totals.overdue      next follow-up date passed, nothing recorded since,
--                       and the status is not a closed one
--   members[]           per member: cards shared, follow-ups recorded (other
--                       than "pending"), conversions (moved to a converting status)
--   contacts[]          current status per live card, for lists
create or replace function public.event_follow_up_overview(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if public.requesting_user_id() is null or not public.is_event_member(p_event_id) then
    raise exception 'You don''t have access to this event.' using errcode = '42501';
  end if;

  with live as (
    select s.id, s.user_id from public.event_shared_contacts s
     where s.event_id = p_event_id and s.deleted_at is null
  ),
  recs as (
    select f.* from public.event_contact_follow_ups f
      join live l on l.id = f.shared_contact_id
     where f.event_id = p_event_id and f.deleted_at is null
  ),
  latest as (
    select distinct on (r.shared_contact_id) r.shared_contact_id, r.status, r.followed_up_at, r.next_follow_up_at,
           r.actor_name, r.user_id
      from recs r
     order by r.shared_contact_id, r.followed_up_at desc, r.recorded_at desc, r.id desc
  ),
  cur as (
    select l.id, l.user_id, coalesce(lt.status, 'pending') as status, lt.followed_up_at, lt.next_follow_up_at,
           lt.actor_name, (select count(*) from recs r where r.shared_contact_id = l.id) as records,
           coalesce(st.category, 'active') as category
      from live l
      left join latest lt on lt.shared_contact_id = l.id
      left join public.follow_up_statuses st on st.key = coalesce(lt.status, 'pending')
  ),
  people as (
    select m.user_id, m.display_name, m.role, m.status from public.event_members m where m.event_id = p_event_id
  ),
  per_member as (
    select p.user_id, p.display_name, p.role, p.status,
           (select count(*) from live l where l.user_id = p.user_id) as cards,
           (select count(*) from recs r join public.follow_up_statuses st on st.key = r.status
             where r.user_id = p.user_id and st.category <> 'pending') as follow_ups,
           (select count(*) from recs r join public.follow_up_statuses st on st.key = r.status
             where r.user_id = p.user_id and st.is_conversion and r.status is distinct from r.previous_status) as conversions
      from people p
  )
  select jsonb_build_object(
    'totals', jsonb_build_object(
      'cards', (select count(*) from cur),
      'followedUp', (select count(*) from cur where category <> 'pending'),
      'followUps', (select count(*) from recs),
      'overdue', (select count(*) from cur where next_follow_up_at < now() and category <> 'closed'),
      'byStatus', coalesce((select jsonb_object_agg(s.key, (select count(*) from cur c where c.status = s.key))
                              from public.follow_up_statuses s), '{}'::jsonb)),
    'statuses', coalesce((select jsonb_agg(jsonb_build_object('key', s.key, 'label', s.label, 'category', s.category,
                                                              'isConversion', s.is_conversion) order by s.position)
                            from public.follow_up_statuses s), '[]'::jsonb),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
                           'userId', pm.user_id, 'name', pm.display_name, 'role', pm.role, 'status', pm.status,
                           'cardsScanned', pm.cards, 'followUps', pm.follow_ups, 'conversions', pm.conversions)
                           order by (pm.status = 'active') desc, pm.cards + pm.follow_ups desc, pm.display_name)
                           from per_member pm
                          where pm.status = 'active' or pm.cards + pm.follow_ups > 0), '[]'::jsonb),
    'contacts', coalesce((select jsonb_agg(jsonb_build_object(
                            'id', c.id, 'status', c.status, 'lastFollowUpAt', c.followed_up_at,
                            'nextFollowUpAt', c.next_follow_up_at, 'lastActorName', c.actor_name, 'records', c.records))
                            from cur c), '[]'::jsonb),
    'generatedAt', now()
  ) into result;
  return result;
end;
$$;

-- Events the caller is an active member of, with what the home screen shows.
create or replace function public.my_event_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(item order by sort_key desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
             'eventId', e.id, 'name', e.name, 'location', e.location, 'city', e.city,
             'startsOn', e.starts_on, 'endsOn', e.ends_on, 'startTime', e.start_time, 'endTime', e.end_time,
             'role', me.role, 'ownerName', public.member_display_name(e.id, e.user_id),
             'memberCount', (select count(*) from public.event_members m where m.event_id = e.id and m.status = 'active'),
             'contactCount', (select count(*) from public.event_shared_contacts s where s.event_id = e.id and s.deleted_at is null),
             'followedUpCount', (
               select count(distinct f.shared_contact_id) from public.event_contact_follow_ups f
                 join public.event_shared_contacts s on s.id = f.shared_contact_id and s.deleted_at is null
                 join public.follow_up_statuses st on st.key = f.status
                where f.event_id = e.id and f.deleted_at is null and st.category <> 'pending'),
             'lastActivity', (
               select jsonb_build_object('kind', a.kind, 'actorName', a.actor_name, 'subjectName', a.subject_name,
                                         'details', a.details, 'createdAt', a.created_at, 'userId', a.user_id)
                 from public.event_activity a where a.event_id = e.id order by a.created_at desc, a.id desc limit 1),
             'joinedAt', me.joined_at) as item,
           greatest(coalesce((select max(a.created_at) from public.event_activity a where a.event_id = e.id), me.joined_at),
                    me.joined_at) as sort_key
      from public.event_members me
      join public.networking_events e on e.id = me.event_id and e.deleted_at is null
     where me.user_id = public.requesting_user_id() and me.status = 'active'
  ) x
$$;

revoke all on function public.event_follow_up_overview(uuid), public.my_event_overview() from public, anon;
grant execute on function public.event_follow_up_overview(uuid), public.my_event_overview() to authenticated;

-- ---------------------------------------------------------------- realtime --
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.event_contact_follow_ups;
  end if;
end $$;
