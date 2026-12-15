import type { AuthStatus } from '@/stores/authStore';

/**
 * What the app may show for a given auth state. Sign-in with Google is
 * required: nothing behind the `(app)` route group is reachable until Clerk
 * reports an active session, whatever link opened the app.
 *
 * - `loading`: Clerk is still restoring a saved session (keep the splash / a spinner up).
 * - `auth`: no session: onboarding, ending in "Continue with Google".
 * - `app`: signed in.
 */
export type GateState = 'loading' | 'auth' | 'app';

export function gateFor(status: AuthStatus, opts: { clerkConfigured: boolean; timedOut?: boolean }): GateState {
  // Without a Clerk key nobody can sign in, so nothing is unlocked.
  if (!opts.clerkConfigured) return 'auth';
  if (status === 'signedIn') return 'app';
  if (status === 'signedOut') return 'auth';
  // Still restoring: after a while show the sign-in screen (e.g. offline before
  // the session was ever cached) instead of an endless splash. It never unlocks the app.
  return opts.timedOut ? 'auth' : 'loading';
}
