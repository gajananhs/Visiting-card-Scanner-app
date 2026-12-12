/**
 * Clerk returns from Google to `clerk://<package>.hosted-callback?…`. The
 * in-app browser session (`startSSOFlow`) consumes that URL and completes the
 * sign-in; the same link also reaches Expo Router, which must not treat it as
 * a screen (it would show "Unmatched route") or act on it a second time.
 */
export function isClerkOAuthCallback(url: string): boolean {
  return /^clerk:\/\/[^/?#]+\.hosted-callback(?:[/?#]|$)/i.test(url);
}

/**
 * Expo Router `redirectSystemPath` handler. Leaves navigation alone for the
 * OAuth callback (null = stay where you are), opens the home screen if the app
 * was cold-started by it, and passes every other link through unchanged.
 */
export function redirectSystemPathForAuth({ path, initial }: { path: string; initial: boolean }): string | null {
  if (!isClerkOAuthCallback(path)) return path;
  return initial ? '/' : null;
}
