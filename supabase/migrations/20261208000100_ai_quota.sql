-- Daily request quota for the optional ai-assistant Edge Function.
--
-- Clients cannot read or write ai_usage directly (RLS on, no policies). The
-- function calls consume_ai_quota() as the signed-in user; it counts the
-- request and reports whether the user is still within the limit the server
-- chose. Calling it directly only uses up the caller's own quota.

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  requests integer not null default 0 check (requests >= 0),
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;
revoke all on table public.ai_usage from anon, authenticated;

create or replace function public.consume_ai_quota(p_daily_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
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

-- Supabase grants EXECUTE on new functions to anon by default; take it away explicitly.
revoke all on function public.consume_ai_quota(integer) from public, anon;
grant execute on function public.consume_ai_quota(integer) to authenticated;
