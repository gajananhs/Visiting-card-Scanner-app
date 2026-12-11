import { useAuth, useUser } from '@clerk/expo';
import { useEffect } from 'react';

import { supabase } from '@/services/supabase/client';
import { useAuthStore, type AuthUser } from '@/stores/authStore';

/**
 * Mirrors Clerk's session into `useAuthStore` so sync, sharing and account code
 * outside React know who is signed in. Clerk restores the session from the
 * secure token cache after a restart, refreshes tokens, and reports
 * `isSignedIn: false` when a session expires or is revoked — all of which flow
 * through here. Renders nothing.
 */
export function ClerkAuthBridge() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const userId = user?.id ?? null;
  const email = user?.primaryEmailAddress?.emailAddress ?? null;
  const googleName = user?.fullName ?? '';

  useEffect(() => {
    const { setSession } = useAuthStore.getState();
    if (!isLoaded || (isSignedIn && !userId)) {
      setSession('initializing', null);
      return;
    }
    if (!isSignedIn || !userId) {
      setSession('signedOut', null);
      return;
    }
    const previous = useAuthStore.getState().user;
    const next: AuthUser = {
      id: userId,
      email,
      fullName: previous?.id === userId && previous.fullName ? previous.fullName : googleName,
    };
    setSession('signedIn', next);
    void syncProfile(next);
  }, [isLoaded, isSignedIn, userId, email, googleName]);

  return null;
}

/**
 * Creates the user's `profiles` row on first sign-in and picks up a name they
 * changed in Tessera. The row id comes from the verified token on the server
 * (RLS rejects any other id). Offline: skipped, retried on the next sign-in.
 */
async function syncProfile(user: AuthUser): Promise<void> {
  if (!supabase) return;
  try {
    const { data, error } = await supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle();
    if (error) return;
    if (!data) {
      await supabase.from('profiles').insert({ full_name: user.fullName });
      return;
    }
    const current = useAuthStore.getState().user;
    if (data.full_name && current?.id === user.id && current.fullName !== data.full_name) {
      useAuthStore.getState().setSession('signedIn', { ...current, fullName: data.full_name });
    }
  } catch {
    // Network trouble: the profile is created next time.
  }
}
