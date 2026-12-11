-- Rollback for 20261211000000_clerk_third_party_auth.sql — restores Supabase
-- Auth ownership (uuid user ids referencing auth.users) exactly as defined by
-- the earlier migrations. NOT a migration: run it by hand, in one transaction,
-- only if the Clerk switch must be undone.
--
-- Clerk user ids cannot become UUIDs, so this refuses to run once any Tessera
-- row or file exists. After real data has been written with Clerk ids, roll
-- forward instead of back.
begin;

do $$
declare
  t text;
  n bigint;
begin
  foreach t in array array['profiles','contacts','tags','networking_events','digital_cards','contact_tags',
    'contact_card_images','contact_notes','contact_interactions','follow_up_reminders','event_contacts',
    'message_templates','documents','document_links','ai_usage'] loop
    execute format('select count(*) from public.%I', t) into n;
    if n > 0 then raise exception 'refusing to roll back: public.% has % rows', t, n; end if;
  end loop;
  if (select count(*) from storage.objects
      where bucket_id in ('card-images','voice-notes','card-assets','documents')) > 0 then
    raise exception 'refusing to roll back: storage buckets are not empty';
  end if;
end $$;

do $$
declare
  t text;
  p record;
begin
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
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_user_id_clerk');
    execute format('alter table public.%I alter column user_id drop default', t);
    execute format('alter table public.%I alter column user_id type uuid using user_id::uuid', t);
    execute format('alter table public.%I add constraint %I foreign key (user_id) references auth.users (id) on delete cascade',
                   t, t || '_user_id_fkey');
    if t <> 'ai_usage' then
      execute format('alter table public.%I alter column user_id set default auth.uid()', t);
      execute format('create policy %I on public.%I for select to authenticated
                      using (user_id = (select auth.uid()))', t || ': owner can read', t);
      execute format('create policy %I on public.%I for insert to authenticated
                      with check (user_id = (select auth.uid()))', t || ': owner can insert', t);
      execute format('create policy %I on public.%I for update to authenticated
                      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || ': owner can update', t);
    end if;
  end loop;
end $$;

alter table public.profiles drop constraint if exists profiles_id_clerk;
alter table public.profiles alter column id drop default;
alter table public.profiles alter column id type uuid using id::uuid;
alter table public.profiles add constraint profiles_id_fkey foreign key (id) references auth.users (id) on delete cascade;
create policy "profiles: owner can read" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles: owner can insert" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "profiles: owner can update" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.enforce_owner()
returns trigger language plpgsql as $$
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

drop policy if exists "storage: owner can read own files" on storage.objects;
drop policy if exists "storage: owner can upload own files" on storage.objects;
drop policy if exists "storage: owner can replace own files" on storage.objects;
drop policy if exists "storage: owner can delete own files" on storage.objects;
create policy "storage: owner can read own files" on storage.objects for select to authenticated
  using (bucket_id in ('card-images','voice-notes','card-assets','documents')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "storage: owner can upload own files" on storage.objects for insert to authenticated
  with check (bucket_id in ('card-images','voice-notes','card-assets','documents')
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "storage: owner can replace own files" on storage.objects for update to authenticated
  using (bucket_id in ('card-images','voice-notes','card-assets','documents')
         and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('card-images','voice-notes','card-assets','documents')
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "storage: owner can delete own files" on storage.objects for delete to authenticated
  using (bucket_id in ('card-images','voice-notes','card-assets','documents')
         and (storage.foldername(name))[1] = (select auth.uid())::text);

create or replace function public.my_card_views()
returns table (id uuid, view_count integer) language sql stable security invoker set search_path = '' as $$
  select c.id, c.view_count from public.digital_cards c where c.user_id = (select auth.uid());
$$;

create or replace function public.consume_ai_quota(p_daily_limit integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  used integer;
begin
  if uid is null then return false; end if;
  insert into public.ai_usage as u (user_id, day, requests)
  values (uid, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set requests = u.requests + 1
  returning u.requests into used;
  return used <= greatest(coalesce(p_daily_limit, 0), 0);
end;
$$;

drop function if exists public.requesting_user_id();

delete from supabase_migrations.schema_migrations where version = '20261211000000';

commit;
