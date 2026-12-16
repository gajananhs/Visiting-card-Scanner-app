import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { subscribeToChanges } from '@/db/events';
import { listOwnShared, pendingSharedIds } from '@/db/repositories/sharedContacts';
import { useAuthStore } from '@/stores/authStore';

import {
  cachedSharedEvents,
  fetchSharedEvents,
  listActivity,
  listInvitations,
  listMembers,
  listSharedContacts,
  myMembershipStatus,
  SharedEventError,
} from './api';
import { mergeSharedLists, type SharedContactItem } from './merge';
import type { EventActivity, EventInvitation, EventMember, SharedContact, SharedEventSummary } from './types';
import { useEventRealtime, type RealtimeTopic } from './useEventRealtime';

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
  invitations: EventInvitation[];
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
  const [refreshing, setRefreshing] = useState(false);
  const isOwner = useRef(false);

  const clearShared = useCallback(() => {
    setSummary(null);
    setMembers([]);
    setServerContacts([]);
    setActivity([]);
    setInvitations([]);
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
    const [rows, pending] = await Promise.all([listOwnShared(eventId), pendingSharedIds()]);
    setLocal({ rows, pending });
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
      const [m, c, a, inv] = await Promise.all([
        listMembers(eventId),
        listSharedContacts(eventId),
        listActivity(eventId),
        isOwner.current ? listInvitations(eventId) : Promise.resolve([]),
      ]);
      setSummary(found);
      setMembers(m);
      setServerContacts(c);
      setActivity(a);
      setInvitations(inv);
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
          setMembers(await listMembers(eventId));
        } else if (topic === 'contacts') {
          setServerContacts(await listSharedContacts(eventId));
        } else {
          const [a, inv] = await Promise.all([
            listActivity(eventId),
            isOwner.current ? listInvitations(eventId) : Promise.resolve(null),
          ]);
          setActivity(a);
          if (inv) setInvitations(inv);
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
        if (tables.has('event_shared_contacts') || tables.has('sync_queue')) void loadLocal();
        if (tables.has('sync_queue')) void listSharedContacts(eventId).then(setServerContacts).catch(() => undefined);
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

  return { access, summary: liveSummary, members: active, names, contacts, activity, invitations, refreshing, refresh: loadAll };
}
