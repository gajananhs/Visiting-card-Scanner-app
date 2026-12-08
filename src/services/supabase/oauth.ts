import { requireSupabase } from './client';

/**
 * Finishes a PKCE OAuth sign-in from the redirect URL (`tessera://auth/callback?code=…`).
 *
 * On Android the redirect reaches the app twice: once as the result of the
 * in-app browser session and once as a deep link that opens the callback route.
 * The one-time code can only be exchanged once, so concurrent callers share a
 * single exchange.
 */
const inFlight = new Map<string, Promise<void>>();

export interface OAuthRedirect {
  code: string | null;
  error: string | null;
}

export function parseOAuthRedirect(url: string): OAuthRedirect {
  const params = new URLSearchParams();
  const query = url.split('#')[0].split('?')[1];
  const hash = url.split('#')[1];
  for (const part of [query, hash]) {
    if (!part) continue;
    new URLSearchParams(part).forEach((value, key) => {
      if (!params.has(key)) params.set(key, value);
    });
  }
  return {
    code: params.get('code'),
    error: params.get('error_description') ?? params.get('error'),
  };
}

export function exchangeOAuthCode(code: string): Promise<void> {
  let p = inFlight.get(code);
  if (!p) {
    p = requireSupabase()
      .auth.exchangeCodeForSession(code)
      .then(({ error }) => {
        if (error) throw error;
      });
    inFlight.set(code, p);
    // Keep the settled result briefly so a late second caller doesn't try to reuse the spent code.
    p.then(
      () => setTimeout(() => inFlight.delete(code), 30_000),
      () => setTimeout(() => inFlight.delete(code), 30_000),
    );
  }
  return p;
}

/** Completes sign-in from a redirect URL; throws a readable error if it can't. */
export async function completeOAuthFromUrl(url: string): Promise<void> {
  const { code, error } = parseOAuthRedirect(url);
  if (error) throw new Error(error.replace(/\+/g, ' '));
  if (!code) throw new Error('Google sign-in did not return a login code. Please try again.');
  await exchangeOAuthCode(code);
}
