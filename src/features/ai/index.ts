import { isSupabaseConfigured, supabase } from '@/services/supabase/client';
import { useAuthStore } from '@/stores/authStore';
import { getSettings, useSettingsStore } from '@/stores/settingsStore';

import { SupabaseEdgeAiProvider } from './supabaseProvider';
import type { AiProvider, AiUnavailableReason } from './types';

export * from './context';
export * from './types';
export { AI_FUNCTION_NAME } from './supabaseProvider';

export type AiStatus = { state: 'ready' } | { state: AiUnavailableReason; message: string };

function computeStatus(aiEnabled: boolean, signedIn: boolean): AiStatus {
  if (!isSupabaseConfigured || !supabase) {
    return {
      state: 'not_configured',
      message: 'This build has no Supabase project configured. The assistant runs through a Supabase Edge Function.',
    };
  }
  if (!signedIn) return { state: 'signed_out', message: 'Sign in to your Tessera account to use the assistant.' };
  if (!aiEnabled) return { state: 'disabled', message: 'The assistant is turned off. Enable it to send selected contact details for processing.' };
  return { state: 'ready' };
}

export function getAiStatus(): AiStatus {
  return computeStatus(getSettings().aiEnabled, useAuthStore.getState().status === 'signedIn');
}

/** Reactive status for screens. */
export function useAiStatus(): AiStatus {
  const aiEnabled = useSettingsStore((s) => s.aiEnabled);
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return computeStatus(aiEnabled, signedIn);
}

let provider: SupabaseEdgeAiProvider | null = null;

/**
 * The active AI provider, or null when the assistant is unavailable
 * (not configured, signed out or disabled in settings). There is no offline
 * or mock fallback: results always come from the real model.
 */
export function getAiProvider(): AiProvider | null {
  if (getAiStatus().state !== 'ready' || !supabase) return null;
  provider ??= new SupabaseEdgeAiProvider(supabase);
  return provider;
}
