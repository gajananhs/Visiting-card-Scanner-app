import { create } from 'zustand';

import { clerkSignOut, isClerkConfigured } from '@/services/clerk';
import { supabase } from '@/services/supabase/client';

export type AuthStatus = 'initializing' | 'signedOut' | 'signedIn';

/** The signed-in person, as the app needs it. `id` is the Clerk user id (`user_…`). */
export interface AuthUser {
  id: string;
  email: string | null;
  /** Name shown in the app: the Tessera profile name, else the Google account name. */
  fullName: string;
}

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  /**
   * Set by `ClerkAuthBridge`, the only writer: Clerk owns the session (sign-in,
   * restoration after restart, token refresh, expiry) and this store mirrors it
   * for code outside React.
   */
  setSession: (status: AuthStatus, user: AuthUser | null) => void;
  updateDisplayName: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: isClerkConfigured ? 'initializing' : 'signedOut',
  user: null,

  setSession: (status, user) => set({ status, user }),

  updateDisplayName: async (name) => {
    const user = get().user;
    const fullName = name.trim();
    if (!user || !supabase) return;
    const { error } = await supabase.from('profiles').upsert({ id: user.id, full_name: fullName });
    if (error) throw new Error("Your name couldn't be saved to your account. Check your connection and try again.");
    set({ user: { ...user, fullName } });
  },

  signOut: async () => {
    await clerkSignOut();
    set({ user: null, status: 'signedOut' });
  },
}));

export const getCurrentUserId = (): string | null => useAuthStore.getState().user?.id ?? null;
