import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';

import { getMeta, setMeta } from '@/db/repositories/meta';
import { mapSharedRow } from '@/db/repositories/sharedContacts';
import { supabase } from '@/services/supabase/client';
import { getCurrentUserId, useAuthStore } from '@/stores/authStore';

import { isInviteToken } from './invite';
import type {
  EventActivity,
  EventInvitation,
  EventMember,
  InvitationPreview,
  PublicInvitationPreview,
  SharedContact,
  SharedEventSummary,
} from './types';

/**
 * Server side of collaborative events. Everything here needs a connection;
 * membership is decided by the server (RLS and SECURITY DEFINER functions), so
 * nothing the app sends can grant access. The list of the user's shared events
 * is cached per account so the Events tab and the scan flow still know about
 * joined events offline.
 */

export class SharedEventError extends Error {
  constructor(
    message: string,
    /** True when the server refused because the user has no access (not a member, removed, not the owner). */
    readonly forbidden = false,
    readonly offline = false,
  ) {
    super(message);
    this.name = 'SharedEventError';
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string | null | undefined): v is string => !!v && UUID_RE.test(v);

function client(): SupabaseClient {
  if (!supabase) throw new SharedEventError('Shared events need cloud sync, which is not set up in this build.');
  return supabase;
}

function fail(error: PostgrestError | Error | { message?: string; code?: string }): never {
  const message = (error as { message?: string }).message ?? 'Something went wrong.';
  const code = (error as { code?: string }).code ?? '';
  if (/network request failed|failed to fetch|fetch failed|network|timed? ?out/i.test(message)) {
    throw new SharedEventError('No connection. Check your internet and try again.', false, true);
  }
  // Our functions raise readable messages; PostgREST adds codes for RLS refusals.
  const forbidden = code === '42501' || /permission denied|row-level security/i.test(message);
  const readable = /^(permission denied|new row violates)/i.test(message)
    ? "You don't have access to this event."
    : message;
  throw new SharedEventError(readable, forbidden);
}

const displayNameNow = () => useAuthStore.getState().user?.fullName?.trim() || 'Event Card Scanner user';

/* ---------------------------------- events --------------------------------- */

interface SummaryRow {
  event_id: string;
  name: string;
  location: string;
  city: string;
  address: string;
  description: string;
  organizer: string;
  starts_on: string | null;
  ends_on: string | null;
  start_time: string;
  end_time: string;
  role: 'owner' | 'member';
  owner_id: string;
  owner_name: string;
  member_count: number | string;
  contact_count: number | string;
  joined_at: string;
  last_activity_at: string | null;
}

export function mapSummary(r: SummaryRow): SharedEventSummary {
  return {
    eventId: r.event_id,
    name: r.name,
    location: r.location ?? '',
    city: r.city ?? '',
    address: r.address ?? '',
    description: r.description ?? '',
    organizer: r.organizer ?? '',
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    startTime: r.start_time ?? '',
    endTime: r.end_time ?? '',
    role: r.role,
    ownerId: r.owner_id,
    ownerName: r.owner_name ?? '',
    memberCount: Number(r.member_count) || 0,
    contactCount: Number(r.contact_count) || 0,
    joinedAt: r.joined_at,
    lastActivityAt: r.last_activity_at,
  };
}

const cacheKey = (userId: string) => `shared_events:${userId}`;

/** Last known list for this account (offline use). */
export async function cachedSharedEvents(): Promise<SharedEventSummary[]> {
  const uid = getCurrentUserId();
  if (!uid) return [];
  try {
    const raw = await getMeta(cacheKey(uid));
    return raw ? (JSON.parse(raw) as SharedEventSummary[]) : [];
  } catch {
    return [];
  }
}

/** Events the user owns (shared) or joined, fresh from the server; refreshes the cache. */
export async function fetchSharedEvents(): Promise<SharedEventSummary[]> {
  const uid = getCurrentUserId();
  const { data, error } = await client().rpc('my_shared_events');
  if (error) fail(error);
  const list = ((data ?? []) as SummaryRow[]).map(mapSummary);
  if (uid) await setMeta(cacheKey(uid), JSON.stringify(list));
  return list;
}

export async function fetchSharedEvent(eventId: string): Promise<SharedEventSummary | null> {
  const list = await fetchSharedEvents();
  return list.find((e) => e.eventId === eventId) ?? null;
}

/* -------------------------------- invitations ------------------------------- */

export async function createInvitation(
  eventId: string,
  opts: { expiresInHours: number; maxUses?: number | null },
): Promise<{ invitationId: string; token: string; expiresAt: string }> {
  if (!isUuid(eventId)) throw new SharedEventError('Unknown event.');
  const { data, error } = await client().rpc('create_event_invitation', {
    p_event_id: eventId,
    p_expires_in_hours: opts.expiresInHours,
    p_display_name: displayNameNow(),
    p_max_uses: opts.maxUses ?? null,
  });
  if (error) fail(error);
  const row = (Array.isArray(data) ? data[0] : data) as { invitation_id: string; token: string; expires_at: string } | null;
  if (!row || !isInviteToken(row.token)) throw new SharedEventError('The server did not return an invitation.');
  return { invitationId: row.invitation_id, token: row.token, expiresAt: row.expires_at };
}

export async function previewInvitation(token: string): Promise<InvitationPreview> {
  if (!isInviteToken(token)) return { status: 'invalid' };
  const { data, error } = await client().rpc('get_event_invitation', { p_token: token });
  if (error) fail(error);
  return (data ?? { status: 'invalid' }) as InvitationPreview;
}

/**
 * Token-gated public preview (name, dates, venue, inviter), the same the web
 * invitation page shows. Works before sign-in; never joins.
 */
export async function publicInvitationPreview(token: string): Promise<PublicInvitationPreview> {
  if (!isInviteToken(token)) return { status: 'invalid' };
  const { data, error } = await client().rpc('get_public_event_invitation', { p_token: token });
  if (error) fail(error);
  return (data ?? { status: 'invalid' }) as PublicInvitationPreview;
}

/**
 * Joins the event. Called from an explicit "Accept" tap, or after sign-in for
 * an invitation the person started on the web invitation page (which says that
 * installing and signing in joins them). The server re-checks everything.
 */
export async function acceptInvitation(token: string): Promise<string> {
  if (!isInviteToken(token)) throw new SharedEventError('This invitation is not valid.');
  const { data, error } = await client().rpc('accept_event_invitation', { p_token: token, p_display_name: displayNameNow() });
  if (error) fail(error);
  await fetchSharedEvents().catch(() => undefined);
  return data as string;
}

export async function listInvitations(eventId: string): Promise<EventInvitation[]> {
  const { data, error } = await client()
    .from('event_invitations')
    .select('id, expires_at, revoked_at, max_uses, use_count, created_at')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });
  if (error) fail(error);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    expiresAt: r.expires_at as string,
    revokedAt: (r.revoked_at as string | null) ?? null,
    maxUses: (r.max_uses as number | null) ?? null,
    useCount: Number(r.use_count) || 0,
    createdAt: r.created_at as string,
  }));
}

