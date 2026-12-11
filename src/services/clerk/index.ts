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

export const isClerkConfigured = /^pk_(test|live)_[A-Za-z0-9+/=_-]{10,}$/.test(clerkPublishableKey);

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

/** Ends the Clerk session on this device. Never throws: local sign-out must always succeed. */
export async function clerkSignOut(): Promise<void> {
  if (!isClerkConfigured) return;
  try {
    await getClerkInstance({ publishableKey: clerkPublishableKey }).signOut();
  } catch {
    // Offline or the session was already revoked: the token cache is cleared by Clerk either way.
  }
}
