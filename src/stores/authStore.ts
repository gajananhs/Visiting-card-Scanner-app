import type { Session, User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { create } from 'zustand';

import { isSupabaseConfigured, supabase } from '@/services/supabase/client';
import { completeOAuthFromUrl } from '@/services/supabase/oauth';

export type AuthStatus = 'initializing' | 'signedOut' | 'signedIn';

interface AuthState {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  init: () => () => void;
  /** Resolves false if the person closed the Google window without choosing an account. */
  signInWithGoogle: () => Promise<boolean>;
  updateDisplayName: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
}

function friendly(error: { message: string } | null): never | void {
  if (!error) return;
  const m = error.message.toLowerCase();
  if (m.includes('network') || m.includes('fetch')) throw new Error('No connection. Check your internet and try again.');
  if (m.includes('provider is not enabled') || m.includes('unsupported provider'))
    throw new Error('Google sign-in is not set up for this build yet.');
  if (m.includes('access_denied') || m.includes('access denied')) throw new Error('Google sign-in was cancelled.');
  throw new Error(error.message);
}

export const useAuthStore = create<AuthState>((set) => ({
  status: isSupabaseConfigured ? 'initializing' : 'signedOut',
  session: null,
  user: null,

  init: () => {
    if (!supabase) {
      set({ status: 'signedOut' });
      return () => undefined;
    }
    supabase.auth
      .getSession()
      .then(({ data }) => {
        set({ session: data.session, user: data.session?.user ?? null, status: data.session ? 'signedIn' : 'signedOut' });
      })
      .catch(() => set({ status: 'signedOut' }));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      set({ session, user: session?.user ?? null, status: session ? 'signedIn' : 'signedOut' });
    });
    return () => data.subscription.unsubscribe();
  },

  signInWithGoogle: async () => {
    if (!supabase) throw new Error('Cloud sync is not configured for this build.');
    const redirectTo = Linking.createURL('/auth/callback');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    friendly(error);
    if (!data?.url) throw new Error('Google sign-in is not available right now.');
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') return false;
    try {
      await completeOAuthFromUrl(result.url);
    } catch (e) {
      friendly(e instanceof Error ? e : { message: String(e) });
    }
    return true;
  },

  updateDisplayName: async (name) => {
    if (!supabase) return;
    const { data, error } = await supabase.auth.updateUser({ data: { full_name: name.trim() } });
    friendly(error);
    if (data.user) {
      await supabase.from('profiles').upsert({ id: data.user.id, full_name: name.trim() });
      set({ user: data.user });
    }
  },

  signOut: async () => {
    if (!supabase) return;
    await supabase.auth.signOut({ scope: 'local' });
    set({ session: null, user: null, status: 'signedOut' });
  },
}));

export const getCurrentUserId = (): string | null => useAuthStore.getState().user?.id ?? null;
