import type { RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useRef } from 'react';

import { uuid } from '@/lib/ids';
import { supabase } from '@/services/supabase/client';

import { isUuid } from './api';

export type RealtimeTopic = 'contacts' | 'members' | 'activity' | 'followups';

/**
 * Live updates for one event while its screen is open. Supabase Realtime only
 * delivers rows the subscriber may read (RLS), so a removed member stops
 * receiving changes at once; the member's own membership row still arrives, so
 * the screen learns about the removal immediately. The channel is removed when
 * the screen unmounts or the event changes.
 */
export function useEventRealtime(eventId: string | null | undefined, onChange: (topic: RealtimeTopic) => void, enabled = true) {
  const handler = useRef(onChange);
  useEffect(() => {
    handler.current = onChange;
  });

  useEffect(() => {
    const client = supabase;
    if (!client || !enabled || !isUuid(eventId)) return;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    const filter = `event_id=eq.${eventId}`;

    void (async () => {
      try {
        // Make sure the socket carries the current Clerk session token.
        await client.realtime.setAuth();
      } catch {
        // Subscribing still works with the token supabase-js already holds.
      }
      if (cancelled) return;
      channel = client
        .channel(`shared-event:${eventId}:${uuid()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'event_shared_contacts', filter }, () =>
          handler.current('contacts'),
        )
        .on('postgres_changes', { event: '*', schema: 'public', table: 'event_members', filter }, () =>
          handler.current('members'),
        )
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'event_activity', filter }, () =>
          handler.current('activity'),
        )
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'event_contact_follow_ups', filter }, () =>
          handler.current('followups'),
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void client.removeChannel(channel);
    };
  }, [eventId, enabled]);
}

/**
 * New activity in any event the user belongs to (home screen). Without a
 * filter, Realtime still only delivers rows the user may read.
 */
export function useActivityFeed(onActivity: (() => void) | null) {
  const handler = useRef(onActivity);
  useEffect(() => {
    handler.current = onActivity;
  });
  const enabled = !!onActivity;

  useEffect(() => {
    const client = supabase;
    if (!client || !enabled) return;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    void (async () => {
      try {
        await client.realtime.setAuth();
      } catch {
        // keep the token supabase-js already holds
      }
      if (cancelled) return;
      channel = client
        .channel(`event-activity:${uuid()}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'event_activity' }, () => handler.current?.())
        .subscribe();
    })();
    return () => {
      cancelled = true;
      if (channel) void client.removeChannel(channel);
    };
  }, [enabled]);
}
