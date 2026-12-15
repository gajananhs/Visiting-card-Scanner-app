import { getClerkInstance } from '@clerk/expo';

/**
 * Clerk is Tessera's identity provider (Google sign-in only). Supabase verifies
 * Clerk session tokens through its third-party auth integration, so the same
 * token authorises database, storage and Edge Function requests.
 *
 * Like Supabase, Clerk is optional: without a publishable key the app runs in
 * local mode and never offers sign-in.
 */
export const clerkPublishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '';

/**
 * What a publishable key points at. The key encodes the instance's Frontend
 * API host (`pk_live_` = production, `pk_test_` = development), so the app
 * never hard-codes a Clerk domain. Null when the key is malformed.
 */
export function describeClerkKey(key: string): { instance: 'production' | 'development'; frontendApi: string } | null {
  const m = /^pk_(test|live)_([A-Za-z0-9+/=_-]{10,})$/.exec(key);
  if (!m) return null;
  let host: string;
  try {
    host = globalThis.atob(m[2].replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return null;
  }
  if (!host.endsWith('$')) return null;
  host = host.slice(0, -1);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) return null;
  return { instance: m[1] === 'live' ? 'production' : 'development', frontendApi: host };
}

export const clerkInstance = describeClerkKey(clerkPublishableKey);

export const isClerkConfigured = clerkInstance !== null;

// A development instance in a release build would sign testers into the wrong
// user pool; make that visible in device logs instead of failing silently.
if (!__DEV__ && clerkInstance?.instance === 'development') {
  console.warn('Event Card Scanner: this release build uses a Clerk development key (pk_test_). Use the production pk_live_ key.');
}

/**
 * The current Clerk session token, or null when signed out, offline with an
 * expired token, or Clerk isn't configured. Clerk caches short-lived tokens
 * and refreshes them before they expire, so this is cheap to call per request.
 */
export async function getSessionToken(): Promise<string | null> {
  if (!isClerkConfigured) return null;
  try {
    const clerk = getClerkInstance({ publishableKey: clerkPublishableKey });
    return (await clerk.session?.getToken()) ?? null;
  } catch {
    return null;
  }
}

/**
 * Ends the Clerk session: revokes it on Clerk's server and clears it from this
 * phone's secure store. Throws a readable error when that is not possible
 * (usually no connection), so the app never reports "signed out" while a
 * session that could be restored is still cached.
 */
export async function clerkSignOut(): Promise<void> {
  if (!isClerkConfigured) return;
  const clerk = getClerkInstance({ publishableKey: clerkPublishableKey });
  try {
    await clerk.signOut();
  } catch {
    throw new Error("Couldn't sign out. Check your internet connection and try again.");
  }
  if (clerk.session) throw new Error("Couldn't sign out. Check your internet connection and try again.");
}

/**
 * Best-effort sign-out for an account that no longer exists (after account
 * deletion the server has already revoked every session). Never throws.
 */
export async function clerkSignOutQuietly(): Promise<void> {
  if (!isClerkConfigured) return;
  try {
    await getClerkInstance({ publishableKey: clerkPublishableKey }).signOut();
  } catch {
    // The session was revoked with the account; Clerk reports signed out on the next load.
  }
}
