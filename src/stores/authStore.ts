import type { Session, User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { create } from 'zustand';

import { isSupabaseConfigured, supabase } from '@/services/supabase/client';

export type AuthStatus = 'initializing' | 'signedOut' | 'signedIn';

interface AuthState {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  init: () => () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsConfirmation: boolean }>;
  sendPasswordReset: (email: string) => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
}

function friendly(error: { message: string } | null): never | void {
  if (!error) return;
  const m = error.message.toLowerCase();
  if (m.includes('invalid login')) throw new Error('Incorrect email or password.');
  if (m.includes('email not confirmed')) throw new Error('Please confirm your email address first — check your inbox.');
  if (m.includes('already registered')) throw new Error('An account with this email already exists. Try signing in.');
  if (m.includes('network') || m.includes('fetch')) throw new Error('No connection. Check your internet and try again.');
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

  signIn: async (email, password) => {
    if (!supabase) throw new Error('Cloud sync is not configured for this build.');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    friendly(error);
  },

  signUp: async (email, password, fullName) => {
    if (!supabase) throw new Error('Cloud sync is not configured for this build.');
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: fullName.trim() }, emailRedirectTo: Linking.createURL('/auth/callback') },
    });
    friendly(error);
    return { needsConfirmation: !data.session };
  },

  sendPasswordReset: async (email) => {
    if (!supabase) throw new Error('Cloud sync is not configured for this build.');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: Linking.createURL('/auth/callback', { queryParams: { type: 'recovery' } }),
    });
    friendly(error);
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
