-- Collaborative events: three-account security checks.
--   A = event owner, B = invited member, C = unrelated user (owns another event).
-- Run after supabase_stubs.sql and every migration (see rls_test.sql for how
-- callers are simulated). Any failed check raises.
\set ON_ERROR_STOP on

create or replace function pg_temp.as_user(sub text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', sub, 'role', 'authenticated')::text, false);
$$;
-- Runs a statement and asserts that it fails.
create or replace function pg_temp.must_fail(stmt text, what text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception
    -- A mistake in the test itself must not count as the expected refusal.
    when syntax_error or undefined_column or undefined_function or undefined_table or datatype_mismatch then
      raise exception 'broken test statement for "%": %', what, sqlerrm;
    when others then
      return;
  end;
  raise exception 'expected failure: %', what;
end;
$$;

create temp table t_tokens (name text primary key, token text, invitation_id uuid);
grant all on t_tokens to authenticated;

set role authenticated;

-- ---- 1. A creates an event (synced like any other row) and a private contact
select pg_temp.as_user('user_2SEAAAAAAAAAAAAAAAAAAAAAAAA');
insert into public.networking_events (id, name, location, city, starts_on, organizer, created_at, updated_at)
values ('e0000000-0000-0000-0000-00000000000a', 'Expo 2027', 'Hall 4', 'Bengaluru', '2027-01-20', 'Canares', now(), now());
insert into public.contacts (id, full_name, created_at, updated_at)
values ('c0000000-0000-0000-0000-00000000000a', 'A private contact', now(), now());

-- Only the owner may invite.
select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
select pg_temp.must_fail($$select * from public.create_event_invitation('e0000000-0000-0000-0000-00000000000a', 24, 'B')$$,
                         'non-owner creates an invitation');

-- ---- 2. A generates an invitation
select pg_temp.as_user('user_2SEAAAAAAAAAAAAAAAAAAAAAAAA');
insert into t_tokens select 'main', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-00000000000a', 168, 'Asha (owner)');
do $$ begin
  assert (select token from t_tokens where name = 'main') ~ '^[0-9a-f]{64}$', 'token is 64 hex chars';
  assert (select count(*) from public.event_members) = 1, 'owner becomes a member';
  assert (select role from public.event_members) = 'owner', 'owner role';
  assert (select count(*) from public.event_invitations) = 1, 'owner sees invitation';
end $$;
-- The token hash is not readable by clients.
select pg_temp.must_fail($$select token_hash from public.event_invitations$$, 'reading token_hash');
-- Tokens are unique per invitation.
insert into t_tokens select 'second', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-00000000000a', 1, 'Asha (owner)');
do $$ begin
  assert (select count(distinct token) from t_tokens) = 2, 'tokens differ';
end $$;

-- ---- C owns an unrelated event
select pg_temp.as_user('user_2SECCCCCCCCCCCCCCCCCCCCCCCC');
insert into public.networking_events (id, name, created_at, updated_at)
values ('e0000000-0000-0000-0000-00000000000c', 'C private summit', now(), now());
insert into t_tokens select 'c_event', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-00000000000c', 24, 'Chen');

-- ---- 3. B scans A's QR: preview shows details but does not join
select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
do $$
declare
  p jsonb := public.get_event_invitation((select token from t_tokens where name = 'main'));
begin
  assert p ->> 'status' = 'valid', 'preview status valid: ' || p::text;
  assert p -> 'event' ->> 'name' = 'Expo 2027', 'preview shows event name';
  assert p ->> 'ownerName' = 'Asha (owner)', 'preview shows organizer';
  assert (p ->> 'memberCount')::int = 1, 'preview member count';
  assert (select count(*) from public.event_members) = 0, 'scanning/previewing does not join';
  assert public.is_event_member('e0000000-0000-0000-0000-00000000000a') = false, 'not a member before accepting';
  assert public.get_event_invitation('0000000000000000000000000000000000000000000000000000000000000000') ->> 'status' = 'invalid',
    'unknown token is invalid';
  assert public.get_event_invitation('not-a-token') ->> 'status' = 'invalid', 'malformed token is invalid';
  assert (public.get_event_invitation('0000000000000000000000000000000000000000000000000000000000000000') -> 'event') is null,
    'invalid token reveals no event';
end $$;
-- B cannot write membership or shared rows directly.
select pg_temp.must_fail($$insert into public.event_members (event_id, user_id, role) values
  ('e0000000-0000-0000-0000-00000000000a', 'user_2SEBBBBBBBBBBBBBBBBBBBBBBBB', 'member')$$, 'direct membership insert');
select pg_temp.must_fail($$insert into public.event_shared_contacts (id, event_id, full_name, scanned_at, created_at, updated_at) values
  (gen_random_uuid(), 'e0000000-0000-0000-0000-00000000000a', 'x', now(), now(), now())$$, 'share before joining');

-- B accepts (twice: idempotent, no duplicate membership)
do $$
declare
  ev uuid;
begin
  ev := public.accept_event_invitation((select token from t_tokens where name = 'main'), 'Bala');
  assert ev = 'e0000000-0000-0000-0000-00000000000a', 'accept returns event id';
  ev := public.accept_event_invitation((select token from t_tokens where name = 'main'), 'Bala');
  assert (select count(*) from public.event_members where user_id = 'user_2SEBBBBBBBBBBBBBBBBBBBBBBBB') = 1, 'no duplicate membership';
end $$;

-- ---- 4. B appears in the member list; event appears in B's joined events
do $$ begin
  assert (select count(*) from public.event_members where event_id = 'e0000000-0000-0000-0000-00000000000a') = 2, 'B sees 2 members';
  assert (select role from public.my_shared_events() where event_id = 'e0000000-0000-0000-0000-00000000000a') = 'member', 'joined event listed';
  assert (select owner_name from public.my_shared_events()) = 'Asha (owner)', 'owner name in list';
  assert (select count(*) from public.networking_events) = 0, 'B still cannot read the networking_events table';
  assert (select count(*) from public.contacts) = 0, 'B cannot read A private contacts';
  assert (select count(*) from public.event_invitations) = 0, 'members do not see invitations';
end $$;
select pg_temp.must_fail($$select public.revoke_event_invitation((select invitation_id from t_tokens where name = 'main'))$$,
                         'member revokes invitation');
select pg_temp.must_fail($$select public.remove_event_member('e0000000-0000-0000-0000-00000000000a', 'user_2SEAAAAAAAAAAAAAAAAAAAAAAAA')$$,
                         'member removes owner');

-- ---- 5. B shares a scanned card, keeps a private note
insert into public.event_shared_contacts (id, event_id, source_contact_id, full_name, company, job_title, phones, emails,
  lead_status, card_image_path, scanned_at, created_at, updated_at)
values ('5c000000-0000-0000-0000-0000000000b1', 'e0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000b1',
  'Priya Sharma', 'Acme', 'CTO', '[{"kind":"mobile","value":"+91 90000 00001"}]', '[{"kind":"work","value":"priya@acme.test"}]',
  'interested', 'user_2SEBBBBBBBBBBBBBBBBBBBBBBBB/5c000000-0000-0000-0000-0000000000b1/5c000000-0000-0000-0000-0000000000b1.jpg',
  now(), now(), now());
insert into storage.objects (bucket_id, name) values
  ('card-images', 'user_2SEBBBBBBBBBBBBBBBBBBBBBBBB/5c000000-0000-0000-0000-0000000000b1/5c000000-0000-0000-0000-0000000000b1.jpg'),
  ('card-images', 'user_2SEBBBBBBBBBBBBBBBBBBBBBBBB/private/private.jpg');
insert into public.event_contact_notes (id, event_id, shared_contact_id, body, created_at, updated_at)
values (gen_random_uuid(), 'e0000000-0000-0000-0000-00000000000a', '5c000000-0000-0000-0000-0000000000b1', 'B private note', now(), now());
do $$ begin
  assert (select user_id from public.event_shared_contacts) = 'user_2SEBBBBBBBBBBBBBBBBBBBBBBBB', 'scanner recorded from token';
  assert (select count(*) from public.event_activity where kind = 'contact_shared') = 1, 'activity logged';
  assert (select actor_name from public.event_activity where kind = 'contact_shared') = 'Bala', 'activity shows scanner name';
end $$;
-- Spoofing the scanner, sharing an image from someone else's folder, or sharing the same contact twice fails.
select pg_temp.must_fail($$insert into public.event_shared_contacts (id, user_id, event_id, full_name, scanned_at, created_at, updated_at) values
  (gen_random_uuid(), 'user_2SEAAAAAAAAAAAAAAAAAAAAAAAA', 'e0000000-0000-0000-0000-00000000000a', 'spoof', now(), now(), now())$$, 'spoofed scanner');
select pg_temp.must_fail($$insert into public.event_shared_contacts (id, event_id, full_name, card_image_path, scanned_at, created_at, updated_at) values
  (gen_random_uuid(), 'e0000000-0000-0000-0000-00000000000a', 'x', 'user_2SEAAAAAAAAAAAAAAAAAAAAAAAA/x/x.jpg', now(), now(), now())$$, 'foreign image path');
select pg_temp.must_fail($$insert into public.event_shared_contacts (id, event_id, source_contact_id, full_name, scanned_at, created_at, updated_at) values
  (gen_random_uuid(), 'e0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000b1', 'dup', now(), now(), now())$$, 'duplicate share');
select pg_temp.must_fail($$update public.event_shared_contacts set event_id = 'e0000000-0000-0000-0000-00000000000c'$$, 'moving a card to another event');
-- Scanner can edit their own submission.
update public.event_shared_contacts set job_title = 'Chief Technology Officer', updated_at = now()
 where id = '5c000000-0000-0000-0000-0000000000b1';
do $$ begin
  assert (select job_title from public.event_shared_contacts) = 'Chief Technology Officer', 'scanner edits own card';
end $$;

-- ---- 6. A sees B's card (and its image), but not B's private note
select pg_temp.as_user('user_2SEAAAAAAAAAAAAAAAAAAAAAAAA');
do $$ begin
  assert (select count(*) from public.event_shared_contacts) = 1, 'owner sees shared card';
  assert (select full_name from public.event_shared_contacts) = 'Priya Sharma', 'shared fields visible';
  assert (select count(*) from public.event_contact_notes) = 0, 'owner cannot read B private note';
  assert (select count(*) from storage.objects where bucket_id = 'card-images') = 1, 'owner reads only the shared card image';
  assert (select contact_count from public.my_shared_events()) = 1, 'contact count';
  assert (select member_count from public.my_shared_events()) = 2, 'member count';
end $$;
-- A cannot edit B's card details directly (only the scanner can)...
update public.event_shared_contacts set full_name = 'changed by A';
do $$ begin
  assert (select full_name from public.event_shared_contacts) = 'Priya Sharma', 'owner cannot rewrite member card';
end $$;
-- ...A keeps a private note of their own.
insert into public.event_contact_notes (id, event_id, shared_contact_id, body, created_at, updated_at)
values (gen_random_uuid(), 'e0000000-0000-0000-0000-00000000000a', '5c000000-0000-0000-0000-0000000000b1', 'A private note', now(), now());

select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  assert (select count(*) from public.event_contact_notes) = 1, 'B sees only own note';
  assert (select body from public.event_contact_notes) = 'B private note', 'B note';
end $$;

-- ---- 7. C cannot access A's event or its contacts
select pg_temp.as_user('user_2SECCCCCCCCCCCCCCCCCCCCCCCC');
do $$ begin
  assert (select count(*) from public.event_shared_contacts) = 0, 'C sees no shared cards';
  assert (select count(*) from public.event_members where event_id = 'e0000000-0000-0000-0000-00000000000a') = 0, 'C sees no members';
  assert (select count(*) from public.event_activity where event_id = 'e0000000-0000-0000-0000-00000000000a') = 0, 'C sees no activity';
  assert (select count(*) from public.my_shared_events() where event_id = 'e0000000-0000-0000-0000-00000000000a') = 0, 'not listed for C';
  assert (select count(*) from storage.objects where bucket_id = 'card-images') = 0, 'C cannot read card images';
  assert public.is_event_member('e0000000-0000-0000-0000-00000000000a') = false, 'C not a member';
end $$;
select pg_temp.must_fail($$insert into public.event_shared_contacts (id, event_id, full_name, scanned_at, created_at, updated_at) values
  (gen_random_uuid(), 'e0000000-0000-0000-0000-00000000000a', 'intruder', now(), now(), now())$$, 'C shares into A event');
select pg_temp.must_fail($$select public.remove_shared_contact('5c000000-0000-0000-0000-0000000000b1')$$, 'C removes a card');

-- ---- 8. B cannot access C's event without membership
select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  assert (select count(*) from public.my_shared_events() where event_id = 'e0000000-0000-0000-0000-00000000000c') = 0, 'B does not see C event';
  assert (select count(*) from public.event_members where event_id = 'e0000000-0000-0000-0000-00000000000c') = 0, 'B sees no C members';
  assert public.is_event_member('e0000000-0000-0000-0000-00000000000c') = false, 'B not member of C event';
end $$;

-- ---- 13. Expired and revoked invitations cannot be used
select pg_temp.as_user('user_2SECCCCCCCCCCCCCCCCCCCCCCCC');
select public.revoke_event_invitation((select invitation_id from t_tokens where name = 'c_event'));
select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  assert public.get_event_invitation((select token from t_tokens where name = 'c_event')) ->> 'status' = 'revoked', 'revoked status';
  assert (public.get_event_invitation((select token from t_tokens where name = 'c_event')) -> 'event') is null, 'revoked reveals nothing';
end $$;
select pg_temp.must_fail($$select public.accept_event_invitation((select token from t_tokens where name = 'c_event'), 'B')$$, 'revoked invitation');

reset role;
update public.event_invitations set expires_at = now() - interval '1 minute'
 where id = (select invitation_id from t_tokens where name = 'second');
set role authenticated;
select pg_temp.as_user('user_2SECCCCCCCCCCCCCCCCCCCCCCCC');
do $$ begin
  assert public.get_event_invitation((select token from t_tokens where name = 'second')) ->> 'status' = 'expired', 'expired status';
end $$;
select pg_temp.must_fail($$select public.accept_event_invitation((select token from t_tokens where name = 'second'), 'C')$$, 'expired invitation');

-- ---- 9/10. A removes B; B loses access at once
-- Timeline: the invitations so far were made two hours ago. (The whole file
-- may run as one transaction, e.g. against production with a final rollback,
-- where now() never advances, so time is moved explicitly.)
reset role;
update public.event_invitations set created_at = created_at - interval '2 hours';
set role authenticated;
select pg_temp.as_user('user_2SEAAAAAAAAAAAAAAAAAAAAAAAA');
select public.remove_event_member('e0000000-0000-0000-0000-00000000000a', 'user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  assert (select count(*) from public.event_members where status = 'active') = 1, 'B no longer active';
  assert (select count(*) from public.event_activity where kind = 'member_removed') = 1, 'removal logged';
  assert (select count(*) from public.event_shared_contacts) = 1, 'B''s shared card stays with the event';
end $$;
select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  assert (select count(*) from public.event_shared_contacts) = 0, 'removed member sees no cards';
  assert (select count(*) from public.event_activity) = 0, 'removed member sees no activity';
  assert (select count(*) from public.my_shared_events()) = 0, 'event gone from removed member list';
  assert (select count(*) from storage.objects where bucket_id = 'card-images' and name not like '%/private/%') = 1,
    'removed member still reads own image (own folder)';
  assert (select status from public.event_members) = 'removed', 'removed member sees own removed status only';
  assert (select count(*) from public.event_members) = 1, 'removed member sees no other members';
end $$;
select pg_temp.must_fail($$insert into public.event_shared_contacts (id, event_id, full_name, scanned_at, created_at, updated_at) values
  (gen_random_uuid(), 'e0000000-0000-0000-0000-00000000000a', 'after removal', now(), now(), now())$$, 'removed member shares');
update public.event_shared_contacts set full_name = 'edited after removal';
-- Rejoining with the invitation that existed before the removal is refused...
do $$ begin
  assert public.get_event_invitation((select token from t_tokens where name = 'main')) ->> 'status' = 'removed', 'old invitation shows removed';
end $$;
select pg_temp.must_fail($$select public.accept_event_invitation((select token from t_tokens where name = 'main'), 'B')$$,
                         'removed member reuses old invitation');

-- ...but a new invitation from the owner lets them back in (same membership row).
-- Timeline: the removal happened an hour ago; the new invitation is made now, after it.
reset role;
update public.event_members set removed_at = removed_at - interval '1 hour' where status = 'removed';
set role authenticated;
select pg_temp.as_user('user_2SEAAAAAAAAAAAAAAAAAAAAAAAA');
do $$ begin
  assert (select full_name from public.event_shared_contacts) = 'Priya Sharma', 'removed member could not edit';
end $$;
insert into t_tokens select 'again', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-00000000000a', 24, 'Asha (owner)', 1);
select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
select public.accept_event_invitation((select token from t_tokens where name = 'again'), 'Bala');
do $$ begin
  assert public.is_event_member('e0000000-0000-0000-0000-00000000000a'), 'rejoined with a new invitation';
  assert (select count(*) from public.event_members where user_id = 'user_2SEBBBBBBBBBBBBBBBBBBBBBBBB') = 1, 'still one membership row';
end $$;
-- A single-use invitation cannot be used by a second person.
select pg_temp.as_user('user_2SECCCCCCCCCCCCCCCCCCCCCCCC');
do $$ begin
  assert public.get_event_invitation((select token from t_tokens where name = 'again')) ->> 'status' = 'used_up', 'used up';
end $$;
select pg_temp.must_fail($$select public.accept_event_invitation((select token from t_tokens where name = 'again'), 'C')$$, 'used-up invitation');

-- ---- Moderation: owner removes a member's card; member leaves
select pg_temp.as_user('user_2SEAAAAAAAAAAAAAAAAAAAAAAAA');
select public.remove_shared_contact('5c000000-0000-0000-0000-0000000000b1');
do $$ begin
  assert (select deleted_at is not null from public.event_shared_contacts), 'owner removed card';
  assert (select contact_count from public.my_shared_events()) = 0, 'count drops';
end $$;
select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
select pg_temp.must_fail($$update public.event_shared_contacts set deleted_at = null$$, 'restoring a removed card');
select public.leave_event('e0000000-0000-0000-0000-00000000000a');
do $$ begin
  assert public.is_event_member('e0000000-0000-0000-0000-00000000000a') = false, 'left';
end $$;
select pg_temp.as_user('user_2SEAAAAAAAAAAAAAAAAAAAAAAAA');
select pg_temp.must_fail($$select public.leave_event('e0000000-0000-0000-0000-00000000000a')$$, 'owner leaves');

-- ---- Deleting the event ends access for everyone
select pg_temp.as_user('user_2SECCCCCCCCCCCCCCCCCCCCCCCC');
insert into t_tokens select 'c2', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-00000000000c', 24, 'Chen');
select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
select public.accept_event_invitation((select token from t_tokens where name = 'c2'), 'Bala');
select pg_temp.as_user('user_2SECCCCCCCCCCCCCCCCCCCCCCCC');
update public.networking_events set deleted_at = now(), updated_at = now() where id = 'e0000000-0000-0000-0000-00000000000c';
select pg_temp.as_user('user_2SEBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  assert public.is_event_member('e0000000-0000-0000-0000-00000000000c') = false, 'deleted event closes access';
  assert (select count(*) from public.my_shared_events()) = 0, 'deleted event not listed';
end $$;

-- ---- anon gets nothing
reset role;
set role anon;
select pg_temp.must_fail($$select * from public.event_shared_contacts$$, 'anon reads shared cards');
select pg_temp.must_fail($$select public.my_shared_events()$$, 'anon lists events');
select pg_temp.must_fail($$select public.get_event_invitation('x')$$, 'anon previews invitation');
select pg_temp.must_fail($$select public.accept_event_invitation((select token from t_tokens where name = 'main'), 'x')$$,
                         'anon accepts invitation');
select pg_temp.must_fail($$select * from public.create_event_invitation('e0000000-0000-0000-0000-00000000000a', 24, 'x')$$,
                         'anon creates invitation');
reset role;

-- ---- Public web invitation page (people without the app): token-gated, minimal preview
set role authenticated;
select pg_temp.as_user('user_2SEAAAAAAAAAAAAAAAAAAAAAAAA');
insert into t_tokens select 'pub_revoked', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-00000000000a', 24, 'Asha (owner)');
select public.revoke_event_invitation((select invitation_id from t_tokens where name = 'pub_revoked'));
reset role;
grant select on t_tokens to anon;
set role anon;
do $$
declare
  p jsonb := public.get_public_event_invitation((select token from t_tokens where name = 'main'));
begin
  assert p ->> 'status' = 'valid', 'public preview valid: ' || p::text;
  assert p -> 'event' ->> 'name' = 'Expo 2027', 'public preview shows event name';
  assert p -> 'event' ->> 'city' = 'Bengaluru', 'public preview shows city';
  assert left(p -> 'event' ->> 'startsOn', 10) = '2027-01-20', 'public preview shows date';
  assert p ->> 'inviterName' = 'Asha (owner)', 'public preview shows organizer';
  assert (p -> 'event') ? 'id' = false and p ? 'eventId' = false, 'public preview hides the event id';
  assert (p -> 'event') ? 'description' = false and (p -> 'event') ? 'address' = false, 'public preview hides description/address';
  assert p ? 'memberCount' = false, 'public preview hides members';
  assert public.get_public_event_invitation((select token from t_tokens where name = 'pub_revoked')) = '{"status":"revoked"}'::jsonb,
    'public: revoked reveals only status';
  assert public.get_public_event_invitation((select token from t_tokens where name = 'second')) = '{"status":"expired"}'::jsonb,
    'public: expired reveals only status';
  assert public.get_public_event_invitation((select token from t_tokens where name = 'again')) = '{"status":"used_up"}'::jsonb,
    'public: used single-use invitation reveals only status';
  assert public.get_public_event_invitation((select token from t_tokens where name = 'c2')) = '{"status":"invalid"}'::jsonb,
    'public: deleted event is invalid';
  assert public.get_public_event_invitation(repeat('0', 64)) = '{"status":"invalid"}'::jsonb, 'public: unknown token';
  assert public.get_public_event_invitation(upper((select token from t_tokens where name = 'main'))) = '{"status":"invalid"}'::jsonb,
    'public: token is matched exactly';
  assert public.get_public_event_invitation(null) = '{"status":"invalid"}'::jsonb, 'public: null token';
  assert public.get_public_event_invitation('x'' or 1=1 --') = '{"status":"invalid"}'::jsonb, 'public: injection text';
end $$;
-- The preview never joins anyone and leaves the use count alone.
reset role;
do $$ begin
  assert (select use_count from public.event_invitations where id = (select invitation_id from t_tokens where name = 'main')) = 1,
    'public preview does not consume the invitation';
end $$;
-- Signed-in users can call it too (the app does not need to, but it must not leak more).
set role authenticated;
select pg_temp.as_user('user_2SECCCCCCCCCCCCCCCCCCCCCCCC');
do $$ begin
  assert public.get_public_event_invitation((select token from t_tokens where name = 'main')) ->> 'status' = 'valid', 'authenticated public preview';
  assert public.is_event_member('e0000000-0000-0000-0000-00000000000a') = false, 'C still not a member after preview';
end $$;
reset role;

select 'ALL SHARED EVENT CHECKS PASSED' as result;
