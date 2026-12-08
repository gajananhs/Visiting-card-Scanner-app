-- Behavioural checks for RLS, owner enforcement and the public card RPC.
-- Run after supabase_stubs.sql and the migrations. Any failed check raises.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.com', '{"full_name":"Asha"}'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.com', '{}');

do $$ begin
  assert (select full_name from public.profiles where id = '11111111-1111-1111-1111-111111111111') = 'Asha',
    'profile created by auth trigger';
end $$;

-- ---- user A writes data
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);

insert into public.contacts (id, user_id, full_name, phones, created_at, updated_at)
values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Priya Sharma',
        '[{"kind":"mobile","value":"+91 98765 43210"}]', now(), now());

insert into public.digital_cards (id, user_id, slug, fields, visibility, theme, photo_url, created_at, updated_at)
values ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'AbCdEf1234567x',
        '{"fullName":"Asha Rao","phone":"+91 90000 00000","address":"12 Secret Lane","whatsapp":"+91 91111 11111","email":"asha@x.in"}',
        '{"fullName":true,"phone":true,"address":false,"whatsapp":false,"email":true,"photo":false}',
        '{"templateId":"minimal"}', 'https://example.com/photo.jpg', now(), now());

-- user_id cannot be spoofed
do $$ begin
  begin
    insert into public.tags (id, user_id, name, created_at, updated_at)
    values (gen_random_uuid(), '22222222-2222-2222-2222-222222222222', 'spoof', now(), now());
    raise exception 'spoofed insert should fail';
  exception when others then
    if sqlerrm = 'spoofed insert should fail' then raise; end if;
  end;
end $$;

-- clients cannot set the view counter
update public.digital_cards set view_count = 9999 where id = 'cccccccc-0000-0000-0000-000000000001';
do $$ begin
  assert (select view_count from public.digital_cards where id = 'cccccccc-0000-0000-0000-000000000001') = 0, 'view_count protected';
end $$;

-- ---- user B sees nothing of A
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  assert (select count(*) from public.contacts) = 0, 'B cannot read A contacts';
  assert (select count(*) from public.digital_cards) = 0, 'B cannot read A cards';
end $$;
update public.contacts set full_name = 'hacked' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
-- No delete policy: hard deletes are refused for clients.
delete from public.contacts where id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- ---- anonymous visitor
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$
declare
  card jsonb;
begin
  begin
    perform count(*) from public.digital_cards;
    -- RLS with no anon policy returns zero rows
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
  assert public.get_public_card('nope') is null, 'invalid slug';
  assert public.get_public_card('ZZZZZZZZZZZZZZ') is null, 'unknown slug';
end $$;

reset role;
do $$ begin
  assert (select full_name from public.contacts where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'Priya Sharma',
    'B could not update or delete A contact';
  assert (select view_count from public.digital_cards where id = 'cccccccc-0000-0000-0000-000000000001') = 1, 'view counted';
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

-- storage: folder must be the caller's uid
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into storage.objects (bucket_id, name) values ('card-images', '11111111-1111-1111-1111-111111111111/c1/i1.jpg');
do $$ begin
  begin
    insert into storage.objects (bucket_id, name) values ('card-images', '22222222-2222-2222-2222-222222222222/c1/i1.jpg');
    raise exception 'foreign folder upload should fail';
  exception when others then
    if sqlerrm = 'foreign folder upload should fail' then raise; end if;
  end;
end $$;
reset role;

select 'ALL RLS CHECKS PASSED' as result;
