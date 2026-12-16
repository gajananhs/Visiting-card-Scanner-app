import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';

import { mapSharedFollowUp } from '@/db/repositories/followUps';
import { getMeta, setMeta } from '@/db/repositories/meta';
import { mapSharedRow } from '@/db/repositories/sharedContacts';
import { currentFrom } from '@/features/followups/history';
import { followUpStatusMeta, rememberServerStatuses } from '@/features/followups/status';
import type { CurrentFollowUp, FollowUpRecord } from '@/features/followups/types';
import { formatDay } from '@/lib/dates';
import { supabase } from '@/services/supabase/client';
import { getCurrentUserId, useAuthStore } from '@/stores/authStore';

import { isInviteToken } from './invite';
import type {
  ActivityDetails,
  EventActivity,
  EventInvitation,
  EventMember,
  EventOverview,
  FollowUpOverview,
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

const inviteKey = (userId: string, eventId: string) => `event_invite:${userId}:${eventId}`;

interface StoredInvite {
  invitationId: string;
  token: string;
  expiresAt: string;
}

/**
 * Shows this user's open multi-use invitation for the event again instead of
 * creating another one, as long as it is still active on the server and valid
 * for at least another hour. The token itself is never stored on the server
 * (only its hash), so the phone keeps the one it created. Single-use
 * invitations are always new: each is meant for one person.
 */
export async function createOrReuseInvitation(
  eventId: string,
  opts: { expiresInHours: number; maxUses?: number | null; forceNew?: boolean },
  now: number = Date.now(),
): Promise<{ invitationId: string; token: string; expiresAt: string; reused: boolean }> {
  const uid = getCurrentUserId();
  const multiUse = !opts.maxUses;
  if (uid && multiUse && !opts.forceNew) {
    try {
      const raw = await getMeta(inviteKey(uid, eventId));
      const stored = raw ? (JSON.parse(raw) as StoredInvite) : null;
      if (stored && isInviteToken(stored.token) && Date.parse(stored.expiresAt) - now > 60 * 60 * 1000) {
        const live = (await listInvitations(eventId)).find((i) => i.id === stored.invitationId);
        if (live && invitationState(live, now) === 'active' && !live.maxUses) return { ...stored, reused: true };
      }
    } catch (e) {
      if (e instanceof SharedEventError && (e.offline || e.forbidden)) throw e;
      // a damaged cache entry: create a new invitation
    }
  }
  const created = await createInvitation(eventId, { expiresInHours: opts.expiresInHours, maxUses: opts.maxUses });
  if (uid && multiUse) {
    await setMeta(
      inviteKey(uid, eventId),
      JSON.stringify({ invitationId: created.invitationId, token: created.token, expiresAt: created.expiresAt }),
    ).catch(() => undefined);
  }
  return { ...created, reused: false };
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
    .select('id, created_by, expires_at, revoked_at, max_uses, use_count, created_at')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });
  if (error) fail(error);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    createdBy: (r.created_by as string) ?? '',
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
    .select('user_id, role, status, display_name, joined_at, invited_by')
    .eq('event_id', eventId)
    .order('joined_at', { ascending: true });
  if (error) fail(error);
  return (data ?? []).map((r) => ({
    userId: r.user_id as string,
    role: r.role as EventMember['role'],
    status: r.status as EventMember['status'],
    displayName: (r.display_name as string) || 'Member',
    joinedAt: r.joined_at as string,
    invitedBy: (r.invited_by as string | null) ?? null,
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
    .select('id, kind, user_id, actor_name, subject_name, shared_contact_id, created_at, details')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  if (error) fail(error);
  return (data ?? []).map((r) => mapActivity(r as ActivityRow));
}

interface ActivityRow {
  id: number | string;
  kind: string;
  user_id: string | null;
  actor_name: string | null;
  subject_name: string | null;
  shared_contact_id?: string | null;
  created_at: string;
  details?: unknown;
}

function mapActivity(r: ActivityRow): EventActivity {
  const d = r.details && typeof r.details === 'object' && !Array.isArray(r.details) ? (r.details as Record<string, unknown>) : {};
  const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : undefined);
  const details: ActivityDetails = {
    status: str('status'),
    previousStatus: str('previousStatus'),
    statusLabel: str('statusLabel'),
    nextFollowUpAt: str('nextFollowUpAt'),
    company: str('company'),
    invitedBy: str('invitedBy'),
    invitedById: str('invitedById'),
    singleUse: typeof d.singleUse === 'boolean' ? d.singleUse : undefined,
  };
  return {
    id: Number(r.id),
    kind: r.kind,
    userId: r.user_id ?? null,
    actorName: r.actor_name || 'Someone',
    subjectName: r.subject_name ?? '',
    sharedContactId: r.shared_contact_id ?? null,
    createdAt: r.created_at,
    details,
  };
}

/**
 * One line for the feed, e.g. "Kelvin scanned a new business card",
 * "Rahul joined the event · invited by Kelvin", "Amit followed up with ABC
 * Technologies". `you` replaces the actor's name for the signed-in user.
 */
export function describeActivity(a: EventActivity, opts: { myId?: string | null } = {}): string {
  const who = opts.myId && a.userId === opts.myId ? 'You' : a.actorName || 'Someone';
  const subject = a.subjectName || 'a contact';
  const company = a.details.company && a.details.company !== a.subjectName ? ` (${a.details.company})` : '';
  const statusLabel = a.details.status ? followUpStatusMeta(a.details.status).label : a.details.statusLabel ?? '';
  switch (a.kind) {
    case 'event_shared':
      return `${who} started collaborating on this event`;
    case 'event_updated':
      return `${who} updated the event details`;
    case 'invitation_created':
      return `${who} created an invitation link`;
    case 'invitation_revoked':
      return `${who} revoked an invitation`;
    case 'member_joined': {
      const inviter = a.details.invitedById && opts.myId && a.details.invitedById === opts.myId ? 'you' : a.details.invitedBy || a.subjectName;
      return inviter ? `${who} joined the event · invited by ${inviter}` : `${who} joined the event`;
    }
    case 'member_removed':
      return `${who} removed ${a.subjectName || 'a member'}`;
    case 'member_left':
      return `${who} left the event`;
    case 'contact_scanned':
      return `${who} scanned a new business card: ${subject}${company}`;
    case 'contact_shared':
      return `${who} shared ${subject}${company}`;
    case 'contact_updated':
      return `${who} updated ${subject}`;
    case 'contact_removed':
      return `${who} removed ${subject}`;
    case 'follow_up_recorded':
      return `${who} followed up with ${subject}${statusLabel ? ` · ${statusLabel}` : ''}`;
    case 'follow_up_status_changed':
      return `${who} changed ${subject} to ${statusLabel || 'a new status'}`;
    case 'lead_converted':
      return `${who} converted ${subject} into a lead`;
    case 'customer_converted':
      return `${who} converted ${subject} into a customer`;
    case 'follow_up_scheduled':
      return a.details.nextFollowUpAt
        ? `${who} scheduled a follow-up with ${subject} for ${formatDay(a.details.nextFollowUpAt)}`
        : `${who} scheduled a follow-up with ${subject}`;
    default:
      return `${who} updated the event`;
  }
}

/* --------------------------------- follow-ups -------------------------------- */

interface FollowUpRow {
  id: string;
  user_id: string | null;
  event_id: string;
  shared_contact_id: string;
  actor_name: string;
  status: string;
  previous_status: string | null;
  notes: string;
  followed_up_at: string;
  next_follow_up_at: string | null;
  recorded_at: string | null;
  created_at: string;
}

/** Every member's follow-ups on one shared card (RLS: members only). */
export async function listSharedFollowUps(sharedContactId: string): Promise<FollowUpRecord[]> {
  if (!isUuid(sharedContactId)) return [];
  const { data, error } = await client()
    .from('event_contact_follow_ups')
    .select('id, user_id, event_id, shared_contact_id, actor_name, status, previous_status, notes, followed_up_at, next_follow_up_at, recorded_at, created_at')
    .eq('shared_contact_id', sharedContactId)
    .is('deleted_at', null)
    .order('followed_up_at', { ascending: false })
    .order('recorded_at', { ascending: false })
    .limit(500);
  if (error) fail(error);
  return ((data ?? []) as FollowUpRow[]).map(mapSharedFollowUp);
}

/** Current team status of several shared cards (the user's own shares, from the contact screen). */
export async function latestTeamFollowUps(sharedContactIds: string[]): Promise<Map<string, CurrentFollowUp>> {
  const ids = sharedContactIds.filter(isUuid);
  const out = new Map<string, CurrentFollowUp>();
  if (!ids.length) return out;
  const { data, error } = await client()
    .from('event_contact_follow_ups')
    .select('id, user_id, event_id, shared_contact_id, actor_name, status, previous_status, notes, followed_up_at, next_follow_up_at, recorded_at, created_at')
    .in('shared_contact_id', ids.slice(0, 100))
    .is('deleted_at', null)
    .limit(2000);
  if (error) fail(error);
  const by = new Map<string, FollowUpRecord[]>();
  for (const r of ((data ?? []) as FollowUpRow[]).map(mapSharedFollowUp)) {
    by.set(r.subjectId, [...(by.get(r.subjectId) ?? []), r]);
  }
  for (const [id, records] of by) out.set(id, currentFrom(records));
  return out;
}

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

export function mapOverview(raw: unknown): FollowUpOverview {
  const o = (raw ?? {}) as Record<string, any>;
  const totals = o.totals ?? {};
  const byStatus: Record<string, number> = {};
  for (const [k, v] of Object.entries((totals.byStatus ?? {}) as Record<string, unknown>)) byStatus[k] = num(v);
  const statuses = Array.isArray(o.statuses)
    ? o.statuses.map((s: Record<string, unknown>) => ({
        key: String(s.key ?? ''),
        label: String(s.label ?? ''),
        category: String(s.category ?? 'active'),
        isConversion: !!s.isConversion,
      }))
    : [];
  rememberServerStatuses(statuses);
  return {
    totals: {
      cards: num(totals.cards),
      followedUp: num(totals.followedUp),
      followUps: num(totals.followUps),
      overdue: num(totals.overdue),
      byStatus,
    },
    statuses,
    members: (Array.isArray(o.members) ? o.members : []).map((m: Record<string, unknown>) => ({
      userId: String(m.userId ?? ''),
      name: String(m.name ?? '') || 'Member',
      role: m.role === 'owner' ? 'owner' : 'member',
      status: m.status === 'removed' || m.status === 'left' ? m.status : 'active',
      cardsScanned: num(m.cardsScanned),
      followUps: num(m.followUps),
      conversions: num(m.conversions),
    })),
    contacts: (Array.isArray(o.contacts) ? o.contacts : []).map((c: Record<string, unknown>) => ({
      id: String(c.id ?? ''),
      status: String(c.status ?? 'pending'),
      lastFollowUpAt: (c.lastFollowUpAt as string | null) ?? null,
      nextFollowUpAt: (c.nextFollowUpAt as string | null) ?? null,
      lastActorName: String(c.lastActorName ?? ''),
      records: num(c.records),
    })),
    generatedAt: String(o.generatedAt ?? new Date().toISOString()),
  };
}

/** Follow-up statistics for one event (members only; computed by the server from the records). */
export async function fetchFollowUpOverview(eventId: string): Promise<FollowUpOverview> {
  if (!isUuid(eventId)) throw new SharedEventError('Unknown event.');
  const { data, error } = await client().rpc('event_follow_up_overview', { p_event_id: eventId });
  if (error) fail(error);
  return mapOverview(data);
}

/* ------------------------------- home overview ------------------------------- */

const overviewKey = (userId: string) => `event_overview:${userId}`;

function mapEventOverview(raw: Record<string, unknown>): EventOverview {
  const last = raw.lastActivity && typeof raw.lastActivity === 'object' ? (raw.lastActivity as Record<string, unknown>) : null;
  return {
    eventId: String(raw.eventId ?? ''),
    name: String(raw.name ?? ''),
    location: String(raw.location ?? ''),
    city: String(raw.city ?? ''),
    startsOn: (raw.startsOn as string | null) ?? null,
    endsOn: (raw.endsOn as string | null) ?? null,
    startTime: String(raw.startTime ?? ''),
    endTime: String(raw.endTime ?? ''),
    role: raw.role === 'owner' ? 'owner' : 'member',
    ownerName: String(raw.ownerName ?? ''),
    memberCount: num(raw.memberCount),
    contactCount: num(raw.contactCount),
    followedUpCount: num(raw.followedUpCount),
    lastActivity: last
      ? mapActivity({
          id: 0,
          kind: String(last.kind ?? ''),
          user_id: (last.userId as string | null) ?? null,
          actor_name: (last.actorName as string | null) ?? '',
          subject_name: (last.subjectName as string | null) ?? '',
          created_at: String(last.createdAt ?? ''),
          details: last.details,
        })
      : null,
    joinedAt: String(raw.joinedAt ?? ''),
  };
}

/** Last known home overview for this account (offline). */
export async function cachedEventOverview(): Promise<EventOverview[]> {
  const uid = getCurrentUserId();
  if (!uid) return [];
  try {
    const raw = await getMeta(overviewKey(uid));
    return raw ? (JSON.parse(raw) as EventOverview[]) : [];
  } catch {
    return [];
  }
}

/** Events the user is in, newest activity first, with counts; refreshes the cache. */
export async function fetchEventOverview(): Promise<EventOverview[]> {
  const uid = getCurrentUserId();
  const { data, error } = await client().rpc('my_event_overview');
  if (error) fail(error);
  const list = (Array.isArray(data) ? data : []).map((r) => mapEventOverview(r as Record<string, unknown>));
  if (uid) await setMeta(overviewKey(uid), JSON.stringify(list));
  return list;
}
