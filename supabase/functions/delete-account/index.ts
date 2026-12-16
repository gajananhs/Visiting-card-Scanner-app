// delete-account — permanently deletes the calling user's account.
//
// 1. Verifies the caller's Clerk session token (see ../_shared/auth.ts). The
//    user id comes only from that verified token, never from the request body.
// 2. Removes every storage object under "<clerk user id>/" in Tessera's buckets.
// 3. Deletes the user's rows from every table (ownership is a text Clerk id, so
//    there is no auth.users cascade any more).
// 4. Deletes the Clerk user, which ends all their sessions.
//
// Data goes first and the identity last: if anything fails, the person can
// still sign in and retry, and nothing is left behind without an owner.
//
// Secrets: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// CLERK_ISSUER and CLERK_SECRET_KEY must be set as function secrets; the Clerk
// secret key only ever lives here, never in the app.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { AuthConfigError, authenticate } from '../_shared/auth.ts';
import { errorResponse, json, preflight } from '../_shared/http.ts';

const BUCKETS = ['card-images', 'voice-notes', 'card-assets', 'documents'] as const;
const PAGE = 1000;

/** Tables owned through `user_id`; `profiles` is keyed by the user id itself. */
const OWNED_TABLES = [
  // Collaborative events: the user's private notes, the cards they shared with
  // other people's events, their memberships and their activity entries. Their
  // own events (and everything in them) go with networking_events (FK cascade).
  // Follow-ups they recorded on shared cards go first; follow-ups other members
  // recorded on cards this user shared go with those cards (FK cascade).
  'event_contact_follow_ups',
  'contact_follow_ups',
  'event_contact_notes',
  'event_shared_contacts',
  'event_activity',
  'event_members',
  'document_links',
  'documents',
  'message_templates',
  'event_contacts',
  'follow_up_reminders',
  'contact_interactions',
  'contact_notes',
  'contact_card_images',
  'contact_tags',
  'digital_cards',
  'networking_events',
  'tags',
  'contacts',
  'ai_usage',
] as const;

/** Lists every object path below `prefix` (storage `list` is one level deep, so recurse into folders). */
async function listAllPaths(admin: SupabaseClient, bucket: string, prefix: string): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: PAGE, offset });
    if (error) throw error;
    for (const entry of data ?? []) {
      const path = `${prefix}/${entry.name}`;
      // Folders come back without an id.
      if (entry.id == null) paths.push(...(await listAllPaths(admin, bucket, path)));
      else paths.push(path);
    }
    if (!data || data.length < PAGE) break;
  }
  return paths;
}

async function removeUserFiles(admin: SupabaseClient, userId: string): Promise<number> {
  let removed = 0;
  for (const bucket of BUCKETS) {
    const paths = await listAllPaths(admin, bucket, userId);
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { error } = await admin.storage.from(bucket).remove(chunk);
      if (error) throw error;
      removed += chunk.length;
    }
  }
  return removed;
}

async function removeUserRows(admin: SupabaseClient, userId: string): Promise<void> {
  for (const table of OWNED_TABLES) {
    const { error } = await admin.from(table).delete().eq('user_id', userId);
    if (error) throw error;
  }
  const { error } = await admin.from('profiles').delete().eq('id', userId);
  if (error) throw error;
}

/** Deletes the Clerk user (ends every session). A user that is already gone counts as deleted. */
async function deleteClerkUser(secretKey: string, userId: string): Promise<void> {
  const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  if (res.ok || res.status === 404) return;
  throw new Error(`Clerk user deletion failed with HTTP ${res.status}`);
}

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const clerkSecret = Deno.env.get('CLERK_SECRET_KEY');
  if (!url || !serviceKey || !clerkSecret) {
    console.error('delete-account: missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY or CLERK_SECRET_KEY');
    return errorResponse(500, 'The function is misconfigured.');
  }

  let auth;
  try {
    auth = await authenticate(req);
  } catch (e) {
    console.error('auth setup failed', e instanceof AuthConfigError ? e.message : e);
    return errorResponse(500, 'The function is misconfigured.');
  }
  if (!auth) return errorResponse(401, 'Please sign in again.', 'unauthorized');

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { userId } = auth;

  try {
    const filesRemoved = await removeUserFiles(admin, userId);
    await removeUserRows(admin, userId);
    await deleteClerkUser(clerkSecret, userId);
    return json({ deleted: true, filesRemoved });
  } catch (e) {
    console.error('account deletion failed', userId, e instanceof Error ? e.message : e);
    return errorResponse(500, 'The account could not be deleted. Please try again.');
  }
});
