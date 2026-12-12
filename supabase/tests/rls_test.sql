-- Behavioural checks for RLS, owner enforcement and the public card RPC with
-- Clerk identities (Supabase third-party auth). Run against a plain Postgres
-- after supabase_stubs.sql and every migration in order. Any failed check raises.
--
-- Callers are simulated exactly as PostgREST / Storage do it: `set role` to the
-- token's role and `request.jwt.claims` to the verified token's claims.
\set ON_ERROR_STOP on

create or replace function pg_temp.as_user(sub text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', sub, 'role', 'authenticated')::text, false);
$$;

-- ---- user A writes data
set role authenticated;
select pg_temp.as_user('user_2AAAAAAAAAAAAAAAAAAAAAAAAAA');

insert into public.profiles (full_name) values ('Asha');

insert into public.contacts (id, full_name, phones, created_at, updated_at)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'Priya Sharma',
        '[{"kind":"mobile","value":"+91 98765 43210"}]', now(), now());

insert into public.digital_cards (id, user_id, slug, fields, visibility, theme, photo_url, created_at, updated_at)
values ('cccccccc-0000-0000-0000-000000000001', 'user_2AAAAAAAAAAAAAAAAAAAAAAAAAA', 'AbCdEf1234567x',
        '{"fullName":"Asha Rao","phone":"+91 90000 00000","address":"12 Secret Lane","whatsapp":"+91 91111 11111","email":"asha@x.in"}',
        '{"fullName":true,"phone":true,"address":false,"whatsapp":false,"email":true,"photo":false}',
        '{"templateId":"minimal"}', 'https://example.com/photo.jpg', now(), now());

do $$ begin
  assert (select user_id from public.contacts where id = 'aaaaaaaa-0000-0000-0000-000000000001')
         = 'user_2AAAAAAAAAAAAAAAAAAAAAAAAAA', 'owner defaults to the Clerk user from the token';
  assert (select id from public.profiles) = 'user_2AAAAAAAAAAAAAAAAAAAAAAAAAA', 'profile id defaults to the caller';
  assert (select count(*) from public.my_card_views()) = 1, 'my_card_views lists own card';
end $$;

-- user_id cannot be spoofed, on insert or update
do $$ begin
  begin
    insert into public.tags (id, user_id, name, created_at, updated_at)
    values (gen_random_uuid(), 'user_2BBBBBBBBBBBBBBBBBBBBBBBBBB', 'spoof', now(), now());
    raise exception 'spoofed insert should fail';
  exception when others then
    if sqlerrm = 'spoofed insert should fail' then raise; end if;
  end;
  begin
    update public.contacts set user_id = 'user_2BBBBBBBBBBBBBBBBBBBBBBBBBB'
    where id = 'aaaaaaaa-0000-0000-0000-000000000001';
    raise exception 'owner change should fail';
  exception when others then
    if sqlerrm = 'owner change should fail' then raise; end if;
  end;
  begin
    insert into public.profiles (id, full_name) values ('user_2BBBBBBBBBBBBBBBBBBBBBBBBBB', 'spoof');
    raise exception 'spoofed profile should fail';
  exception when others then
    if sqlerrm = 'spoofed profile should fail' then raise; end if;
  end;
end $$;

-- clients cannot set the view counter
update public.digital_cards set view_count = 9999 where id = 'cccccccc-0000-0000-0000-000000000001';
do $$ begin
  assert (select view_count from public.digital_cards where id = 'cccccccc-0000-0000-0000-000000000001') = 0, 'view_count protected';
end $$;

-- owner defaults on another table too
insert into public.tags (id, name, created_at, updated_at) values (gen_random_uuid(), 'vip', now(), now());

-- ---- user B sees and changes nothing of A
select pg_temp.as_user('user_2BBBBBBBBBBBBBBBBBBBBBBBBBB');
do $$
declare
  t text;
  n bigint;
