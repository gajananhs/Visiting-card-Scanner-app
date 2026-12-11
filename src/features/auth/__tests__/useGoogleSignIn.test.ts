import { renderHook } from '@testing-library/react-native';

import { AUTH_REDIRECT_URL, friendlyAuthError, useGoogleSignIn } from '../useGoogleSignIn';

const mockStartSSOFlow = jest.fn();
const mockSetActive = jest.fn();

jest.mock('@clerk/expo', () => ({
  useSSO: () => ({ startSSOFlow: (...a: unknown[]) => mockStartSSOFlow(...a) }),
  isClerkAPIResponseError: (e: { clerkError?: boolean }) => Boolean(e?.clerkError),
}));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: ({ scheme, path }: { scheme: string; path: string }) => `${scheme}://${path}`,
}));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  warmUpAsync: jest.fn(),
  coolDownAsync: jest.fn(),
}));
jest.mock('expo-constants', () => ({ expoConfig: { scheme: 'tessera' } }));

beforeEach(() => {
  mockStartSSOFlow.mockReset();
  mockSetActive.mockReset().mockResolvedValue(undefined);
});

const signIn = async () => (await renderHook(() => useGoogleSignIn())).result.current();

it('returns to the app on tessera://auth/callback', () => {
  expect(AUTH_REDIRECT_URL).toBe('tessera://auth/callback');
});

it('uses Google only and activates the created session (new or returning user)', async () => {
  mockStartSSOFlow.mockResolvedValue({ createdSessionId: 'sess_1', setActive: mockSetActive, authSessionResult: { type: 'success' } });
  await expect(signIn()).resolves.toBe(true);
  expect(mockStartSSOFlow).toHaveBeenCalledWith({ strategy: 'oauth_google', redirectUrl: 'tessera://auth/callback' });
  expect(mockSetActive).toHaveBeenCalledWith({ session: 'sess_1' });
});

it('resolves false when the person closes the Google window', async () => {
  mockStartSSOFlow.mockResolvedValue({ createdSessionId: null, authSessionResult: { type: 'dismiss' } });
  await expect(signIn()).resolves.toBe(false);
  expect(mockSetActive).not.toHaveBeenCalled();
});

it('fails clearly when Clerk needs more than Google provides', async () => {
  mockStartSSOFlow.mockResolvedValue({ createdSessionId: null, authSessionResult: { type: 'success' }, signUp: { status: 'missing_requirements' } });
  await expect(signIn()).rejects.toThrow('Sign-in could not be completed');
});

it('turns Clerk and network errors into readable messages', async () => {
  mockStartSSOFlow.mockRejectedValue(new TypeError('Network request failed'));
  await expect(signIn()).rejects.toThrow('No connection');
  expect(friendlyAuthError({ clerkError: true, errors: [{ code: 'oauth_access_denied' }] })).toBe('Google sign-in was cancelled.');
  expect(friendlyAuthError({ clerkError: true, errors: [{ code: 'strategy_for_user_invalid' }] })).toMatch(/not set up/);
});
