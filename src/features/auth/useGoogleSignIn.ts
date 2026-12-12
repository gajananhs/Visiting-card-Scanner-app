import { isClerkAPIResponseError, useSSO } from '@clerk/expo';
import * as AuthSession from 'expo-auth-session';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';

// Lets the in-app browser hand the OAuth result back to the waiting promise.
WebBrowser.maybeCompleteAuthSession();

const scheme = (Array.isArray(Constants.expoConfig?.scheme) ? Constants.expoConfig.scheme[0] : Constants.expoConfig?.scheme) ?? 'tessera';

/**
 * Where Clerk sends the browser back to after Google.
 *
 * Android: `clerk://<package>.hosted-callback`. Clerk authorises this URL
 * for every Android app registered under Native applications (package name +
 * SHA-256), and the `@clerk/expo` config plugin adds its intent filter, so it
 * needs no separate redirect allowlist entry.
 *
 * Elsewhere: `tessera://auth/callback`, which has to be added to the Clerk
 * redirect allowlist before that platform can sign in.
 */
export function resolveAuthRedirectUrl(opts: {
  os: string;
  androidPackage?: string | null;
  scheme: string;
  makeRedirectUri: (o: { scheme: string; path: string }) => string;
}): string {
  if (opts.os === 'android' && opts.androidPackage) return `clerk://${opts.androidPackage}.hosted-callback`;
  return opts.makeRedirectUri({ scheme: opts.scheme, path: 'auth/callback' });
}

export const AUTH_REDIRECT_URL = resolveAuthRedirectUrl({
  os: Platform.OS,
  androidPackage: Constants.expoConfig?.android?.package,
  scheme,
  makeRedirectUri: AuthSession.makeRedirectUri,
});

/** One Google flow at a time: a second tap joins the flow already running. */
let inFlight: Promise<boolean> | null = null;

export function friendlyAuthError(e: unknown): string {
  if (isClerkAPIResponseError(e)) {
    const first = e.errors[0];
    if (first?.code === 'oauth_access_denied') return 'Google sign-in was cancelled.';
    if (first?.code === 'strategy_for_user_invalid' || first?.code === 'oauth_strategy_not_enabled')
      return 'Google sign-in is not set up for this build yet.';
    return first?.longMessage ?? first?.message ?? 'Google sign-in failed. Please try again.';
  }
  const message = e instanceof Error ? e.message : String(e);
  if (/network|fetch|offline/i.test(message)) return 'No connection. Check your internet and try again.';
  return 'Google sign-in failed. Please try again.';
}

/**
 * Google is the only way to sign in: one call covers new and returning users
 * (Clerk signs up an unknown Google account and signs in a known one).
 * Resolves true once a session is active, false if the person closed the
 * Google window; throws a readable Error otherwise.
 */
export function useGoogleSignIn(): () => Promise<boolean> {
  const { startSSOFlow } = useSSO();

  // Preload the browser on Android to shorten the first sign-in.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    void WebBrowser.warmUpAsync();
    return () => {
      void WebBrowser.coolDownAsync();
    };
  }, []);

  const run = useCallback(async () => {
    let result;
    try {
      result = await startSSOFlow({ strategy: 'oauth_google', redirectUrl: AUTH_REDIRECT_URL });
    } catch (e) {
      throw new Error(friendlyAuthError(e));
    }
    const { createdSessionId, setActive, authSessionResult } = result;
    if (createdSessionId && setActive) {
      await setActive({ session: createdSessionId });
      return true;
    }
    if (!authSessionResult || authSessionResult.type !== 'success') return false;
    // Google succeeded but Clerk wants more (e.g. a required username or legal
    // consent): the Clerk instance must not require anything beyond Google.
    throw new Error('Sign-in could not be completed. Please contact support.');
  }, [startSSOFlow]);

  return useCallback(() => {
    inFlight ??= run().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }, [run]);
}
