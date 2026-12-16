import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { followUpsRepo } from '@/db';
import { subscribeToChanges } from '@/db/events';
import { listOwnShared, pendingSharedIds } from '@/db/repositories/sharedContacts';
import { currentFrom } from '@/features/followups/history';
import { NO_FOLLOW_UP, type CurrentFollowUp, type FollowUpRecord } from '@/features/followups/types';
import { useAuthStore } from '@/stores/authStore';

import {
  cachedEventOverview,
  cachedSharedEvents,
  fetchEventOverview,
  fetchFollowUpOverview,
  fetchSharedEvents,
  listActivity,
  listInvitations,
  listMembers,
  listSharedContacts,
  myMembershipStatus,
  SharedEventError,
} from './api';
import { mergeSharedLists, type SharedContactItem } from './merge';
import type {
  EventActivity,
  EventInvitation,
  EventMember,
  EventOverview,
  FollowUpOverview,
  SharedContact,
  SharedEventSummary,
} from './types';
import { useActivityFeed, useEventRealtime, type RealtimeTopic } from './useEventRealtime';

/** The user's shared/joined events: cached list first, refreshed whenever the screen gains focus. */
export function useSharedEvents() {
  const [events, setEvents] = useState<SharedEventSummary[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const userId = useAuthStore((s) => s.user?.id ?? null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setEvents(await fetchSharedEvents());
      setOffline(false);
    } catch (e) {
      setOffline(e instanceof SharedEventError ? e.offline : true);
      setEvents((prev) => prev ?? []);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void cachedSharedEvents().then((list) => {
      if (alive) setEvents((prev) => prev ?? list);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return { events: events ?? [], loaded: events !== null, offline, refreshing, refresh };
}

export type AccessState = 'loading' | 'ok' | 'offline' | 'no-access';

export interface SharedEventData {
  access: AccessState;
  summary: SharedEventSummary | null;
  /** Active members. */
  members: EventMember[];
  /** Display name by Clerk user id, including former members (for "scanned by"). */
  names: Map<string, string>;
  contacts: SharedContactItem[];
  activity: EventActivity[];
  /** The owner sees every invitation; a member sees the ones they created. */
  invitations: EventInvitation[];
  /** Follow-up statistics from the server; null until loaded (or offline). */
  followUps: FollowUpOverview | null;
  /** This user's follow-ups not uploaded yet (counted in `statusOf` right away). */
  pendingFollowUps: FollowUpRecord[];
  /** Current team follow-up status of a shared card, including pending local records. */
  statusOf: (sharedContactId: string) => CurrentFollowUp;
  refreshing: boolean;
  refresh: () => Promise<void>;
}

/**
 * Everything the event team screens show, kept live: server data refreshed by
 * Realtime, merged with cards this phone shared that are not uploaded yet.
 * When the server says the user is no longer a member, all shared data is
 * dropped from the screen at once (`no-access`).
 */
export function useSharedEventData(eventId: string): SharedEventData {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const [access, setAccess] = useState<AccessState>('loading');
  const [summary, setSummary] = useState<SharedEventSummary | null>(null);
  const [members, setMembers] = useState<EventMember[]>([]);
  const [serverContacts, setServerContacts] = useState<SharedContact[]>([]);
  const [local, setLocal] = useState<{ rows: SharedContact[]; pending: Set<string> }>({ rows: [], pending: new Set() });
  const [activity, setActivity] = useState<EventActivity[]>([]);
  const [invitations, setInvitations] = useState<EventInvitation[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpOverview | null>(null);
  const [pendingFollowUps, setPendingFollowUps] = useState<FollowUpRecord[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const isOwner = useRef(false);

  const clearShared = useCallback(() => {
    setSummary(null);
    setMembers([]);
    setServerContacts([]);
    setActivity([]);
    setInvitations([]);
    setFollowUps(null);
  }, []);

  const handleError = useCallback(
    (e: unknown) => {
      if (e instanceof SharedEventError && e.offline) {
        setAccess((a) => (a === 'ok' ? 'ok' : 'offline'));
        return;
      }
      if (e instanceof SharedEventError && e.forbidden) {
        clearShared();
        setAccess('no-access');
      }
    },
    [clearShared],
  );

  const loadLocal = useCallback(async () => {
    const [rows, pending, pendingFu] = await Promise.all([
      listOwnShared(eventId),
      pendingSharedIds(),
      followUpsRepo.pendingSharedFollowUps(eventId),
    ]);
    setLocal({ rows, pending });
    setPendingFollowUps(pendingFu);
  }, [eventId]);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const list = await fetchSharedEvents();
      const found = list.find((e) => e.eventId === eventId) ?? null;
      if (!found) {
        clearShared();
        setAccess('no-access');
        return;
      }
      isOwner.current = found.role === 'owner';
      const [m, c, a, inv, fu] = await Promise.all([
        listMembers(eventId),
        listSharedContacts(eventId),
        listActivity(eventId),
        // Row-level security returns the owner every invitation, a member their own.
        listInvitations(eventId),
        fetchFollowUpOverview(eventId),
      ]);
      setSummary(found);
      setMembers(m);
      setServerContacts(c);
      setActivity(a);
      setInvitations(inv);
      setFollowUps(fu);
      setAccess('ok');
    } catch (e) {
      handleError(e);
      if (!(e instanceof SharedEventError)) setAccess((s) => (s === 'loading' ? 'offline' : s));
      // Offline: fall back to the cached summary so the user can still scan.
      if (e instanceof SharedEventError && e.offline) {
        const cached = (await cachedSharedEvents()).find((x) => x.eventId === eventId) ?? null;
        setSummary((s) => s ?? cached);
        if (!cached) setAccess('no-access');
      }
    } finally {
      setRefreshing(false);
    }
  }, [eventId, clearShared, handleError]);

  const onRealtime = useCallback(
    async (topic: RealtimeTopic) => {
      try {
        if (topic === 'members') {
          // Possibly our own removal: check before showing anything else.
          const status = await myMembershipStatus(eventId);
          if (status !== 'active' && !isOwner.current) {
            clearShared();
            setAccess('no-access');
            return;
          }
          const [m, fu] = await Promise.all([listMembers(eventId), fetchFollowUpOverview(eventId)]);
          setMembers(m);
          setFollowUps(fu);
        } else if (topic === 'contacts') {
          const [c, fu] = await Promise.all([listSharedContacts(eventId), fetchFollowUpOverview(eventId)]);
          setServerContacts(c);
          setFollowUps(fu);
        } else if (topic === 'followups') {
          setFollowUps(await fetchFollowUpOverview(eventId));
        } else {
          const [a, inv] = await Promise.all([listActivity(eventId), listInvitations(eventId)]);
          setActivity(a);
          setInvitations(inv);
        }
      } catch (e) {
        handleError(e);
      }
    },
    [eventId, clearShared, handleError],
  );

  useEventRealtime(eventId, (t) => void onRealtime(t), access !== 'no-access');

  useFocusEffect(
    useCallback(() => {
      void loadAll();
      void loadLocal();
    }, [loadAll, loadLocal]),
  );

  // Local outbox changes (a scan saved, an upload finished): re-merge, and
  // refetch from the server once an upload went through.
  useEffect(
    () =>
      subscribeToChanges((tables) => {
        if (tables.has('event_shared_contacts') || tables.has('event_contact_follow_ups') || tables.has('sync_queue')) {
          void loadLocal().catch(() => undefined);
        }
        if (tables.has('sync_queue')) {
          void listSharedContacts(eventId).then(setServerContacts).catch(() => undefined);
          void fetchFollowUpOverview(eventId).then(setFollowUps).catch(() => undefined);
        }
      }),
    [eventId, loadLocal],
  );

  const contacts = access === 'no-access' ? [] : mergeSharedLists(serverContacts, local.rows, local.pending, userId);
  const active = members.filter((m) => m.status === 'active');
  const names = new Map(members.map((m) => [m.userId, m.displayName]));
  const memberCount = active.length || summary?.memberCount || 0;
  const liveSummary = summary
    ? { ...summary, memberCount, contactCount: Math.max(contacts.length, access === 'ok' ? 0 : summary.contactCount) }
    : null;

  const serverStatus = new Map((followUps?.contacts ?? []).map((c) => [c.id, c]));
  const pendingBy = new Map<string, FollowUpRecord[]>();
  for (const r of pendingFollowUps) pendingBy.set(r.subjectId, [...(pendingBy.get(r.subjectId) ?? []), r]);
  const statusOf = (id: string): CurrentFollowUp => {
    const server = serverStatus.get(id);
    const base: CurrentFollowUp = server
      ? {
          status: server.status,
          lastFollowUpAt: server.lastFollowUpAt,
          nextFollowUpAt: server.nextFollowUpAt,
          lastActorName: server.lastActorName,
          records: server.records,
        }
      : NO_FOLLOW_UP;
    const mine = pendingBy.get(id);
    if (!mine?.length) return base;
    const latestLocal = currentFrom(mine);
    const localNewer =
      !base.lastFollowUpAt || Date.parse(latestLocal.lastFollowUpAt ?? '') >= Date.parse(base.lastFollowUpAt);
    return localNewer
      ? { ...latestLocal, lastActorName: 'You', records: base.records + mine.length }
      : { ...base, records: base.records + mine.length };
  };

  return {
    access,
    summary: liveSummary,
    members: active,
    names,
    contacts,
    activity,
    invitations,
    followUps: access === 'no-access' ? null : followUps,
    pendingFollowUps,
    statusOf,
    refreshing,
    refresh: loadAll,
  };
}

/**
 * Recent and active team events for the home screen: cached list first, then
 * refreshed on focus and whenever something happens in one of the events
 * (Realtime only delivers rows of events the user is a member of).
 */
export function useEventOverview() {
  const [events, setEvents] = useState<EventOverview[] | null>(null);
  const [error, setError] = useState<'offline' | 'failed' | null>(null);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      setEvents(await fetchEventOverview());
      setError(null);
    } catch (e) {
      setError(e instanceof SharedEventError && !e.offline ? 'failed' : 'offline');
      setEvents((prev) => prev ?? []);
    }
  }, []);

  const refreshSoon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void refresh(), 1500);
  }, [refresh]);

  useEffect(() => {
    let alive = true;
    void cachedEventOverview().then((list) => {
      if (alive) setEvents((prev) => prev ?? list);
    });
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  useActivityFeed(userId ? refreshSoon : null);

  // A scan or follow-up uploaded from this phone changes the counts too.
  useEffect(
    () =>
      subscribeToChanges((tables) => {
        if (tables.has('sync_queue')) refreshSoon();
      }),
    [refreshSoon],
  );

  return { events: events ?? [], loaded: events !== null, error, refresh };
}
