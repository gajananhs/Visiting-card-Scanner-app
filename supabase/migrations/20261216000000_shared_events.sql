-- Collaborative events: members, QR invitations, shared business cards,
-- private notes on shared cards, and an activity feed.
--
-- Additive only. Existing tables, rows and policies are untouched:
--   * networking_events stays owner-only. Members read an event's details
--     through my_shared_events() / get_event_invitation(), never through the
--     table, so older app versions and the sync engine never see other
--     people's events.
--   * contacts stay owner-only. Sharing a card with an event creates a separate
--     row in event_shared_contacts (a copy of the shareable fields); nothing in a
--     user's own address book becomes visible to anyone.
--
-- Identity: every user id is the Clerk user id from the verified token
-- (public.requesting_user_id()); nothing the client sends is trusted as an id.
-- Membership changes happen only through SECURITY DEFINER functions that check
-- the caller; clients have no INSERT/UPDATE privilege on event_members,
-- event_invitations or event_activity.

-- ------------------------------------------------------------------ tables --

create table public.event_members (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.networking_events (id) on delete cascade,
  user_id text not null check (user_id ~ '^user_[A-Za-z0-9]+$'),
  role text not null check (role in ('owner', 'member')),
  status text not null default 'active' check (status in ('active', 'removed', 'left')),
  display_name text not null default '' check (char_length(display_name) <= 120),
  invitation_id uuid,
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (event_id, user_id)
);
create index event_members_user_idx on public.event_members (user_id, status);
-- One owner row per event.
create unique index event_members_one_owner_uidx on public.event_members (event_id) where role = 'owner';

create table public.event_invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.networking_events (id) on delete cascade,
  created_by text not null check (created_by ~ '^user_[A-Za-z0-9]+$'),
  -- SHA-256 of the token. The token itself is returned once, to the owner, and never stored.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  max_uses integer check (max_uses is null or max_uses between 1 and 1000),
  use_count integer not null default 0 check (use_count >= 0),
  created_at timestamptz not null default now()
);
create index event_invitations_event_idx on public.event_invitations (event_id, created_at desc);

-- A business card shared with an event: a copy of the shareable fields, owned by
-- the member who scanned it (user_id). Synced from the scanner's device like any
-- other row, so a card scanned offline is uploaded when the phone is back online.
create table public.event_shared_contacts (
  id uuid primary key,
  user_id text not null default public.requesting_user_id() check (user_id ~ '^user_[A-Za-z0-9]+$'),
  event_id uuid not null references public.networking_events (id) on delete cascade,
  -- The scanner's own contact this was shared from (never readable by others).
  source_contact_id uuid,
  full_name text not null default '' check (char_length(full_name) <= 200),
  company text not null default '' check (char_length(company) <= 200),
  job_title text not null default '' check (char_length(job_title) <= 200),
  department text not null default '' check (char_length(department) <= 200),
  phones jsonb not null default '[]'::jsonb check (jsonb_typeof(phones) = 'array' and pg_column_size(phones) <= 8192),
  emails jsonb not null default '[]'::jsonb check (jsonb_typeof(emails) = 'array' and pg_column_size(emails) <= 8192),
  websites jsonb not null default '[]'::jsonb check (jsonb_typeof(websites) = 'array' and pg_column_size(websites) <= 8192),
  street text not null default '' check (char_length(street) <= 500),
  city text not null default '' check (char_length(city) <= 120),
  state text not null default '' check (char_length(state) <= 120),
  postal_code text not null default '' check (char_length(postal_code) <= 32),
  country text not null default '' check (char_length(country) <= 120),
  lead_status text not null default 'new'
    check (lead_status in ('new', 'contacted', 'interested', 'qualified', 'proposal_sent', 'converted', 'not_interested', 'lost')),
  -- Private "card-images" object under the scanner's folder: <user_id>/<id>/<id>.jpg
  card_image_path text check (card_image_path is null or char_length(card_image_path) <= 512),
  scanned_at timestamptz not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);