export async function revokeInvitation(invitationId: string): Promise<void> {
  const { error } = await client().rpc('revoke_event_invitation', { p_invitation_id: invitationId });
  if (error) fail(error);
}

export function invitationState(inv: EventInvitation, now = Date.now()): 'active' | 'revoked' | 'expired' | 'used' {
  if (inv.revokedAt) return 'revoked';
  if (Date.parse(inv.expiresAt) <= now) return 'expired';
  if (inv.maxUses !== null && inv.useCount >= inv.maxUses) return 'used';
  return 'active';
}

/* ---------------------------------- members --------------------------------- */

/** Everyone who is or was in the event (names are needed for cards shared by former members). */
export async function listMembers(eventId: string): Promise<EventMember[]> {
  const { data, error } = await client()
    .from('event_members')
    .select('user_id, role, status, display_name, joined_at')
    .eq('event_id', eventId)
    .order('joined_at', { ascending: true });
  if (error) fail(error);
  return (data ?? []).map((r) => ({
    userId: r.user_id as string,
    role: r.role as EventMember['role'],
    status: r.status as EventMember['status'],
    displayName: (r.display_name as string) || 'Member',
    joinedAt: r.joined_at as string,
  }));
}

/** The caller's own membership status (readable even after removal). */
export async function myMembershipStatus(eventId: string): Promise<EventMember['status'] | null> {
  const uid = getCurrentUserId();
  if (!uid) return null;
  const { data, error } = await client()
    .from('event_members')
    .select('status')
    .eq('event_id', eventId)
    .eq('user_id', uid)
    .maybeSingle();
  if (error) fail(error);
  return (data?.status as EventMember['status'] | undefined) ?? null;
}

