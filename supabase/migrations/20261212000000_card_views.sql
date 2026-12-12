-- Card view analytics.
--
-- Every public card open goes through get_public_card(). It now records a
-- de-duplicated view row so owners can see totals and recent activity per day.
--
-- Privacy:
--   * No IP address, user agent, location or account id is stored. A visitor is
--     a hash of (daily random salt, card id, visitor token or network address).
--     Salts are deleted after two days, so a stored hash cannot be linked to a
--     person, to the same visitor on another day, or to another card.
--   * Anonymous visitors can record views (through the RPC only) but cannot read
--     any analytics. Owners read aggregated counts through card_view_stats().
--
-- Abuse controls:
--   * One counted view per visitor, card and day (refreshes do not count).
--   * At most 20 new visitors per network address, card and day, and 5000
--     counted views per card and day.
--   * Known crawler / link-preview user agents and the card's owner are not counted.
--
-- Non-destructive: adds two tables and two functions, and replaces
-- get_public_card(text) with get_public_card(text, text default null), which
-- accepts the same {p_slug} calls and returns exactly the same public fields.

-- ------------------------------------------------------------------ tables --

create table public.card_views (
  id bigint generated always as identity primary key,
  card_id uuid not null references public.digital_cards (id) on delete cascade,
  user_id text not null check (user_id ~ '^user_[A-Za-z0-9]+$'),
  day date not null default (now() at time zone 'utc')::date,
  viewed_at timestamptz not null default now(),
  source text not null default 'web' check (source in ('web', 'app')),
  visitor_hash text not null check (visitor_hash ~ '^[0-9a-f]{64}$'),
  net_hash text not null check (net_hash ~ '^[0-9a-f]{64}$')
);

create unique index card_views_visitor_day_uidx on public.card_views (card_id, day, visitor_hash);
create index card_views_net_day_idx on public.card_views (card_id, day, net_hash);
create index card_views_user_day_idx on public.card_views (user_id, day);

alter table public.card_views enable row level security;

-- Owners may read their own rows (defence in depth; the app uses the stats RPC).
-- No insert / update / delete policy: rows are written only by get_public_card().
create policy card_views_owner_select on public.card_views
  for select to authenticated
  using (user_id = (select public.requesting_user_id()));

revoke all on public.card_views from public, anon, authenticated;
grant select (id, card_id, user_id, day, viewed_at, source) on public.card_views to authenticated;
grant all on public.card_views to service_role;

-- Daily random salts. No policy and no client grant: only definer functions use it.
create table public.card_view_salts (
  day date primary key,
  salt text not null
);
alter table public.card_view_salts enable row level security;
revoke all on public.card_view_salts from public, anon, authenticated;
grant all on public.card_view_salts to service_role;

-- ------------------------------------------------------- owner trigger fix --

-- get_public_card() (definer) bumps view_count on someone else's card. When the
-- viewer is signed in, enforce_owner() used to reject that update, so opening
-- another user's card in the app failed. Let through exactly one case: an update
-- of digital_cards that changes nothing but the view counter.
create or replace function public.enforce_owner()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed';
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'digital_cards'
     and (to_jsonb(new) - 'view_count' - 'server_updated_at') = (to_jsonb(old) - 'view_count' - 'server_updated_at') then
    return new;
  end if;
  -- Any request carrying a subject (signed-in user) must own the row. Requests
  -- without one are the service role / SQL editor, where RLS does not apply.
  if (auth.jwt() ->> 'sub') is not null and new.user_id is distinct from public.requesting_user_id() then
    raise exception 'user_id must match the authenticated user';
  end if;
  return new;
end;
$$;

-- -------------------------------------------------------- public card RPC --

drop function if exists public.get_public_card(text);

create or replace function public.get_public_card(p_slug text, p_visitor text default null)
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
  headers jsonb;
  ua text;
  net text;
  viewer text;
  today date := (now() at time zone 'utc')::date;
  day_salt text;
  v_hash text;
  n_hash text;
  inserted int;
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

  -- ---- view counting (never fails the read)
  begin
    viewer := public.requesting_user_id();
    headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
    ua := lower(coalesce(headers ->> 'user-agent', ''));
    net := coalesce(
      nullif(headers ->> 'cf-connecting-ip', ''),
      nullif(trim(split_part(coalesce(headers ->> 'x-forwarded-for', ''), ',', 1)), ''),
      nullif(headers ->> 'x-real-ip', ''),
      'unknown'
    );

    if (viewer is null or viewer <> card.user_id)
       and ua !~ '(bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|headless|lighthouse|curl|wget|python-requests)'
    then
      insert into public.card_view_salts (day, salt)
      values (today, encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex'))
      on conflict (day) do nothing;
      select salt into day_salt from public.card_view_salts where day = today;
      delete from public.card_view_salts where day < today - 1;

      n_hash := encode(sha256(convert_to(day_salt || ':' || card.id::text || ':net:' || net, 'UTF8')), 'hex');
      v_hash := encode(sha256(convert_to(
        day_salt || ':' || card.id::text || ':' ||
        case
          when viewer is not null then 'user:' || viewer
          when p_visitor ~ '^[A-Za-z0-9_-]{16,64}$' then 'visitor:' || p_visitor
          else 'net:' || net || ':' || ua
        end, 'UTF8')), 'hex');

      if (select count(*) from public.card_views
          where card_id = card.id and day = today and net_hash = n_hash) < 20
         and (select count(*) from public.card_views
              where card_id = card.id and day = today) < 5000
      then
        insert into public.card_views (card_id, user_id, day, source, visitor_hash, net_hash)
        values (card.id, card.user_id, today,
                case when viewer is not null then 'app' else 'web' end, v_hash, n_hash)
        on conflict (card_id, day, visitor_hash) do nothing;
        get diagnostics inserted = row_count;
        if inserted > 0 then
          update public.digital_cards set view_count = view_count + 1 where id = card.id;
        end if;
      end if;
    end if;
  exception when others then
    -- Analytics must never break the public page.
    null;
  end;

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

revoke all on function public.get_public_card(text, text) from public;
grant execute on function public.get_public_card(text, text) to anon, authenticated;

-- ------------------------------------------------------------ owner stats --

-- Views per card per day for the caller's own cards, for the last p_days days
-- (1..366, UTC days). Anonymous callers get nothing.
create or replace function public.card_view_stats(p_days integer default 30)
returns table (card_id uuid, day date, views integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.card_id, v.day, count(*)::integer
  from public.card_views v
  where v.user_id = (select public.requesting_user_id())
    and v.day > (now() at time zone 'utc')::date - least(greatest(coalesce(p_days, 30), 1), 366)
  group by v.card_id, v.day
  order by v.day;
$$;

revoke all on function public.card_view_stats(integer) from public, anon;
grant execute on function public.card_view_stats(integer) to authenticated;