create index event_shared_contacts_event_idx on public.event_shared_contacts (event_id, scanned_at desc) where deleted_at is null;
create index event_shared_contacts_pull_idx on public.event_shared_contacts (user_id, server_updated_at);
create index event_shared_contacts_image_idx on public.event_shared_contacts (card_image_path) where card_image_path is not null;
-- The same contact can be shared with an event only once.
create unique index event_shared_contacts_source_uidx on public.event_shared_contacts (event_id, source_contact_id)
  where source_contact_id is not null and deleted_at is null;

-- Notes a member keeps on a shared card. Visible only to their author.
create table public.event_contact_notes (
  id uuid primary key,
  user_id text not null default public.requesting_user_id() check (user_id ~ '^user_[A-Za-z0-9]+$'),
  event_id uuid not null,
  shared_contact_id uuid not null,
  body text not null default '' check (char_length(body) <= 4000),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);
create index event_contact_notes_pull_idx on public.event_contact_notes (user_id, server_updated_at);
create index event_contact_notes_contact_idx on public.event_contact_notes (shared_contact_id);

-- What happened in an event. Written only by triggers and the functions below.
-- user_id is the member who acted (removed with their account).
create table public.event_activity (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.networking_events (id) on delete cascade,
  user_id text check (user_id is null or user_id ~ '^user_[A-Za-z0-9]+$'),
  actor_name text not null default '',
  kind text not null check (kind in (
    'event_shared', 'event_updated', 'invitation_created', 'invitation_revoked',
    'member_joined', 'member_removed', 'member_left',
    'contact_shared', 'contact_updated', 'contact_removed')),
  subject_name text not null default '',
  shared_contact_id uuid,
  created_at timestamptz not null default now()
);
create index event_activity_event_idx on public.event_activity (event_id, created_at desc);

-- ----------------------------------------------------------------- helpers --

-- True when the caller is an active member (or the owner) of a live event.
create or replace function public.is_event_member(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.event_members m
    join public.networking_events e on e.id = m.event_id
    where m.event_id = p_event_id
      and m.user_id = public.requesting_user_id()
      and m.status = 'active'
      and e.deleted_at is null
  )
$$;

-- True when the caller owns the (live) event.
create or replace function public.is_event_owner(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.networking_events e
    where e.id = p_event_id and e.deleted_at is null and e.user_id = public.requesting_user_id()
  )
$$;

create or replace function public.member_display_name(p_event_id uuid, p_user_id text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select m.display_name from public.event_members m
                   where m.event_id = p_event_id and m.user_id = p_user_id), '')
$$;

create or replace function public.clean_display_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(regexp_replace(btrim(coalesce(p_name, '')), '[[:cntrl:]]', '', 'g'), 120)
$$;

