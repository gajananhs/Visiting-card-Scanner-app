import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose';

/**
 * Edge Function authentication with Clerk session tokens.
 *
 * Supabase verifies Clerk tokens for the database and Storage through its
 * Clerk third-party auth integration, but Edge Functions are deployed with
 * `verify_jwt = false` (the gateway check only knows Supabase-issued tokens),
 * so every function verifies the caller here before doing anything:
 *
 * - signature against Clerk's published keys (JWKS) for the configured issuer;
 * - issuer, expiry and not-before (with a few seconds of clock tolerance);
 * - `role: authenticated`, which Clerk's Supabase integration adds;
 * - a Clerk user id as subject.
 *
 * Configure with the function secret `CLERK_ISSUER` — the Clerk domain, e.g.
 * `https://clerk.example.com` or `https://your-app.clerk.accounts.dev`
 * (Clerk Dashboard → API keys → Frontend API URL). Without it every request is
 * refused: misconfiguration fails closed.
 */

export interface AuthedRequest {
  /** Clerk user id (`user_…`), from the verified token. */
  userId: string;
  /** Client that acts as the calling user, so row-level security applies. */
  userClient: SupabaseClient;
}

export class AuthConfigError extends Error {}

const CLERK_USER_ID = /^user_[A-Za-z0-9]+$/;

/** Verifies a Clerk session token and returns its user id, or null if it is not acceptable. */
export async function verifyClerkToken(
  token: string,
  opts: { issuer: string; keys: JWTVerifyGetKey; now?: Date },
): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, opts.keys, {
      issuer: opts.issuer,
      algorithms: ['RS256'],
      clockTolerance: 5,
      currentDate: opts.now,
    });
    if (payload.role !== 'authenticated') return null;
    if (typeof payload.sub !== 'string' || !CLERK_USER_ID.test(payload.sub)) return null;
    return payload.sub;
  } catch {
    return null;
  }
}

/** Normalises `https://x.clerk.accounts.dev/` and bare hosts to the token's `iss` form. */
export function normaliseIssuer(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  return /^https:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
}

let cached: { issuer: string; keys: JWTVerifyGetKey } | null = null;

function clerkKeys(): { issuer: string; keys: JWTVerifyGetKey } {
  const raw = Deno.env.get('CLERK_ISSUER');
  if (!raw) throw new AuthConfigError('CLERK_ISSUER is not set for this function.');
  const issuer = normaliseIssuer(raw);
  if (!cached || cached.issuer !== issuer) {
    cached = { issuer, keys: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)) };
  }
  return cached;
}

/**
 * Resolves the caller from `Authorization: Bearer <Clerk session token>`.
 * Returns null for a missing, invalid or expired token; throws AuthConfigError
 * when the function itself is not configured.
 */
export async function authenticate(req: Request): Promise<AuthedRequest | null> {
  const authorization = req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const token = authorization.slice('Bearer '.length).trim();
  if (!token) return null;

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anonKey) throw new AuthConfigError('SUPABASE_URL / SUPABASE_ANON_KEY are not available to the function.');

  const userId = await verifyClerkToken(token, clerkKeys());
  if (!userId) return null;

  const userClient = createClient(url, anonKey, { accessToken: async () => token });
  return { userId, userClient };
}
