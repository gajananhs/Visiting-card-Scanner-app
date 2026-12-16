-- Member invitations, follow-ups and event statistics: multi-account checks.
--   A = event owner, B = member invited by A, C = member invited by B (not by
--   the owner), D = unrelated signed-in user.
-- Run after supabase_stubs.sql and every migration (see rls_test.sql). Any
-- failed check raises. Safe to run against production inside
-- begin … rollback: it only uses synthetic ids.
\set ON_ERROR_STOP on

create or replace function pg_temp.as_user(sub text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', sub, 'role', 'authenticated')::text, false);
$$;
create or replace function pg_temp.must_fail(stmt text, what text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception
    when syntax_error or undefined_column or undefined_function or undefined_table or datatype_mismatch then
      raise exception 'broken test statement for "%": %', what, sqlerrm;
    when others then
      return;
  end;
  raise exception 'expected failure: %', what;
end;
$$;

create temp table fu_tokens (name text primary key, token text, invitation_id uuid);
grant all on fu_tokens to authenticated, anon;

set role authenticated;

-- ======================================================= 1. member invitations
select pg_temp.as_user('user_2FUAAAAAAAAAAAAAAAAAAAAAAAA');
insert into public.networking_events (id, name, location, city, starts_on, created_at, updated_at)
values ('e0000000-0000-0000-0000-0000000000f1', 'Follow-up Expo', 'Hall 1', 'Pune', '2027-02-10', now(), now());
insert into fu_tokens select 'a1', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-0000000000f1', 168, 'Anil (owner)');

-- D is not a member: cannot invite.
select pg_temp.as_user('user_2FUDDDDDDDDDDDDDDDDDDDDDDDD');
select pg_temp.must_fail($$select * from public.create_event_invitation('e0000000-0000-0000-0000-0000000000f1', 24, 'D')$$,
                         'non-member creates an invitation');

-- B joins with the owner's invitation...
select pg_temp.as_user('user_2FUBBBBBBBBBBBBBBBBBBBBBBBB');
select public.accept_event_invitation((select token from fu_tokens where name = 'a1'), 'Bina');
-- ...and, as an ordinary member, invites C.
insert into fu_tokens select 'b1', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-0000000000f1', 48, 'Bina');
do $$ begin
  assert (select count(*) from public.event_invitations) = 1, 'member sees only the invitation they created';
  assert (select created_by from public.event_invitations) = 'user_2FUBBBBBBBBBBBBBBBBBBBBBBBB', 'it is B''s';
  assert (select role from public.event_members where user_id = 'user_2FUBBBBBBBBBBBBBBBBBBBBBBBB') = 'member',
    'inviting does not make B an owner';
end $$;
-- A member cannot revoke the owner's invitation, remove people or edit the event.
select pg_temp.must_fail($$select public.revoke_event_invitation((select invitation_id from fu_tokens where name = 'a1'))$$,
                         'member revokes owner invitation');
select pg_temp.must_fail($$select public.remove_event_member('e0000000-0000-0000-0000-0000000000f1', 'user_2FUAAAAAAAAAAAAAAAAAAAAAAAA')$$,
                         'member removes owner');
update public.networking_events set name = 'hijacked' where id = 'e0000000-0000-0000-0000-0000000000f1';

-- C previews and accepts B's invitation (twice: idempotent).
select pg_temp.as_user('user_2FUCCCCCCCCCCCCCCCCCCCCCCCC');
do $$
declare p jsonb := public.get_event_invitation((select token from fu_tokens where name = 'b1'));
begin
  assert p ->> 'status' = 'valid', 'member invitation is valid: ' || p::text;
  assert p ->> 'inviterName' = 'Bina', 'preview names the member who invited';
  assert p ->> 'ownerName' = 'Anil (owner)', 'preview still names the owner';
  assert (select count(*) from public.event_members) = 0, 'preview does not join';
end $$;
select public.accept_event_invitation((select token from fu_tokens where name = 'b1'), 'Chitra');
select public.accept_event_invitation((select token from fu_tokens where name = 'b1'), 'Chitra');
do $$ begin
  assert (select count(*) from public.event_members where event_id = 'e0000000-0000-0000-0000-0000000000f1' and status = 'active') = 3,
    'three active members';
  assert (select count(*) from public.event_members where user_id = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 1, 'no duplicate membership';
  assert (select invited_by from public.event_members where user_id = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 'user_2FUBBBBBBBBBBBBBBBBBBBBBBBB',
    'membership records who invited';
  assert (select count(*) from public.event_activity a where a.kind = 'member_joined' and a.user_id = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 1,
    'one join logged';
  assert (select a.subject_name from public.event_activity a where a.kind = 'member_joined' and a.user_id = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 'Bina',
    'activity says who invited whom';
  assert (select a.details ->> 'invitedById' from public.event_activity a
           where a.kind = 'member_joined' and a.user_id = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 'user_2FUBBBBBBBBBBBBBBBBBBBBBBBB',
    'activity details carry the inviter id';
  assert (select (x ->> 'memberCount')::int from jsonb_array_elements(public.my_event_overview()) x
           where x ->> 'eventId' = 'e0000000-0000-0000-0000-0000000000f1') = 3, 'member count updates';
  assert (select count(*) from public.event_invitations) = 0, 'C sees no one else''s invitations';
end $$;
-- C cannot revoke B's invitation.
select pg_temp.must_fail($$select public.revoke_event_invitation((select invitation_id from fu_tokens where name = 'b1'))$$,
                         'member revokes another member invitation');
-- The owner sees every invitation, including the member's.
select pg_temp.as_user('user_2FUAAAAAAAAAAAAAAAAAAAAAAAA');
do $$ begin
  assert (select count(*) from public.event_invitations where event_id = 'e0000000-0000-0000-0000-0000000000f1') = 2,
    'owner sees all invitations';
  assert (select name from public.networking_events where id = 'e0000000-0000-0000-0000-0000000000f1') = 'Follow-up Expo',
    'member could not edit the event';
end $$;
select pg_temp.must_fail($$select token_hash from public.event_invitations$$, 'reading token_hash');
-- Per-member cap on active invitations.
select pg_temp.as_user('user_2FUCCCCCCCCCCCCCCCCCCCCCCCC');
do $$ begin
  for i in 1..10 loop
    perform public.create_event_invitation('e0000000-0000-0000-0000-0000000000f1', 24, 'Chitra');
  end loop;
end $$;
select pg_temp.must_fail($$select * from public.create_event_invitation('e0000000-0000-0000-0000-0000000000f1', 24, 'Chitra')$$,
                         'more than 10 active invitations per member');
-- B revokes their own invitation (allowed), C's later remain.
select pg_temp.as_user('user_2FUBBBBBBBBBBBBBBBBBBBBBBBB');
insert into fu_tokens select 'b2', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-0000000000f1', 48, 'Bina');
select public.revoke_event_invitation((select invitation_id from fu_tokens where name = 'b2'));
select pg_temp.as_user('user_2FUDDDDDDDDDDDDDDDDDDDDDDDD');
select pg_temp.must_fail($$select public.accept_event_invitation((select token from fu_tokens where name = 'b2'), 'D')$$,
                         'revoked member invitation');

-- ================================================== 2. shared cards (origins)
select pg_temp.as_user('user_2FUBBBBBBBBBBBBBBBBBBBBBBBB');
insert into public.event_shared_contacts (id, event_id, source_contact_id, full_name, company, origin, scanned_at, created_at, updated_at)
values ('5c000000-0000-0000-0000-0000000000f1', 'e0000000-0000-0000-0000-0000000000f1', 'c0000000-0000-0000-0000-0000000000f1',
        'Ravi Kumar', 'ABC Technologies', 'scan', now(), now(), now());
select pg_temp.as_user('user_2FUAAAAAAAAAAAAAAAAAAAAAAAA');
insert into public.event_shared_contacts (id, event_id, source_contact_id, full_name, company, scanned_at, created_at, updated_at)
values ('5c000000-0000-0000-0000-0000000000f2', 'e0000000-0000-0000-0000-0000000000f1', 'c0000000-0000-0000-0000-0000000000f2',
        'Meera Iyer', 'Delta Labs', now(), now(), now());
do $$ begin
  assert (select count(*) from public.event_activity where kind = 'contact_scanned' and shared_contact_id = '5c000000-0000-0000-0000-0000000000f1') = 1,
    'scan logged as scanned';
  assert (select count(*) from public.event_activity where kind = 'contact_shared' and shared_contact_id = '5c000000-0000-0000-0000-0000000000f2') = 1,
    'share logged as shared';
end $$;
select pg_temp.as_user('user_2FUBBBBBBBBBBBBBBBBBBBBBBBB');
select pg_temp.must_fail($$update public.event_shared_contacts set origin = 'share' where id = '5c000000-0000-0000-0000-0000000000f1'$$,
                         'changing how a card was added');

-- ===================================================== 3. shared follow-ups
-- C (not the scanner, not the owner) follows up on B's card.
select pg_temp.as_user('user_2FUCCCCCCCCCCCCCCCCCCCCCCCC');
insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, notes, followed_up_at, next_follow_up_at, created_at, updated_at)
values ('f0000000-0000-0000-0000-0000000000c1', 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f1',
        'discussing', 'Called, they want a demo', now() - interval '2 hours', now() - interval '1 day', now(), now());
do $$ begin
  assert (select user_id from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000c1') = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC',
    'author taken from the token';
  assert (select actor_name from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000c1') = 'Chitra',
    'server fills the member name';
  assert (select previous_status from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000c1') = 'pending',
    'first record starts from pending';
  assert (select count(*) from public.event_activity where kind = 'follow_up_status_changed' and user_id = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 1,
    'status change logged';
  assert (select count(*) from public.event_activity where kind = 'follow_up_scheduled' and user_id = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 1,
    'scheduled follow-up logged';
end $$;
-- Spoofing another author, forging the previous status or a server name, or following up on a card of another event fails / is ignored.
select pg_temp.must_fail($$insert into public.event_contact_follow_ups (id, user_id, event_id, shared_contact_id, status, followed_up_at, created_at, updated_at)
  values (gen_random_uuid(), 'user_2FUAAAAAAAAAAAAAAAAAAAAAAAA', 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f1',
          'lead', now(), now(), now())$$, 'spoofed follow-up author');
insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, previous_status, actor_name, followed_up_at, created_at, updated_at)
values ('f0000000-0000-0000-0000-0000000000c2', 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f1',
        'follow_up_required', 'customer', 'Someone Else', now() - interval '1 hour', now(), now());
do $$ begin
  assert (select previous_status from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000c2') = 'discussing',
    'client-sent previous status ignored';
  assert (select actor_name from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000c2') = 'Chitra',
    'client-sent actor name ignored';
end $$;
select pg_temp.must_fail($$insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, followed_up_at, created_at, updated_at)
  values (gen_random_uuid(), 'e0000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'lead', now(), now(), now())$$,
  'follow-up on an unknown card');
select pg_temp.must_fail($$insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, followed_up_at, created_at, updated_at)
  values (gen_random_uuid(), 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f1', 'made_up_status', now(), now(), now())$$,
  'unknown status');
select pg_temp.must_fail($$insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, followed_up_at, created_at, updated_at)
  values (gen_random_uuid(), 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f1', 'lead', now() + interval '3 days', now(), now())$$,
  'follow-up dated in the future');
-- History cannot be rewritten or deleted, but resending the same record is harmless (offline retry).
select pg_temp.must_fail($$update public.event_contact_follow_ups set status = 'customer' where id = 'f0000000-0000-0000-0000-0000000000c1'$$,
                         'rewriting a follow-up status');
select pg_temp.must_fail($$update public.event_contact_follow_ups set notes = 'edited' where id = 'f0000000-0000-0000-0000-0000000000c1'$$,
                         'rewriting follow-up notes');
select pg_temp.must_fail($$update public.event_contact_follow_ups set deleted_at = now() where id = 'f0000000-0000-0000-0000-0000000000c1'$$,
                         'deleting a follow-up');
insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, notes, followed_up_at, next_follow_up_at, created_at, updated_at)
select id, event_id, shared_contact_id, status, notes, followed_up_at, next_follow_up_at, created_at, updated_at
  from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000c1'
on conflict (id) do update set status = excluded.status, notes = excluded.notes, previous_status = 'customer', actor_name = 'forged',
  updated_at = excluded.updated_at;
do $$ begin
  assert (select count(*) from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000c1') = 1, 'resend: no duplicate';
  assert (select previous_status || '/' || actor_name from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000c1')
         = 'pending/Chitra', 'resend cannot change server fields';
  assert (select count(*) from public.event_activity where kind = 'follow_up_status_changed' and user_id = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 2,
    'resend logs nothing new';
end $$;
-- B (another member) cannot touch C's record either.
select pg_temp.as_user('user_2FUBBBBBBBBBBBBBBBBBBBBBBBB');
update public.event_contact_follow_ups set notes = 'B edits C' where id = 'f0000000-0000-0000-0000-0000000000c1';
do $$ begin
  assert (select notes from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000c1') = 'Called, they want a demo',
    'other members cannot edit a record (RLS hides it from UPDATE)';
end $$;

-- The owner converts it into a lead; everyone sees the same history and status.
select pg_temp.as_user('user_2FUAAAAAAAAAAAAAAAAAAAAAAAA');
insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, notes, followed_up_at, created_at, updated_at)
values ('f0000000-0000-0000-0000-0000000000a1', 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f1',
        'lead', 'Demo done, sending quote', now() - interval '10 minutes', now(), now());
-- A backdated record slots into the timeline without changing the current status.
select pg_temp.as_user('user_2FUBBBBBBBBBBBBBBBBBBBBBBBB');
insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, notes, followed_up_at, created_at, updated_at)
values ('f0000000-0000-0000-0000-0000000000b1', 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f1',
        'discussing', 'Met at the stall', now() - interval '3 hours', now(), now());
do $$
declare o jsonb := public.event_follow_up_overview('e0000000-0000-0000-0000-0000000000f1');
begin
  assert (select count(*) from public.event_contact_follow_ups) = 4, 'B sees the full history';
  assert (select previous_status from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000a1') = 'follow_up_required',
    'owner record previous status';
  assert (select previous_status from public.event_contact_follow_ups where id = 'f0000000-0000-0000-0000-0000000000b1') = 'pending',
    'backdated record previous status';
  assert (select count(*) from public.event_activity where kind = 'lead_converted' and user_id = 'user_2FUAAAAAAAAAAAAAAAAAAAAAAAA') = 1,
    'lead conversion logged';
  -- Statistics
  assert (o -> 'totals' ->> 'cards')::int = 2, 'stats: 2 cards: ' || o::text;
  assert (o -> 'totals' ->> 'followedUp')::int = 1, 'stats: 1 card followed up';
  assert (o -> 'totals' ->> 'followUps')::int = 4, 'stats: 4 records';
  assert (o -> 'totals' -> 'byStatus' ->> 'lead')::int = 1, 'stats: 1 lead';
  assert (o -> 'totals' -> 'byStatus' ->> 'pending')::int = 1, 'stats: 1 pending';
  assert (o -> 'totals' -> 'byStatus' ->> 'discussing')::int = 0, 'stats: current status only';
  assert (o -> 'totals' ->> 'overdue')::int = 0, 'stats: newest record has no next date, so nothing overdue';
  assert (select c ->> 'status' from jsonb_array_elements(o -> 'contacts') c where c ->> 'id' = '5c000000-0000-0000-0000-0000000000f1') = 'lead',
    'current status is the latest record';
  assert (select (m ->> 'cardsScanned')::int from jsonb_array_elements(o -> 'members') m where m ->> 'userId' = 'user_2FUBBBBBBBBBBBBBBBBBBBBBBBB') = 1,
    'B scanned 1';
  assert (select (m ->> 'followUps')::int from jsonb_array_elements(o -> 'members') m where m ->> 'userId' = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 2,
    'C recorded 2';
  assert (select (m ->> 'conversions')::int from jsonb_array_elements(o -> 'members') m where m ->> 'userId' = 'user_2FUAAAAAAAAAAAAAAAAAAAAAAAA') = 1,
    'A converted 1';
  assert (select (m ->> 'conversions')::int from jsonb_array_elements(o -> 'members') m where m ->> 'userId' = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 0,
    'C converted 0';
  assert jsonb_array_length(o -> 'statuses') = 7, 'status list';
  assert (select count(*) from public.follow_up_statuses) = 7, 'members can read statuses';
end $$;
-- An overdue follow-up on the other card.
select pg_temp.as_user('user_2FUCCCCCCCCCCCCCCCCCCCCCCCC');
insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, followed_up_at, next_follow_up_at, created_at, updated_at)
values ('f0000000-0000-0000-0000-0000000000c3', 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f2',
        'follow_up_required', now() - interval '5 days', now() - interval '2 days', now(), now());
do $$
declare o jsonb := public.event_follow_up_overview('e0000000-0000-0000-0000-0000000000f1');
begin
  assert (o -> 'totals' ->> 'overdue')::int = 1, 'stats: 1 overdue';
  assert (o -> 'totals' ->> 'followedUp')::int = 2, 'stats: 2 followed up';
end $$;
select pg_temp.must_fail($$insert into public.follow_up_statuses (key, label, position, category) values ('x', 'X', 1, 'active')$$,
                         'clients add statuses');

-- ======================================================= 4. outsiders get nothing
select pg_temp.as_user('user_2FUDDDDDDDDDDDDDDDDDDDDDDDD');
do $$ begin
  assert (select count(*) from public.event_contact_follow_ups) = 0, 'D reads no follow-ups';
  assert (select count(*) from jsonb_array_elements(public.my_event_overview())) = 0, 'D lists no events';
end $$;
select pg_temp.must_fail($$select public.event_follow_up_overview('e0000000-0000-0000-0000-0000000000f1')$$, 'D reads stats');
select pg_temp.must_fail($$insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, followed_up_at, created_at, updated_at)
  values (gen_random_uuid(), 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f1', 'lead', now(), now(), now())$$,
  'D records a follow-up');

-- ================================================== 5. private follow-ups stay private
select pg_temp.as_user('user_2FUAAAAAAAAAAAAAAAAAAAAAAAA');
insert into public.contacts (id, full_name, created_at, updated_at)
values ('c0000000-0000-0000-0000-0000000000f9', 'A personal contact', now(), now()),
       ('c0000000-0000-0000-0000-0000000000fa', 'A duplicate', now(), now());
insert into public.contact_follow_ups (id, contact_id, status, previous_status, notes, followed_up_at, created_at, updated_at)
values ('f0000000-0000-0000-0000-0000000000f9', 'c0000000-0000-0000-0000-0000000000f9', 'customer', 'pending', 'Private: signed the deal',
        now(), now(), now());
select pg_temp.must_fail($$update public.contact_follow_ups set status = 'lead'$$, 'rewriting a private follow-up');
-- Merging moves it to the other contact; deleting the contact deletes it; it never comes back.
update public.contact_follow_ups set contact_id = 'c0000000-0000-0000-0000-0000000000fa', updated_at = now();
update public.contact_follow_ups set deleted_at = now(), updated_at = now();
select pg_temp.must_fail($$update public.contact_follow_ups set deleted_at = null$$, 'restoring a deleted private follow-up');
select pg_temp.must_fail($$insert into public.contact_follow_ups (id, user_id, contact_id, status, followed_up_at, created_at, updated_at)
  values (gen_random_uuid(), 'user_2FUBBBBBBBBBBBBBBBBBBBBBBBB', 'c0000000-0000-0000-0000-0000000000f9', 'lead', now(), now(), now())$$,
  'private follow-up for someone else');
select pg_temp.as_user('user_2FUBBBBBBBBBBBBBBBBBBBBBBBB');
do $$ begin
  assert (select count(*) from public.contact_follow_ups) = 0, 'B cannot read A private follow-ups';
  assert (select count(*) from public.contacts where id = 'c0000000-0000-0000-0000-0000000000f9') = 0, 'B cannot read A contacts';
end $$;
update public.contact_follow_ups set notes = 'B was here';

-- ================================================== 6. removal ends access and invitations
select pg_temp.as_user('user_2FUAAAAAAAAAAAAAAAAAAAAAAAA');
insert into fu_tokens select 'c_last', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-0000000000f1', 24, 'Anil (owner)');
select pg_temp.as_user('user_2FUCCCCCCCCCCCCCCCCCCCCCCCC');
-- C is at the cap from earlier: revoking one of their own frees a slot.
select public.revoke_event_invitation((select id from public.event_invitations
  where created_by = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC' and revoked_at is null order by created_at limit 1));
insert into fu_tokens select 'c_own', token, invitation_id
  from public.create_event_invitation('e0000000-0000-0000-0000-0000000000f1', 24, 'Chitra');
select pg_temp.as_user('user_2FUAAAAAAAAAAAAAAAAAAAAAAAA');
select public.remove_event_member('e0000000-0000-0000-0000-0000000000f1', 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC');
do $$ begin
  assert (select count(*) from public.event_invitations
           where created_by = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC' and revoked_at is null) = 0, 'removed member invitations revoked';
  assert (select (x ->> 'memberCount')::int from jsonb_array_elements(public.my_event_overview()) x
           where x ->> 'eventId' = 'e0000000-0000-0000-0000-0000000000f1') = 2, 'member count drops';
  assert (select count(*) from public.event_contact_follow_ups where user_id = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 3,
    'the removed member''s records stay in the history';
  assert (select (m ->> 'followUps')::int from jsonb_array_elements(public.event_follow_up_overview('e0000000-0000-0000-0000-0000000000f1') -> 'members') m
           where m ->> 'userId' = 'user_2FUCCCCCCCCCCCCCCCCCCCCCCCC') = 3, 'former member still credited';
end $$;
select pg_temp.as_user('user_2FUCCCCCCCCCCCCCCCCCCCCCCCC');
do $$ begin
  assert (select count(*) from public.event_contact_follow_ups) = 0, 'removed member reads no follow-ups';
  assert (select count(*) from public.event_shared_contacts) = 0, 'removed member reads no cards';
end $$;
select pg_temp.must_fail($$select public.event_follow_up_overview('e0000000-0000-0000-0000-0000000000f1')$$, 'removed member reads stats');
select pg_temp.must_fail($$insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, followed_up_at, created_at, updated_at)
  values (gen_random_uuid(), 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f2', 'lead', now(), now(), now())$$,
  'removed member records a follow-up');
select pg_temp.must_fail($$select * from public.create_event_invitation('e0000000-0000-0000-0000-0000000000f1', 24, 'Chitra')$$,
                         'removed member invites');
-- Anyone holding the removed member's invitation can no longer use it.
select pg_temp.as_user('user_2FUDDDDDDDDDDDDDDDDDDDDDDDD');
do $$ begin
  assert public.get_event_invitation((select token from fu_tokens where name = 'c_own')) ->> 'status' = 'revoked',
    'removed member invitation shows revoked';
  assert public.get_public_event_invitation((select token from fu_tokens where name = 'c_own')) = '{"status":"revoked"}'::jsonb,
    'public page: removed member invitation revoked';
end $$;
select pg_temp.must_fail($$select public.accept_event_invitation((select token from fu_tokens where name = 'c_own'), 'D')$$,
                         'using a removed member invitation');
-- B leaves: B's own invitation (b1) stops working; the owner's still works.
select pg_temp.as_user('user_2FUBBBBBBBBBBBBBBBBBBBBBBBB');
select public.leave_event('e0000000-0000-0000-0000-0000000000f1');
select pg_temp.as_user('user_2FUDDDDDDDDDDDDDDDDDDDDDDDD');
select pg_temp.must_fail($$select public.accept_event_invitation((select token from fu_tokens where name = 'b1'), 'D')$$,
                         'using the invitation of a member who left');
select public.accept_event_invitation((select token from fu_tokens where name = 'c_last'), 'Dev');
do $$ begin
  assert public.is_event_member('e0000000-0000-0000-0000-0000000000f1'), 'owner invitation still works';
  assert (select count(*) from public.event_contact_follow_ups) = 5, 'a new member sees the full shared history';
end $$;

-- Follow-ups on a card removed from the event are refused.
select pg_temp.as_user('user_2FUAAAAAAAAAAAAAAAAAAAAAAAA');
select public.remove_shared_contact('5c000000-0000-0000-0000-0000000000f2');
select pg_temp.must_fail($$insert into public.event_contact_follow_ups (id, event_id, shared_contact_id, status, followed_up_at, created_at, updated_at)
  values (gen_random_uuid(), 'e0000000-0000-0000-0000-0000000000f1', '5c000000-0000-0000-0000-0000000000f2', 'lead', now(), now(), now())$$,
  'follow-up on a removed card');
do $$ begin
  assert (public.event_follow_up_overview('e0000000-0000-0000-0000-0000000000f1') -> 'totals' ->> 'cards')::int = 1, 'removed card leaves the stats';
end $$;

-- ======================================================= 7. anon gets nothing
reset role;
set role anon;
select pg_temp.must_fail($$select * from public.event_contact_follow_ups$$, 'anon reads shared follow-ups');
select pg_temp.must_fail($$select * from public.contact_follow_ups$$, 'anon reads private follow-ups');
select pg_temp.must_fail($$select * from public.follow_up_statuses$$, 'anon reads statuses');
select pg_temp.must_fail($$select public.event_follow_up_overview('e0000000-0000-0000-0000-0000000000f1')$$, 'anon reads stats');
select pg_temp.must_fail($$select public.my_event_overview()$$, 'anon lists events');
reset role;

-- Internal helpers are not callable by clients.
do $$ begin
  assert not has_function_privilege('authenticated', 'public.log_event_activity_ex(uuid, text, text, text, uuid, jsonb)', 'execute'),
    'activity writer not exposed';
  assert not has_function_privilege('authenticated', 'public.invitation_creator_active(uuid, text)', 'execute'),
    'helper not exposed';
  assert not has_table_privilege('authenticated', 'public.event_contact_follow_ups', 'delete'), 'no delete privilege';
  assert not has_table_privilege('authenticated', 'public.contact_follow_ups', 'delete'), 'no private delete privilege';
end $$;

select 'ALL FOLLOW-UP AND MEMBER INVITATION CHECKS PASSED' as result;