create or replace function public.log_event_activity(
  p_event_id uuid, p_user_id text, p_kind text, p_subject text default '', p_shared_contact_id uuid default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.event_activity (event_id, user_id, actor_name, kind, subject_name, shared_contact_id)
  values (p_event_id, p_user_id, public.member_display_name(p_event_id, p_user_id), p_kind,
          left(coalesce(p_subject, ''), 200), p_shared_contact_id)
$$;

-- Members may read a shared card's image; used by the storage policy below.
create or replace function public.can_read_shared_card_image(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.event_shared_contacts s
    where s.card_image_path = p_name and s.deleted_at is null and public.is_event_member(s.event_id)
  )
$$;

revoke all on function public.is_event_member(uuid), public.is_event_owner(uuid),
  public.member_display_name(uuid, text), public.log_event_activity(uuid, text, text, text, uuid),
  public.can_read_shared_card_image(text), public.clean_display_name(text)
  from public, anon;
grant execute on function public.is_event_member(uuid), public.is_event_owner(uuid),
  public.can_read_shared_card_image(text)
  to authenticated;

-- ---------------------------------------------------------------- triggers --

-- Shared cards: the scanner owns the row; what it belongs to never changes.
create or replace function public.guard_shared_contact()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    if new.event_id is distinct from old.event_id
       or new.source_contact_id is distinct from old.source_contact_id
       or new.scanned_at is distinct from old.scanned_at
       or new.created_at is distinct from old.created_at then
      raise exception 'event_id, source_contact_id, scanned_at and created_at cannot be changed';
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

create trigger event_shared_contacts_server_ts before insert or update on public.event_shared_contacts
  for each row execute function public.set_server_updated_at();
-- Like enforce_owner(), except that the SECURITY DEFINER moderation function
-- remove_shared_contact() (which checks the caller itself) may soft-delete a
-- card another member shared. Direct client requests run as `authenticated`.
create or replace function public.enforce_shared_contact_owner()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed';
  end if;
  if current_user in ('authenticated', 'anon')
     and new.user_id is distinct from public.requesting_user_id() then
    raise exception 'user_id must match the authenticated user';
  end if;
  return new;
end;
$$;

create trigger event_shared_contacts_owner before insert or update on public.event_shared_contacts
  for each row execute function public.enforce_shared_contact_owner();
create trigger event_shared_contacts_guard before insert or update on public.event_shared_contacts
  for each row execute function public.guard_shared_contact();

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
      perform public.log_event_activity(new.event_id, new.user_id, 'contact_shared', subject, new.id);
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

create trigger event_shared_contacts_activity after insert or update on public.event_shared_contacts
  for each row execute function public.shared_contact_activity();

create trigger event_contact_notes_server_ts before insert or update on public.event_contact_notes
  for each row execute function public.set_server_updated_at();
create trigger event_contact_notes_owner before insert or update on public.event_contact_notes
  for each row execute function public.enforce_owner();

-- Owner edits to a shared event show up in its feed.
create or replace function public.shared_event_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.deleted_at is null
     and (new.name, new.location, new.city, new.address, new.description, new.starts_on, new.ends_on, new.start_time, new.end_time, new.organizer)
         is distinct from
         (old.name, old.location, old.city, old.address, old.description, old.starts_on, old.ends_on, old.start_time, old.end_time, old.organizer)
     and exists (select 1 from public.event_members m where m.event_id = new.id) then
    perform public.log_event_activity(new.id, new.user_id, 'event_updated', new.name);
  end if;
  return null;
end;
$$;

create trigger networking_events_shared_activity after update on public.networking_events
  for each row execute function public.shared_event_updated();

-- ---------------------------------------------------------------------- RLS --

alter table public.event_members enable row level security;
alter table public.event_invitations enable row level security;
alter table public.event_shared_contacts enable row level security;
alter table public.event_contact_notes enable row level security;
alter table public.event_activity enable row level security;

-- Members see who else is in their events.
create policy "event_members: members can read" on public.event_members
  for select to authenticated using ((select public.is_event_member(event_id)));

-- Everyone can read their own membership row, so a removed member's app is told
-- at once (Realtime) that access has ended.
create policy "event_members: own membership" on public.event_members
  for select to authenticated using (user_id = (select public.requesting_user_id()));

-- Only the owner sees invitations (and never the token: no column privilege).
create policy "event_invitations: owner can read" on public.event_invitations
  for select to authenticated using ((select public.is_event_owner(event_id)));

create policy "event_shared_contacts: members can read" on public.event_shared_contacts
  for select to authenticated using ((select public.is_event_member(event_id)));
create policy "event_shared_contacts: members can share" on public.event_shared_contacts
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()) and (select public.is_event_member(event_id)));
create policy "event_shared_contacts: scanner can edit" on public.event_shared_contacts
  for update to authenticated
  using (user_id = (select public.requesting_user_id()) and (select public.is_event_member(event_id)))
  with check (user_id = (select public.requesting_user_id()) and (select public.is_event_member(event_id)));

