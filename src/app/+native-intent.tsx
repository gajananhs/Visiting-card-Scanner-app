import { redirectSystemPathForAuth } from '@/features/auth/oauthCallback';
import { rememberInviteLink } from '@/features/events/shared/deferred';

/**
 * Rewrites links the app is opened with before Expo Router sees them.
 *
 * - Clerk's Google sign-in callback is never routed as a screen.
 * - Event invitation links (https://<card site>/invite/<token>, tessera://invite/…,
 *   tessera://events/join?token=…) are recorded as a pending invitation, which
 *   survives the sign-in screen and restarts. The signed-in app then opens it
 *   (see PendingInviteHandler), so the route itself stays where it is.
 */
export function redirectSystemPath(event: { path: string; initial: boolean }): string | null {
  try {
    if (rememberInviteLink(event.path)) return event.initial ? '/' : null;
    return redirectSystemPathForAuth(event);
  } catch {
    return event.path;
  }
}
