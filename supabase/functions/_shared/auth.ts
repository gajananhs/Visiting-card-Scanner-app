import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

export interface AuthedRequest {
  user: User;
  /** Client that acts as the calling user, so row-level security applies. */
  userClient: SupabaseClient;
}

/**
 * Resolves the user from the request's `Authorization: Bearer <jwt>` header.
 * The platform already rejects requests without a valid JWT when
 * `verify_jwt = true`; this additionally fetches the user so we know who it is.
 */
export async function authenticate(req: Request): Promise<AuthedRequest | null> {
  const authorization = req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anonKey) throw new Error('SUPABASE_URL / SUPABASE_ANON_KEY are not available to the function.');

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userClient.auth.getUser(authorization.slice('Bearer '.length));
  if (error || !data.user) return null;
  return { user: data.user, userClient };
}
