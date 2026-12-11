-- Clerk as the identity provider (Supabase third-party auth).
--
-- Clerk session tokens are verified by Supabase once Clerk is added under
-- Authentication > Sign In / Providers > Third-party auth. Their `sub` claim is
-- the Clerk user id (e.g. "user_2abc…"), which is not a UUID and has no row in
-- auth.users. Ownership therefore moves from `uuid references auth.users` to a
-- text Clerk user id taken from the verified JWT, as in Clerk's and Supabase's
-- integration guides (`user_id text default auth.jwt()->>'sub'`). No mapping
-- table is needed: the app never had Supabase users (the production audit on
-- 2026-12-11 found 0 auth users and 0 rows), and the guard below refuses to
-- run if that is no longer true, so nothing can be orphaned.
--
-- Security model is unchanged: every row and storage object is readable and
-- writable only by its owner; owner ids come from the verified token, never
-- from the client; no DELETE policies (soft deletes); anon gets nothing.

-- ------------------------------------------------------------------ guard --
do $$
declare
  t text;
  n bigint;
begin
  if (select count(*) from auth.users) > 0 then
    raise exception 'refusing to migrate: auth.users is not empty';
  end if;
  foreach t in array array['profiles','contacts','tags','networking_events','digital_cards','contact_tags',
    'contact_card_images','contact_notes','contact_interactions','follow_up_reminders','event_contacts',
    'message_templates','documents','document_links','ai_usage'] loop
    execute format('select count(*) from public.%I', t) into n;
    if n > 0 then
      raise exception 'refusing to migrate: public.% has % rows', t, n;
    end if;
  end loop;
  if (select count(*) from storage.objects
      where bucket_id in ('card-images','voice-notes','card-assets','documents')) > 0 then
    raise exception 'refusing to migrate: storage buckets are not empty';
  end if;
end $$;

-- ------------------------------------------------------ caller identity --
-- The Clerk user id of the caller, or null. Only Clerk-shaped subjects count,
-- so a token from any other issuer the project might accept (for example a
-- Supabase Auth session) can never own or read Tessera rows.
create or replace function public.requesting_user_id()
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when (auth.jwt() ->> 'sub') ~ '^user_[A-Za-z0-9]+$' then auth.jwt() ->> 'sub'
  end
$$;

revoke all on function public.requesting_user_id() from public;
grant execute on function public.requesting_user_id() to anon, authenticated, service_role;

-- ------------------------------------------- remove auth.users coupling --
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();

do $$
declare
  t text;
  p record;