begin
  foreach t in array array['profiles','contacts','tags','networking_events','digital_cards','contact_tags',
    'contact_card_images','contact_notes','contact_interactions','follow_up_reminders','event_contacts',
    'message_templates','documents','document_links'] loop
    execute format('select count(*) from public.%I', t) into n;
    assert n = 0, format('B cannot read A rows in %s', t);
  end loop;
  assert (select count(*) from public.my_card_views()) = 0, 'B sees no card views of A';
end $$;
update public.contacts set full_name = 'hacked' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.profiles set full_name = 'hacked';
-- No delete policy (and, on Supabase, no DELETE grant): hard deletes are refused for clients.
do $$ begin
  delete from public.contacts where id = 'aaaaaaaa-0000-0000-0000-000000000001';
exception when insufficient_privilege then null;
end $$;

-- ---- a token that is not a Clerk user (e.g. a Supabase Auth session) owns nothing
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","iss":"https://x.supabase.co/auth/v1"}', false);
do $$ begin
  assert public.requesting_user_id() is null, 'non-Clerk subject is not an identity';
  assert (select count(*) from public.contacts) = 0, 'non-Clerk token reads nothing';
  begin
    insert into public.tags (id, name, created_at, updated_at) values (gen_random_uuid(), 'x', now(), now());
    raise exception 'non-Clerk insert should fail';
  exception when others then
    if sqlerrm = 'non-Clerk insert should fail' then raise; end if;
  end;
end $$;

-- ---- signed-in token without a subject owns nothing either
select set_config('request.jwt.claims', '{"role":"authenticated"}', false);
do $$ begin
  assert (select count(*) from public.contacts) = 0, 'token without sub reads nothing';
end $$;

-- ---- anonymous visitor
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
do $$
declare
  card jsonb;
begin
  begin
    assert (select count(*) from public.digital_cards) = 0, 'anon cannot read cards table';
  exception when insufficient_privilege then
    null;
  end;

  card := public.get_public_card('AbCdEf1234567x');
  assert card is not null, 'public card returned';
  assert card -> 'fields' ->> 'fullName' = 'Asha Rao', 'public name visible';
  assert card -> 'fields' ->> 'email' = 'asha@x.in', 'public email visible';
  assert not (card -> 'fields' ? 'address'), 'private address hidden';
  assert not (card -> 'fields' ? 'whatsapp'), 'private whatsapp hidden';
  assert card ->> 'photoUrl' is null, 'hidden photo url not exposed';
  assert not (card ? 'userId') and not (card ? 'user_id'), 'owner id not exposed';
  assert public.get_public_card('nope') is null, 'invalid slug';
  assert public.get_public_card('ZZZZZZZZZZZZZZ') is null, 'unknown slug';
end $$;

reset role;
do $$ begin
  assert (select full_name from public.contacts where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'Priya Sharma',
    'B could not update or delete A contact';
  assert (select full_name from public.profiles where id = 'user_2AAAAAAAAAAAAAAAAAAAAAAAAAA') = 'Asha',
    'B could not update A profile';
  assert (select view_count from public.digital_cards where id = 'cccccccc-0000-0000-0000-000000000001') = 1, 'view counted';
end $$;

-- ownership format is enforced even for the service role
do $$ begin
  begin
    insert into public.tags (id, user_id, name, created_at, updated_at)
    values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'x', now(), now());
    raise exception 'uuid owner should be rejected';
  exception when check_violation then null;
  end;
end $$;

-- inactive cards disappear
update public.digital_cards set is_active = false where id = 'cccccccc-0000-0000-0000-000000000001';
do $$ begin
  assert public.get_public_card('AbCdEf1234567x') is null, 'inactive card hidden';
end $$;

-- server_updated_at moves on edits but not on view counting
do $$
declare
  before timestamptz;
