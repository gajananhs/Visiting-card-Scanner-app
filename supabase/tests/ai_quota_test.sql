-- Checks for 20261208000100_ai_quota.sql. Run after rls_test.sql (it reuses its users):
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/supabase_stubs.sql -f supabase/migrations/20261208000000_init.sql \
--        -f supabase/migrations/20261208000100_ai_quota.sql -f supabase/tests/rls_test.sql -f supabase/tests/ai_quota_test.sql
\set ON_ERROR_STOP on

do $$ begin
  insert into auth.users (id, email) values ('33333333-3333-3333-3333-333333333333', 'quota@test.dev') on conflict do nothing;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);

do $$
declare ok boolean;
begin
  if not public.consume_ai_quota(2) then raise exception 'first request should be allowed'; end if;
  if not public.consume_ai_quota(2) then raise exception 'second request should be allowed'; end if;
  if public.consume_ai_quota(2) then raise exception 'third request should exceed a limit of 2'; end if;

  begin
    perform * from public.ai_usage;
    raise exception 'authenticated users must not read ai_usage directly';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.ai_usage (user_id, day, requests) values ('33333333-3333-3333-3333-333333333333', current_date + 1, 0);
    raise exception 'authenticated users must not write ai_usage directly';
  exception when insufficient_privilege then null;
  end;
end $$;

-- A different user has their own counter.
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if not public.consume_ai_quota(2) then raise exception 'other user should have a fresh quota'; end if;
end $$;

-- No user (anon) is never allowed.
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$ begin
  perform public.consume_ai_quota(100);
  raise exception 'anon must not be able to execute consume_ai_quota';
exception when insufficient_privilege then null;
end $$;
reset role;

select 'ALL AI QUOTA CHECKS PASSED' as result;
