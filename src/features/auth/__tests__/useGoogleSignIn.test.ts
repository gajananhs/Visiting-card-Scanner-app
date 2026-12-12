import { act, renderHook } from '@testing-library/react-native';

import { AUTH_REDIRECT_URL, friendlyAuthError, resolveAuthRedirectUrl, useGoogleSignIn } from '../useGoogleSignIn';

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

const makeRedirectUri = ({ scheme, path }: { scheme: string; path: string }) => `${scheme}://${path}`;

describe('redirect URL', () => {
  it('on Android uses the callback Clerk authorises for the registered package', () => {
    expect(resolveAuthRedirectUrl({ os: 'android', androidPackage: 'app.tessera.cards', scheme: 'tessera', makeRedirectUri })).toBe(
      'clerk://app.tessera.cards.hosted-callback',
    );
  });

  it('elsewhere, or without a package, returns to tessera://auth/callback', () => {
    expect(resolveAuthRedirectUrl({ os: 'ios', androidPackage: 'app.tessera.cards', scheme: 'tessera', makeRedirectUri })).toBe(
      'tessera://auth/callback',
    );
    expect(resolveAuthRedirectUrl({ os: 'android', androidPackage: undefined, scheme: 'tessera', makeRedirectUri })).toBe(
      'tessera://auth/callback',
    );
  });

  it('is the URL handed to Clerk', () => {
    // The test runtime is not Android and has no package, so the fallback applies.
    expect(AUTH_REDIRECT_URL).toBe('tessera://auth/callback');
  });
});

it('uses Google only and activates the created session (new or returning user)', async () => {
  mockStartSSOFlow.mockResolvedValue({ createdSessionId: 'sess_1', setActive: mockSetActive, authSessionResult: { type: 'success' } });
  await expect(signIn()).resolves.toBe(true);
  expect(mockStartSSOFlow).toHaveBeenCalledWith({ strategy: 'oauth_google', redirectUrl: AUTH_REDIRECT_URL });
  expect(mockStartSSOFlow).toHaveBeenCalledTimes(1);
  expect(mockSetActive).toHaveBeenCalledTimes(1);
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

it('runs one Google flow at a time: a double tap neither opens a second browser nor activates twice', async () => {
  let finish!: (v: unknown) => void;
  mockStartSSOFlow.mockReturnValue(new Promise((r) => (finish = r)));
  const { result } = await renderHook(() => useGoogleSignIn());
  const first = result.current();
  const second = result.current();
  expect(second).toBe(first);
  await act(async () => {
    finish({ createdSessionId: 'sess_2', setActive: mockSetActive, authSessionResult: { type: 'success' } });
  });
  await expect(first).resolves.toBe(true);
  expect(mockStartSSOFlow).toHaveBeenCalledTimes(1);
  expect(mockSetActive).toHaveBeenCalledTimes(1);

  // Once finished, a new tap starts a fresh flow.
  mockStartSSOFlow.mockResolvedValue({ createdSessionId: null, authSessionResult: { type: 'dismiss' } });
  await expect(result.current()).resolves.toBe(false);
  expect(mockStartSSOFlow).toHaveBeenCalledTimes(2);
});