begin
  update public.digital_cards set is_active = true where id = 'cccccccc-0000-0000-0000-000000000001';
  select server_updated_at into before from public.digital_cards where id = 'cccccccc-0000-0000-0000-000000000001';
  perform public.get_public_card('AbCdEf1234567x');
  assert (select server_updated_at from public.digital_cards where id = 'cccccccc-0000-0000-0000-000000000001') = before,
    'view does not bump sync cursor';
end $$;


-- ---- card view analytics
reset role;
select set_config('request.headers', '{}', false);
do $$
declare
  base int;
begin
  base := (select view_count from public.digital_cards where id = 'cccccccc-0000-0000-0000-000000000001');
  assert (select count(*) from public.card_views where card_id = 'cccccccc-0000-0000-0000-000000000001') = base,
    'each counted view has one row';
end $$;

set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
do $$
declare
  before int;
begin
  reset role;
  before := (select view_count from public.digital_cards where id = 'cccccccc-0000-0000-0000-000000000001');
  set role anon;
  -- same visitor refreshing: one view; another visitor: one more
  perform public.get_public_card('AbCdEf1234567x', 'visitorAAAAAAAAAAAAAAAA1');
  perform public.get_public_card('AbCdEf1234567x', 'visitorAAAAAAAAAAAAAAAA1');
  perform public.get_public_card('AbCdEf1234567x', 'visitorBBBBBBBBBBBBBBBB2');
  -- crawler / link preview is not counted
  perform set_config('request.headers', '{"user-agent":"WhatsApp/2.23 A"}', false);
  perform public.get_public_card('AbCdEf1234567x', 'visitorCCCCCCCCCCCCCCCC3');
  perform set_config('request.headers', '{"user-agent":"Mozilla/5.0","x-forwarded-for":"203.0.113.9, 10.0.0.1"}', false);
  -- the public payload is unchanged by the visitor argument
  assert not (public.get_public_card('AbCdEf1234567x', 'visitorDDDDDDDDDDDDDDDD4') -> 'fields' ? 'address'), 'private field hidden';
  -- anonymous callers read no analytics
  begin
    perform count(*) from public.card_views;
    raise exception 'anon read card_views';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.card_view_stats(30);
    raise exception 'anon ran card_view_stats';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.card_views (card_id, user_id, visitor_hash, net_hash)
    values ('cccccccc-0000-0000-0000-000000000001', 'user_2AAAAAAAAAAAAAAAAAAAAAAAAAA', repeat('a', 64), repeat('a', 64));
    raise exception 'anon inserted a view';
  exception when insufficient_privilege then null;
  end;
  reset role;
  assert (select view_count from public.digital_cards where id = 'cccccccc-0000-0000-0000-000000000001') = before + 3,
    'refresh deduped, bot skipped, distinct visitors counted';
  assert not exists (select 1 from public.card_views where visitor_hash ~ 'visitor|203\.0'), 'no raw visitor data stored';
end $$;

-- per-network cap: many fake visitor tokens from one address count at most 20
do $$
declare
  before int;
  i int;
begin
  before := (select count(*) from public.card_views where card_id = 'cccccccc-0000-0000-0000-000000000001');
  perform set_config('request.headers', '{"user-agent":"Mozilla/5.0","x-forwarded-for":"198.51.100.7"}', false);
  set role anon;
  for i in 1..40 loop
    perform public.get_public_card('AbCdEf1234567x', 'flood' || lpad(i::text, 16, '0'));
  end loop;
  reset role;
  assert (select count(*) from public.card_views where card_id = 'cccccccc-0000-0000-0000-000000000001') = before + 20,
    'per-network daily cap';
  perform set_config('request.headers', '{}', false);
end $$;

-- the owner opening their own card is not counted; owner sees own stats only
set role authenticated;
select pg_temp.as_user('user_2AAAAAAAAAAAAAAAAAAAAAAAAAA');
do $$
declare
  before int;