begin
  -- Policies reference the columns whose type changes, so drop them first.
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles','contacts','tags','networking_events','digital_cards','contact_tags',
        'contact_card_images','contact_notes','contact_interactions','follow_up_reminders','event_contacts',
        'message_templates','documents','document_links','ai_usage')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;

  foreach t in array array['contacts','tags','networking_events','digital_cards','contact_tags',
    'contact_card_images','contact_notes','contact_interactions','follow_up_reminders','event_contacts',
    'message_templates','documents','document_links','ai_usage'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_user_id_fkey');
    execute format('alter table public.%I alter column user_id drop default', t);
    execute format('alter table public.%I alter column user_id type text using user_id::text', t);
    execute format('alter table public.%I add constraint %I check (user_id ~ ''^user_[A-Za-z0-9]+$'')',
                   t, t || '_user_id_clerk');
  end loop;
end $$;

-- Synced tables: the owner defaults to the caller (ai_usage is written only by
-- the quota function, so it has no default).
do $$
declare
  t text;
begin
  foreach t in array array['contacts','tags','networking_events','digital_cards','contact_tags',
    'contact_card_images','contact_notes','contact_interactions','follow_up_reminders','event_contacts',
    'message_templates','documents','document_links'] loop
    execute format('alter table public.%I alter column user_id set default public.requesting_user_id()', t);
  end loop;
end $$;

alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles alter column id type text using id::text;
alter table public.profiles alter column id set default public.requesting_user_id();
alter table public.profiles add constraint profiles_id_clerk check (id ~ '^user_[A-Za-z0-9]+$');

-- --------------------------------------------------------- owner trigger --
-- Owner can never change, and for a signed-in caller must be that caller.
create or replace function public.enforce_owner()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed';
  end if;
  -- Any request carrying a subject (signed-in user) must own the row. Requests
  -- without one are the service role / SQL editor, where RLS does not apply.
  if (auth.jwt() ->> 'sub') is not null and new.user_id is distinct from public.requesting_user_id() then
    raise exception 'user_id must match the authenticated user';
  end if;
  return new;
end;
$$;

-- --------------------------------------------------------------- policies --
do $$
declare
  t text;
begin
  foreach t in array array['contacts','tags','networking_events','digital_cards','contact_tags',
    'contact_card_images','contact_notes','contact_interactions','follow_up_reminders','event_contacts',
    'message_templates','documents','document_links'] loop
    execute format('create policy %I on public.%I for select to authenticated
                    using (user_id = (select public.requesting_user_id()))', t || ': owner can read', t);
    execute format('create policy %I on public.%I for insert to authenticated
                    with check (user_id = (select public.requesting_user_id()))', t || ': owner can insert', t);
    execute format('create policy %I on public.%I for update to authenticated
                    using (user_id = (select public.requesting_user_id()))
                    with check (user_id = (select public.requesting_user_id()))', t || ': owner can update', t);
  end loop;
end $$;

create policy "profiles: owner can read" on public.profiles
  for select to authenticated using (id = (select public.requesting_user_id()));
create policy "profiles: owner can insert" on public.profiles
  for insert to authenticated with check (id = (select public.requesting_user_id()));
create policy "profiles: owner can update" on public.profiles
  for update to authenticated
  using (id = (select public.requesting_user_id()))
  with check (id = (select public.requesting_user_id()));

-- ---------------------------------------------------------------- storage --
-- Objects live under "<clerk user id>/…"; the first folder must be the caller.
drop policy if exists "storage: owner can read own files" on storage.objects;
drop policy if exists "storage: owner can upload own files" on storage.objects;
drop policy if exists "storage: owner can replace own files" on storage.objects;
drop policy if exists "storage: owner can delete own files" on storage.objects;
drop policy if exists "documents: owner can read own files" on storage.objects;
drop policy if exists "documents: owner can upload own files" on storage.objects;
drop policy if exists "documents: owner can replace own files" on storage.objects;
drop policy if exists "documents: owner can delete own files" on storage.objects;

create policy "storage: owner can read own files"
  on storage.objects for select to authenticated
  using (
    bucket_id in ('card-images', 'voice-notes', 'card-assets', 'documents')
    and (storage.foldername(name))[1] = (select public.requesting_user_id())
  );
create policy "storage: owner can upload own files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id in ('card-images', 'voice-notes', 'card-assets', 'documents')
    and (storage.foldername(name))[1] = (select public.requesting_user_id())
  );
create policy "storage: owner can replace own files"
  on storage.objects for update to authenticated
  using (
    bucket_id in ('card-images', 'voice-notes', 'card-assets', 'documents')
    and (storage.foldername(name))[1] = (select public.requesting_user_id())
  )
  with check (
    bucket_id in ('card-images', 'voice-notes', 'card-assets', 'documents')
    and (storage.foldername(name))[1] = (select public.requesting_user_id())
  );
create policy "storage: owner can delete own files"
  on storage.objects for delete to authenticated
  using (
    bucket_id in ('card-images', 'voice-notes', 'card-assets', 'documents')
    and (storage.foldername(name))[1] = (select public.requesting_user_id())
  );

-- -------------------------------------------------------------- functions --
create or replace function public.my_card_views()
returns table (id uuid, view_count integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.view_count from public.digital_cards c where c.user_id = (select public.requesting_user_id());
$$;

revoke all on function public.my_card_views() from public, anon;
grant execute on function public.my_card_views() to authenticated;

create or replace function public.consume_ai_quota(p_daily_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := (select public.requesting_user_id());
  used integer;
begin
  if uid is null then
    return false;
  end if;

  insert into public.ai_usage as u (user_id, day, requests)
  values (uid, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set requests = u.requests + 1
  returning u.requests into used;

  return used <= greatest(coalesce(p_daily_limit, 0), 0);
end;
$$;

revoke all on function public.consume_ai_quota(integer) from public, anon;
grant execute on function public.consume_ai_quota(integer) to authenticated;
