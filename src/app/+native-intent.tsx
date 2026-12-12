import { redirectSystemPathForAuth } from '@/features/auth/oauthCallback';

/** Keeps Clerk's Google sign-in callback link from being routed as a screen. */
export function redirectSystemPath(event: { path: string; initial: boolean }): string | null {
  try {
    return redirectSystemPathForAuth(event);
  } catch {
    return event.path;
  }
}
