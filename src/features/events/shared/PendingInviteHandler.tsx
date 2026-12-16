import NetInfo from '@react-native-community/netinfo';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { toast } from '@/stores/toastStore';

import { acceptInvitation, previewInvitation, SharedEventError } from './api';
import { clearPendingInvite, loadPendingInvite, usePendingInviteStore, type PendingInvite } from './deferred';
import type { InvitationPreview } from './types';

export type PendingOutcome = 'joined' | 'opened-event' | 'join-screen' | 'offline';

export interface PendingInviteDeps {
  preview: (token: string) => Promise<InvitationPreview>;
  accept: (token: string) => Promise<string>;
  openEvent: (eventId: string) => void;
  openJoinScreen: (token: string) => void;
  notify: (kind: 'success' | 'info', message: string) => void;
}

const defaultDeps: PendingInviteDeps = {
  preview: previewInvitation,
  accept: acceptInvitation,
  openEvent: (id) => router.push({ pathname: '/events/shared/[id]', params: { id } }),
  openJoinScreen: (token) => router.push({ pathname: '/events/join', params: { token } }),
  notify: (kind, message) => (kind === 'success' ? toast.success(message) : toast.info(message)),
};

/**
 * Handles a pending invitation for the signed-in person. Membership is decided
 * by the server (`accept_event_invitation` checks the token, expiry, revocation,
 * use count and earlier removal against the verified Clerk user), so this
 * never grants anything by itself.
 *
 * - Auto-join invitations (started on the web invitation page): join, then
 *   open the event dashboard.
 * - Other invitation links: open the Join screen (preview + Accept/Decline).
 * - Expired, revoked, used or otherwise unusable: open the Join screen, which
 *   explains why; nothing is dropped silently.
 * - Offline: keep it and try again when the connection returns.
 */
export async function handlePendingInvite(pending: PendingInvite, deps: PendingInviteDeps = defaultDeps): Promise<PendingOutcome> {
  const { token } = pending;
  if (!pending.autoJoin) {
    await clearPendingInvite(token);
    deps.openJoinScreen(token);
    return 'join-screen';
  }
  try {
    const preview = await deps.preview(token);
    if (preview.status === 'member' || preview.status === 'owner') {
      await clearPendingInvite(token);
      deps.openEvent(preview.event.id);
      return 'opened-event';
    }
    if (preview.status !== 'valid') {
      await clearPendingInvite(token);
      deps.openJoinScreen(token);
      return 'join-screen';
    }
    const eventId = await deps.accept(token);
    await clearPendingInvite(token);
    deps.notify('success', `You joined “${preview.event.name}”`);
    deps.openEvent(eventId);
    return 'joined';
  } catch (e) {
    if (e instanceof SharedEventError && e.offline) return 'offline';
    // Refused or failed on the server: show the invitation so the person sees
    // why (or can try again) rather than losing it.
    await clearPendingInvite(token);
    deps.openJoinScreen(token);
    return 'join-screen';
  }
}

/**
 * Mounted inside the signed-in part of the app. Picks up an invitation that
 * arrived before sign-in (or while the app was open) and handles it once.
 */
export function PendingInviteHandler() {
  const pending = usePendingInviteStore((s) => s.pending);
  const loaded = usePendingInviteStore((s) => s.loaded);
  const [attempt, setAttempt] = useState(0);
  const running = useRef<string | null>(null);
  const toldOffline = useRef<string | null>(null);

  useEffect(() => {
    if (!loaded) void loadPendingInvite();
  }, [loaded]);

  useEffect(() => {
    if (!pending || running.current === pending.token) return;
    running.current = pending.token;
    let live = true;
    // Let the navigator settle after sign-in before pushing a screen.
    const timer = setTimeout(() => {
      void handlePendingInvite(pending).then((outcome) => {
        running.current = null;
        if (outcome === 'offline' && live && toldOffline.current !== pending.token) {
          toldOffline.current = pending.token;
          toast.info("You're offline. We'll add you to the event when you're back online.");
        }
      });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
      if (running.current === pending.token) running.current = null;
    };
  }, [pending, attempt]);

  // Retry an offline attempt when the connection or the app comes back.
  useEffect(() => {
    if (!pending?.autoJoin) return;
    const retry = () => setAttempt((n) => n + 1);
    const unsubscribeNet = NetInfo.addEventListener((s) => {
      if (s.isConnected && s.isInternetReachable !== false) retry();
    });
    const sub = AppState.addEventListener('change', (state) => state === 'active' && retry());
    return () => {
      unsubscribeNet();
      sub.remove();
    };
  }, [pending?.autoJoin]);

  return null;
}