export async function removeMember(eventId: string, userId: string): Promise<void> {
  const { error } = await client().rpc('remove_event_member', { p_event_id: eventId, p_user_id: userId });
  if (error) fail(error);
}

export async function leaveEvent(eventId: string): Promise<void> {
  const { error } = await client().rpc('leave_event', { p_event_id: eventId });
  if (error) fail(error);
  await fetchSharedEvents().catch(() => undefined);
}

/* ------------------------------ shared contacts ----------------------------- */

export async function listSharedContacts(eventId: string): Promise<SharedContact[]> {
  const { data, error } = await client()
    .from('event_shared_contacts')
    .select('*')
    .eq('event_id', eventId)
    .is('deleted_at', null)
    .order('scanned_at', { ascending: false })
    .limit(2000);
  if (error) fail(error);
  return (data ?? []).map((r) =>
    mapSharedRow({
      ...r,
      phones: JSON.stringify(r.phones ?? []),
      emails: JSON.stringify(r.emails ?? []),
      websites: JSON.stringify(r.websites ?? []),
      card_image_local_uri: null,
    } as never),
  );
}

export async function getSharedContact(id: string): Promise<SharedContact | null> {
  const { data, error } = await client().from('event_shared_contacts').select('*').eq('id', id).maybeSingle();
  if (error) fail(error);
  if (!data) return null;
  return mapSharedRow({
    ...data,
    phones: JSON.stringify(data.phones ?? []),
    emails: JSON.stringify(data.emails ?? []),
    websites: JSON.stringify(data.websites ?? []),
    card_image_local_uri: null,
  } as never);
}

/** Owner moderation (or the scanner): removes the card from the event for everyone. */
export async function removeSharedContact(id: string): Promise<void> {
  const { error } = await client().rpc('remove_shared_contact', { p_id: id });
  if (error) fail(error);
}

/** Short-lived URL for a shared card's image; the storage policy checks membership. */
export async function cardImageUrl(path: string): Promise<string | null> {
  const { data, error } = await client().storage.from('card-images').createSignedUrl(path, 60 * 60);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/* ---------------------------------- activity -------------------------------- */

export async function listActivity(eventId: string, limit = 100): Promise<EventActivity[]> {
  const { data, error } = await client()
    .from('event_activity')
    .select('id, kind, user_id, actor_name, subject_name, shared_contact_id, created_at')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) fail(error);
  return (data ?? []).map((r) => ({
    id: Number(r.id),
    kind: r.kind as EventActivity['kind'],
    userId: (r.user_id as string | null) ?? null,
    actorName: (r.actor_name as string) || 'Someone',
    subjectName: (r.subject_name as string) ?? '',
    sharedContactId: (r.shared_contact_id as string | null) ?? null,
    createdAt: r.created_at as string,
  }));
}

export function describeActivity(a: EventActivity): string {
  const who = a.actorName || 'Someone';
  switch (a.kind) {
    case 'event_shared':
      return `${who} started collaborating on this event`;
    case 'event_updated':
      return `${who} updated the event details`;
    case 'invitation_created':
      return `${who} created an invitation`;
    case 'invitation_revoked':
      return `${who} revoked an invitation`;
    case 'member_joined':
      return `${who} joined the event`;
    case 'member_removed':
      return `${who} removed ${a.subjectName || 'a member'}`;
    case 'member_left':
      return `${who} left the event`;
    case 'contact_shared':
      return `${who} shared ${a.subjectName || 'a contact'}`;
    case 'contact_updated':
      return `${who} updated ${a.subjectName || 'a contact'}`;
    case 'contact_removed':
      return `${who} removed ${a.subjectName || 'a contact'}`;
    default:
      return who;
  }
}
