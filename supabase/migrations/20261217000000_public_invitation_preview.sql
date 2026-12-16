-- Public preview of an event invitation, for the web invitation page
-- (https://<card-site>/invite/<token>) that people without the app open.
--
-- Only someone holding the 64-hex token (2 × 122 random bits, stored as a
-- SHA-256 hash) can call this usefully. It reveals the minimum a person needs
-- to decide whether to install the app and join: event name, dates, venue,
-- city and who invited them. It never returns the event id, description,
-- address, members, contacts or anything about other invitations, and only
-- a status for invitations that can no longer be used.
--
-- Joining still requires `accept_event_invitation`, which is only executable
-- by a signed-in (Clerk-verified) user and re-checks every rule.

create or replace function public.get_public_event_invitation(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  inv public.event_invitations%rowtype;
  ev public.networking_events%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into inv from public.event_invitations i
  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into ev from public.networking_events e where e.id = inv.event_id and e.deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  if inv.revoked_at is not null then
    return jsonb_build_object('status', 'revoked');
  end if;
  if inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  if inv.max_uses is not null and inv.use_count >= inv.max_uses then
    return jsonb_build_object('status', 'used_up');
  end if;

  return jsonb_build_object(
    'status', 'valid',
    'expiresAt', inv.expires_at,
    'singleUse', inv.max_uses = 1,
    'event', jsonb_build_object(
      'name', ev.name,
      'location', ev.location,
      'city', ev.city,
      'startsOn', ev.starts_on,
      'endsOn', ev.ends_on,
      'startTime', ev.start_time,
      'endTime', ev.end_time,
      'organizer', ev.organizer),
    'inviterName', public.member_display_name(ev.id, ev.user_id)
  );
end;
$$;

comment on function public.get_public_event_invitation(text) is
  'Minimal, token-gated invitation preview for the public web invitation page. Does not join.';

revoke all on function public.get_public_event_invitation(text) from public;
grant execute on function public.get_public_event_invitation(text) to anon, authenticated, service_role;