create policy "event_contact_notes: author can read" on public.event_contact_notes
  for select to authenticated using (user_id = (select public.requesting_user_id()));
create policy "event_contact_notes: members can write own" on public.event_contact_notes
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()) and (select public.is_event_member(event_id)));
create policy "event_contact_notes: author can edit" on public.event_contact_notes
  for update to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));

create policy "event_activity: members can read" on public.event_activity
  for select to authenticated using ((select public.is_event_member(event_id)));

revoke all on table public.event_members, public.event_invitations, public.event_shared_contacts,
  public.event_contact_notes, public.event_activity from public, anon, authenticated;

grant select on table public.event_members, public.event_activity to authenticated;
grant select (id, event_id, created_by, expires_at, revoked_at, max_uses, use_count, created_at)
  on table public.event_invitations to authenticated;
grant select, insert, update on table public.event_shared_contacts, public.event_contact_notes to authenticated;

grant all on table public.event_members, public.event_invitations, public.event_shared_contacts,
  public.event_contact_notes, public.event_activity to service_role;

-- ------------------------------------------------------------------ storage --
-- Shared card images stay in the scanner's private folder; members of the event
-- may read exactly the objects a live shared card points at. Existing owner
-- policies are unchanged (policies are OR-ed).
create policy "card-images: event members can read shared cards"
  on storage.objects for select to authenticated
  using (bucket_id = 'card-images' and (select public.can_read_shared_card_image(name)));

-- ---------------------------------------------------------------- functions --

-- Creates an invitation for an event the caller owns and returns its token
-- (once). The caller becomes the event's owner member if not already.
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
begin
  if uid is null then
    raise exception 'Sign in to invite members.' using errcode = '42501';
  end if;
  select * into ev from public.networking_events e where e.id = p_event_id and e.deleted_at is null;
  if not found then
    raise exception 'This event is not on the server yet. Connect to the internet, wait for it to sync and try again.' using errcode = 'P0002';
  end if;
  if ev.user_id <> uid then
    raise exception 'Only the event owner can invite members.' using errcode = '42501';
  end if;
  if p_max_uses is not null and (p_max_uses < 1 or p_max_uses > 1000) then
    raise exception 'An invitation can be used 1 to 1000 times.' using errcode = '22023';
  end if;
  if (select count(*) from public.event_invitations i
      where i.event_id = p_event_id and i.revoked_at is null and i.expires_at > now()) >= 20 then
    raise exception 'This event already has 20 active invitations. Revoke one first.' using errcode = '54000';
  end if;

  first_share := not exists (select 1 from public.event_members m where m.event_id = p_event_id);
  insert into public.event_members as m (event_id, user_id, role, status, display_name)
  values (p_event_id, uid, 'owner', 'active', public.clean_display_name(p_display_name))
  on conflict (event_id, user_id) do update
    set display_name = coalesce(nullif(public.clean_display_name(p_display_name), ''), m.display_name),
        updated_at = now();
  if first_share then
    perform public.log_event_activity(p_event_id, uid, 'event_shared', ev.name);
  end if;

  -- 2 × 122 random bits from the server's CSPRNG.
  raw := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.event_invitations (event_id, created_by, token_hash, expires_at, max_uses)
  values (p_event_id, uid, encode(sha256(convert_to(raw, 'UTF8')), 'hex'), now() + make_interval(hours => hours), p_max_uses)
  returning * into inv;
  perform public.log_event_activity(p_event_id, uid, 'invitation_created');

  invitation_id := inv.id;
  token := raw;
  expires_at := inv.expires_at;
  return next;
end;
$$;

-- What an invitation is for, so the person can decide. Event details are only
-- revealed for an invitation that can still be used.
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
       set status = 'active', removed_at = null, joined_at = now(), invitation_id = inv.id, updated_at = now(),
           display_name = coalesce(nullif(name, ''), display_name)
     where id = mem.id;
  else
    insert into public.event_members (event_id, user_id, role, status, display_name, invitation_id)
    values (ev.id, uid, 'member', 'active', name, inv.id);
  end if;
  update public.event_invitations set use_count = use_count + 1 where id = inv.id;
  perform public.log_event_activity(ev.id, uid, 'member_joined');
  return ev.id;