begin
  before := (select coalesce(sum(views), 0) from public.card_view_stats(30));
  perform public.get_public_card('AbCdEf1234567x');
  assert (select coalesce(sum(views), 0) from public.card_view_stats(30)) = before, 'owner view not counted';
  assert before > 0, 'owner sees own stats';
  assert (select count(*) from public.card_views) = before, 'owner reads own rows';
  begin
    perform visitor_hash from public.card_views limit 1;
    raise exception 'visitor hash readable';
  exception when insufficient_privilege then null;
  end;
end $$;

-- another signed-in user: their view counts (as app), they see none of A's analytics
select pg_temp.as_user('user_2BBBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  perform public.get_public_card('AbCdEf1234567x');
  assert (select count(*) from public.card_view_stats(366)) = 0, 'B sees no analytics of A';
  assert (select count(*) from public.card_views) = 0, 'B reads no view rows of A';
  begin
    update public.card_views set day = day - 1;
    delete from public.card_views;
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  assert exists (select 1 from public.card_views where source = 'app'), 'signed-in viewer counted as app';
  assert (select count(*) from public.card_view_salts) = 1, 'one salt per day';
end $$;

-- ---- storage: first folder must be the caller's Clerk id, in every bucket
set role authenticated;
select pg_temp.as_user('user_2AAAAAAAAAAAAAAAAAAAAAAAAAA');
insert into storage.objects (bucket_id, name) values ('card-images', 'user_2AAAAAAAAAAAAAAAAAAAAAAAAAA/c1/i1.jpg');
insert into storage.objects (bucket_id, name) values ('documents', 'user_2AAAAAAAAAAAAAAAAAAAAAAAAAA/d1/f.pdf');
do $$
declare
  b text;
begin
  foreach b in array array['card-images','voice-notes','card-assets','documents'] loop
    begin
      insert into storage.objects (bucket_id, name) values (b, 'user_2BBBBBBBBBBBBBBBBBBBBBBBBBB/x/y.jpg');
      raise exception 'foreign folder upload should fail';
    exception when others then
      if sqlerrm = 'foreign folder upload should fail' then raise; end if;
    end;
  end loop;
end $$;
select pg_temp.as_user('user_2BBBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  assert (select count(*) from storage.objects) = 0, 'B cannot list A files';
end $$;
do $$ begin
  update storage.objects set name = 'user_2BBBBBBBBBBBBBBBBBBBBBBBBBB/stolen.jpg';
  delete from storage.objects;
exception when insufficient_privilege or raise_exception then null;
end $$;
reset role;
do $$ begin
  assert (select count(*) from storage.objects where name like 'user_2AAAAAAAAAAAAAAAAAAAAAAAAAA/%') = 2,
    'B could not move or delete A files';
end $$;

-- ------------------------------------------------ event details (poster scan) --
set role authenticated;
select pg_temp.as_user('user_2AAAAAAAAAAAAAAAAAAAAAAAAAA');
insert into public.networking_events (id, name, organizer, start_time, end_time, city, registration_url, poster_path, created_at, updated_at)
values ('e7e7e7e7-0000-4000-8000-000000000001', 'Poster Event', 'Example Guild', '10:00', '18:00', 'Pune',
        'https://forms.gle/Abc', 'user_2AAAAAAAAAAAAAAAAAAAAAAAAAA/e7e7e7e7-0000-4000-8000-000000000001/e7e7e7e7-0000-4000-8000-000000000001.jpg',
        now(), now());
do $$ begin
  assert (select organizer from public.networking_events where id = 'e7e7e7e7-0000-4000-8000-000000000001') = 'Example Guild',
    'owner reads event details';
  begin
    update public.networking_events set start_time = '25:99' where id = 'e7e7e7e7-0000-4000-8000-000000000001';
    raise exception 'malformed time should fail';
  exception when check_violation then null;
  end;
end $$;
select pg_temp.as_user('user_2BBBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  assert (select count(*) from public.networking_events where id = 'e7e7e7e7-0000-4000-8000-000000000001') = 0,
    'B cannot read A event details';
end $$;
reset role;

select 'ALL RLS CHECKS PASSED' as result;
