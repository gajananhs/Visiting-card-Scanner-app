-- Tessera — initial schema
--
-- Mirrors the on-device SQLite schema (src/db/schema.ts). Every replicated
-- table has:
--   id                 uuid generated on the device
--   user_id            owner (auth.users), enforced by row level security
--   created_at / updated_at   client clock, used for last-write-wins
--   deleted_at         soft delete so deletions replicate
--   server_updated_at  set by trigger on every write; clients pull by this cursor
--
-- Device-only columns (local file paths, search index, notification ids) are
-- never sent to the server and do not exist here.

-- ---------------------------------------------------------------- helpers --

create or replace function public.set_server_updated_at()
returns trigger
language plpgsql
as $$
begin
  -- A view-count bump alone must not make every device re-pull the card.
  if tg_op = 'UPDATE' and tg_table_name = 'digital_cards'
     and (to_jsonb(new) - 'view_count' - 'server_updated_at') = (to_jsonb(old) - 'view_count' - 'server_updated_at') then
    return new;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

-- Owner can never be changed, and is always the caller.
create or replace function public.enforce_owner()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed';
  end if;
  if auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception 'user_id must match the authenticated user';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- profiles --

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles: owner can read" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles: owner can insert" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "profiles: owner can update" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------ tables --

create table public.contacts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prefix text not null default '',
  first_name text not null default '',
  last_name text not null default '',
  full_name text not null default '',
  job_title text not null default '',
  department text not null default '',
  company text not null default '',
  phones jsonb not null default '[]'::jsonb,
  emails jsonb not null default '[]'::jsonb,
  websites jsonb not null default '[]'::jsonb,
  socials jsonb not null default '[]'::jsonb,
  street text not null default '',
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  country text not null default '',
  custom_fields jsonb not null default '[]'::jsonb,
  notes text not null default '',
  category text not null default '',
  is_favorite boolean not null default false,
  lead_rating text check (lead_rating in ('hot', 'warm', 'cold')),
  source text not null default 'manual',
  met_at text not null default '',
  met_on timestamptz,
  raw_ocr_text text not null default '',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.tags (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  color text not null default '#0D8A72',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.networking_events (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  location text not null default '',
  description text not null default '',
  starts_on timestamptz,
  ends_on timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.digital_cards (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null default 'personal' check (kind in ('personal', 'company', 'freelance')),
  label text not null default '',
  slug text not null unique check (slug ~ '^[0-9A-Za-z]{10,32}$'),
  is_active boolean not null default true,
  is_primary boolean not null default false,
  theme jsonb not null default '{}'::jsonb,
  fields jsonb not null default '{}'::jsonb,
  visibility jsonb not null default '{}'::jsonb,
  photo_url text,
  logo_url text,
  -- Incremented only by get_public_card(); never written by clients.
  view_count integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

-- Child tables reference their parents without FK constraints on purpose:
-- offline devices may upload a child before its parent, and soft deletes keep
-- rows in place. Ownership is still enforced by RLS on user_id.

create table public.contact_tags (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  contact_id uuid not null,
  tag_id uuid not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.contact_card_images (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  contact_id uuid not null,
  side text not null default 'front' check (side in ('front', 'back')),
  storage_path text,
  width integer not null default 0,
  height integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.contact_notes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  contact_id uuid not null,
  kind text not null default 'text' check (kind in ('text', 'voice', 'meeting')),
  body text not null default '',
  audio_storage_path text,
  duration_ms integer,
  transcript text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.contact_interactions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  contact_id uuid not null,
  type text not null,
  summary text not null default '',
  occurred_at timestamptz not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.follow_up_reminders (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  contact_id uuid,
  title text not null,
  notes text not null default '',
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'done')),
  completed_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.event_contacts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event_id uuid not null,
  contact_id uuid not null,
  notes text not null default '',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

-- --------------------------------------------- triggers, RLS and indexes --

do $$
declare
  t text;
begin
  foreach t in array array[
    'contacts', 'tags', 'networking_events', 'digital_cards', 'contact_tags',
    'contact_card_images', 'contact_notes', 'contact_interactions',
    'follow_up_reminders', 'event_contacts'
  ]
  loop
    execute format('create trigger %I before insert or update on public.%I
                    for each row execute function public.set_server_updated_at()', t || '_server_ts', t);
    execute format('create trigger %I before insert or update on public.%I
                    for each row execute function public.enforce_owner()', t || '_owner', t);

    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated
                    using (user_id = (select auth.uid()))', t || ': owner can read', t);
    execute format('create policy %I on public.%I for insert to authenticated
                    with check (user_id = (select auth.uid()))', t || ': owner can insert', t);
    execute format('create policy %I on public.%I for update to authenticated
                    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || ': owner can update', t);
    -- No DELETE policy: rows are soft-deleted so the deletion replicates.
    -- Hard deletes happen only through account deletion (service role).

    -- Pull cursor: WHERE user_id = ? AND server_updated_at > ? ORDER BY server_updated_at
    execute format('create index %I on public.%I (user_id, server_updated_at)', t || '_pull_idx', t);
  end loop;
end;
$$;

create index contacts_user_name_idx on public.contacts (user_id, full_name) where deleted_at is null;
create index contact_tags_contact_idx on public.contact_tags (contact_id);
create index card_images_contact_idx on public.contact_card_images (contact_id);
create index notes_contact_idx on public.contact_notes (contact_id);
create index interactions_contact_idx on public.contact_interactions (contact_id);
create index reminders_user_due_idx on public.follow_up_reminders (user_id, due_at) where status = 'pending' and deleted_at is null;
create index event_contacts_event_idx on public.event_contacts (event_id);

-- Clients may not tamper with the view counter: only get_public_card()
-- (security definer, runs as the table owner) changes it.
create or replace function public.protect_view_count()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.view_count := 0;
    else
      new.view_count := old.view_count;
    end if;
  end if;
  return new;
end;
$$;

create trigger digital_cards_protect_views
  before insert or update on public.digital_cards
  for each row execute function public.protect_view_count();

-- ------------------------------------------------------ public card access --
--
-- Anonymous visitors never touch the digital_cards table (RLS denies them).
-- They call this function, which returns ONLY the fields the owner marked as
-- public, and only for active, non-deleted cards.

create or replace function public.get_public_card(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  card public.digital_cards%rowtype;
  public_fields jsonb := '{}'::jsonb;
  k text;
  allowed text[] := array[
    'fullName', 'designation', 'company', 'phone', 'whatsapp', 'email', 'website',
    'address', 'linkedin', 'instagram', 'facebook', 'twitter', 'bio', 'links'
  ];
begin
  if p_slug is null or p_slug !~ '^[0-9A-Za-z]{10,32}$' then
    return null;
  end if;

  select * into card
  from public.digital_cards
  where slug = p_slug and is_active and deleted_at is null;

  if not found then
    return null;
  end if;

  foreach k in array allowed loop
    if coalesce((card.visibility ->> k)::boolean, false) and card.fields ? k then
      public_fields := public_fields || jsonb_build_object(k, card.fields -> k);
    end if;
  end loop;

  update public.digital_cards set view_count = view_count + 1 where id = card.id;

  return jsonb_build_object(
    'slug', card.slug,
    'kind', card.kind,
    'theme', card.theme,
    'fields', public_fields,
    'photoUrl', case when coalesce((card.visibility ->> 'photo')::boolean, false) then card.photo_url end,
    'logoUrl', case when coalesce((card.visibility ->> 'logo')::boolean, false) then card.logo_url end,
    'updatedAt', card.updated_at
  );
end;
$$;

revoke all on function public.get_public_card(text) from public;
grant execute on function public.get_public_card(text) to anon, authenticated;

-- View count for the owner's own cards (the column is device-only in the app).
create or replace function public.my_card_views()
returns table (id uuid, view_count integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.view_count from public.digital_cards c where c.user_id = (select auth.uid());
$$;

revoke all on function public.my_card_views() from public, anon;
grant execute on function public.my_card_views() to authenticated;

-- ----------------------------------------------------------------- storage --
--
-- card-images  private  scanned business cards     <uid>/<contact_id>/<image_id>.jpg
-- voice-notes  private  voice notes                <uid>/<contact_id>/<note_id>.m4a
-- card-assets  public   digital card photo / logo  <uid>/<card_id>/<photo|logo>-<version>.<ext>
--
-- The first path segment is always the owner's uid.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('card-images', 'card-images', false, 10485760, array['image/jpeg', 'image/png']),
  ('voice-notes', 'voice-notes', false, 26214400, array['audio/mp4', 'audio/m4a', 'audio/aac', 'audio/mpeg']),
  ('card-assets', 'card-assets', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "storage: owner can read own files"
  on storage.objects for select to authenticated
  using (
    bucket_id in ('card-images', 'voice-notes', 'card-assets')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage: owner can upload own files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id in ('card-images', 'voice-notes', 'card-assets')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage: owner can replace own files"
  on storage.objects for update to authenticated
  using (
    bucket_id in ('card-images', 'voice-notes', 'card-assets')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('card-images', 'voice-notes', 'card-assets')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage: owner can delete own files"
  on storage.objects for delete to authenticated
  using (
    bucket_id in ('card-images', 'voice-notes', 'card-assets')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
-- Public reads of card-assets are served by the public bucket URL; private
-- buckets are only reachable through short-lived signed URLs for the owner.
