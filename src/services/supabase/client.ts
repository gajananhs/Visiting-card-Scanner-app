import 'react-native-url-polyfill/auto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { getSessionToken, isClerkConfigured } from '@/services/clerk';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/**
 * Supabase is optional. Without credentials the app runs in "local mode":
 * every feature that does not inherently need a server (scanning, OCR,
 * contacts, notes, reminders, events, offline vCard QR) keeps working.
 *
 * Cloud features also need Clerk, which signs the user in: Supabase Auth is not
 * used. Every request (database, storage, Edge Functions) carries the current
 * Clerk session token, which Supabase verifies via its Clerk third-party auth
 * integration; row-level security then scopes it to that user.
 */
export const isSupabaseConfigured = /^https:\/\//.test(url) && anonKey.length > 20 && isClerkConfigured;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url, anonKey, {
      accessToken: getSessionToken,
    })
  : null;

export const supabaseUrl = url;

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error('Cloud sync is not configured for this build.');
  return supabase;
}
