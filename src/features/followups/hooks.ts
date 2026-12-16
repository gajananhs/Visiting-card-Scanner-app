import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { followUpsRepo } from '@/db';
import { subscribeToChanges } from '@/db/events';
import { sharesOfContact } from '@/db/repositories/sharedContacts';
import { cachedSharedEvents, latestTeamFollowUps, listSharedFollowUps, SharedEventError } from '@/features/events/shared/api';
import { useEventRealtime } from '@/features/events/shared/useEventRealtime';
import { useLiveQuery } from '@/hooks/useLiveQuery';

import { currentFrom, mergeRecords } from './history';
import { NO_FOLLOW_UP, type CurrentFollowUp, type FollowUpRecord } from './types';

/** Follow-up history of one of the user's own contacts (on the phone, live). */
export function useContactFollowUps(contactId: string) {
  const q = useLiveQuery(() => followUpsRepo.listContactFollowUps(contactId), [contactId], ['contact_follow_ups']);
  const records = q.data ?? [];
  return {
    records,
    current: currentFrom(records),
    loading: q.loading,
    error: q.error,
  };
}

export interface TeamStatus {
  sharedContactId: string;
  eventId: string;
  eventName: string;
  current: CurrentFollowUp;
}

/**
 * The team follow-up status of each event the user shared this contact with.
 * Shown next to (never merged into) the personal history: every event keeps
 * its own history, visible to that event's members.
 */
export function useTeamStatuses(contactId: string) {
  const [items, setItems] = useState<TeamStatus[]>([]);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    const shares = await sharesOfContact(contactId);
    if (!shares.length) {
      setItems([]);
      return;
    }
    const events = await cachedSharedEvents();
    const names = new Map(events.map((e) => [e.eventId, e.name]));
    // Only events the user is still part of.
    const live = shares.filter((s) => names.has(s.eventId));
    let statuses = new Map<string, CurrentFollowUp>();
    try {
      statuses = await latestTeamFollowUps(live.map((s) => s.id));
      setOffline(false);
    } catch (e) {
      setOffline(e instanceof SharedEventError ? e.offline : true);
    }
    setItems(
      live.map((s) => ({
        sharedContactId: s.id,
        eventId: s.eventId,
        eventName: names.get(s.eventId) ?? 'Team event',
        current: statuses.get(s.id) ?? NO_FOLLOW_UP,
      })),
    );
  }, [contactId]);

  useFocusEffect(
    useCallback(() => {
      void load().catch(() => undefined);
    }, [load]),
  );

  useEffect(
    () =>
      subscribeToChanges((tables) => {
        if (tables.has('event_shared_contacts') || tables.has('event_contact_follow_ups')) void load().catch(() => undefined);
      }),
    [load],
  );

  return { items, offline };
}

export type SharedFollowUpAccess = 'loading' | 'ok' | 'offline' | 'no-access';

/**
 * The team follow-up history of one shared card: every member's records from
 * the server (kept live with Realtime), plus this phone's records that are
 * still waiting to upload, each listed once.
 */
export function useSharedFollowUps(eventId: string | null | undefined, sharedContactId: string) {
  const [server, setServer] = useState<FollowUpRecord[]>([]);
  const [local, setLocal] = useState<{
    rows: FollowUpRecord[];
    pending: Set<string>;
  }>({ rows: [], pending: new Set() });
  const [access, setAccess] = useState<SharedFollowUpAccess>('loading');

  const loadServer = useCallback(async () => {
    try {
      setServer(await listSharedFollowUps(sharedContactId));
      setAccess('ok');
    } catch (e) {
      if (e instanceof SharedEventError && e.forbidden) {
        setServer([]);
        setAccess('no-access');
      } else {
        setAccess((a) => (a === 'ok' ? 'ok' : 'offline'));
      }
    }
  }, [sharedContactId]);

  const loadLocal = useCallback(async () => {
    const [rows, pending] = await Promise.all([
      followUpsRepo.listOwnSharedFollowUps(sharedContactId),
      followUpsRepo.pendingSharedFollowUpIds(),
    ]);
    setLocal({ rows, pending });
  }, [sharedContactId]);

  useFocusEffect(
    useCallback(() => {
      void loadServer();
      void loadLocal().catch(() => undefined);
    }, [loadServer, loadLocal]),
  );

  useEventRealtime(
    eventId,
    (topic) => {
      if (topic === 'followups') void loadServer();
    },
    access !== 'no-access',
  );

  useEffect(
    () =>
      subscribeToChanges((tables) => {
        if (tables.has('event_contact_follow_ups') || tables.has('sync_queue')) void loadLocal().catch(() => undefined);
        // An upload went through: the server now has the author's name and the final order.
        if (tables.has('sync_queue')) void loadServer();
      }),
    [loadLocal, loadServer],
  );

  const records = access === 'no-access' ? [] : mergeRecords(server, local.rows, local.pending);
  return {
    records,
    current: currentFrom(records),
    access,
    refresh: loadServer,
  };
}