end;
$$;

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
  if not found or uid is null or not public.is_event_owner(inv.event_id) then
    raise exception 'Only the event owner can revoke invitations.' using errcode = '42501';
  end if;
  if inv.revoked_at is null then
    update public.event_invitations set revoked_at = now() where id = inv.id;
    perform public.log_event_activity(inv.event_id, uid, 'invitation_revoked');
  end if;
end;
$$;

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
end;
$$;

-- Event owner (moderation) or the scanner removes a card from the event.
create or replace function public.remove_shared_contact(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.requesting_user_id();
  sc public.event_shared_contacts%rowtype;
begin
  select * into sc from public.event_shared_contacts s where s.id = p_id for update;
  if not found or uid is null
     or not public.is_event_member(sc.event_id)
     or not (sc.user_id = uid or public.is_event_owner(sc.event_id)) then
    raise exception 'Only the event owner or the person who shared this card can remove it.' using errcode = '42501';
  end if;
  if sc.deleted_at is null then
    update public.event_shared_contacts set deleted_at = now(), updated_at = now() where id = sc.id;
  end if;
end;
$$;

-- Events the caller owns (and has shared) or has joined, with counts.
create or replace function public.my_shared_events()
returns table (
  event_id uuid, name text, location text, city text, address text, description text, organizer text,
  starts_on timestamptz, ends_on timestamptz, start_time text, end_time text,
  role text, owner_id text, owner_name text, member_count bigint, contact_count bigint, joined_at timestamptz,
  last_activity_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.name, e.location, e.city, e.address, e.description, e.organizer,
         e.starts_on, e.ends_on, e.start_time, e.end_time,
         me.role, e.user_id, public.member_display_name(e.id, e.user_id),
         (select count(*) from public.event_members m where m.event_id = e.id and m.status = 'active'),
         (select count(*) from public.event_shared_contacts s where s.event_id = e.id and s.deleted_at is null),
         me.joined_at,
         (select max(a.created_at) from public.event_activity a where a.event_id = e.id)
  from public.event_members me
  join public.networking_events e on e.id = me.event_id and e.deleted_at is null
  where me.user_id = public.requesting_user_id() and me.status = 'active'
  order by coalesce(e.starts_on, me.joined_at) desc
$$;

-- Lets a member update the name others see for them.
create or replace function public.set_event_display_name(p_event_id uuid, p_display_name text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.event_members
     set display_name = public.clean_display_name(p_display_name), updated_at = now()
   where event_id = p_event_id and user_id = public.requesting_user_id() and status = 'active'
     and public.clean_display_name(p_display_name) <> ''
$$;

revoke all on function
  public.create_event_invitation(uuid, integer, text, integer),
  public.get_event_invitation(text),
  public.accept_event_invitation(text, text),
  public.revoke_event_invitation(uuid),
  public.remove_event_member(uuid, text),
  public.leave_event(uuid),
  public.remove_shared_contact(uuid),
  public.my_shared_events(),
  public.set_event_display_name(uuid, text)
from public, anon;
grant execute on function
  public.create_event_invitation(uuid, integer, text, integer),
  public.get_event_invitation(text),
  public.accept_event_invitation(text, text),
  public.revoke_event_invitation(uuid),
  public.remove_event_member(uuid, text),
  public.leave_event(uuid),
  public.remove_shared_contact(uuid),
  public.my_shared_events(),
  public.set_event_display_name(uuid, text)
to authenticated;

-- ---------------------------------------------------------------- realtime --
-- Realtime delivers a change only to subscribers whose SELECT policy allows the
-- row, so removed members stop receiving updates at once.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.event_shared_contacts, public.event_members, public.event_activity;
  end if;
end $$;
