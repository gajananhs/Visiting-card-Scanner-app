// delete-account — permanently deletes the calling user's account.
//
// 1. Authenticates the caller from their JWT (the app never sees the service role key).
// 2. Removes every storage object under "<user id>/" in Tessera's buckets.
// 3. Deletes the auth user; all public.* rows reference auth.users with
//    ON DELETE CASCADE, so contacts, notes, cards, events etc. go with it.
//
// Uses SUPABASE_SERVICE_ROLE_KEY, which Supabase provides to Edge Functions
// automatically. Nothing needs to be configured.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { authenticate } from '../_shared/auth.ts';
import { errorResponse, json, preflight } from '../_shared/http.ts';

const BUCKETS = ['card-images', 'voice-notes', 'card-assets', 'documents'] as const;
const PAGE = 1000;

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

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return errorResponse(500, 'The function is misconfigured.');

  let auth;
  try {
    auth = await authenticate(req);
  } catch (e) {
    console.error('auth setup failed', e);
    return errorResponse(500, 'The function is misconfigured.');
  }
  if (!auth) return errorResponse(401, 'Please sign in again.', 'unauthorized');

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const userId = auth.user.id;

  try {
    const filesRemoved = await removeUserFiles(admin, userId);
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw error;
    return json({ deleted: true, filesRemoved });
  } catch (e) {
    console.error('account deletion failed', userId, e);
    return errorResponse(500, 'The account could not be deleted. Please try again.');
  }
});
