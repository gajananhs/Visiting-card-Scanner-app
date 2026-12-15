const mockGetToken = jest.fn();
const mockSignOut = jest.fn();
const mockCreateClient = jest.fn((..._args: unknown[]) => ({}));
let mockSession: { getToken: () => unknown } | null = { getToken: () => mockGetToken() };

jest.mock('@clerk/expo', () => ({
  getClerkInstance: () => ({
    get session() {
      return mockSession;
    },
    signOut: () => mockSignOut(),
  }),
}));
jest.mock('@supabase/supabase-js', () => ({ createClient: (...a: unknown[]) => mockCreateClient(...a) }));
jest.mock('react-native-url-polyfill/auto', () => ({}));

// The modules read env vars at import time, so each test loads fresh copies
// after `jest.resetModules()`; Jest here has no ESM dynamic import, hence require.
const load = async () => {
  jest.resetModules();
  process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY = 'pk_test_Y2xlcmsuZXhhbXBsZS5jb20k';
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://abc.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-that-is-long-enough-xx';
  /* eslint-disable @typescript-eslint/no-require-imports */
  const clerk = require('../index') as typeof import('../index');
  const supa = require('@/services/supabase/client') as typeof import('@/services/supabase/client');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return { clerk, supa };
};

beforeEach(() => {
  mockGetToken.mockReset();
  mockSignOut.mockReset();
  mockCreateClient.mockClear();
  mockSession = { getToken: () => mockGetToken() };
});

it('gives Supabase the current Clerk session token on every request', async () => {
  const { clerk, supa } = await load();
  expect(supa.isSupabaseConfigured).toBe(true);
  const [url, key, options] = mockCreateClient.mock.calls[0] as [string, string, { accessToken: () => Promise<string | null> }];
  expect([url, key]).toEqual(['https://abc.supabase.co', 'anon-key-that-is-long-enough-xx']);
  expect(options.accessToken).toBe(clerk.getSessionToken);

  mockGetToken.mockResolvedValueOnce('jwt-1').mockResolvedValueOnce('jwt-2-refreshed');
  await expect(options.accessToken()).resolves.toBe('jwt-1');
  await expect(options.accessToken()).resolves.toBe('jwt-2-refreshed');
});

it('sends no token when signed out or when refreshing fails offline', async () => {
  const { clerk } = await load();
  mockSession = null;
  await expect(clerk.getSessionToken()).resolves.toBeNull();
  mockSession = { getToken: () => mockGetToken() };
  mockGetToken.mockRejectedValue(new Error('offline'));
  await expect(clerk.getSessionToken()).resolves.toBeNull();
});

it('signs out by ending the Clerk session', async () => {
  const { clerk } = await load();
  mockSignOut.mockImplementation(async () => {
    mockSession = null;
  });
  await expect(clerk.clerkSignOut()).resolves.toBeUndefined();
  expect(mockSignOut).toHaveBeenCalledTimes(1);
});

it('refuses to report a sign-out that did not happen (offline), so no session stays cached', async () => {
  const { clerk } = await load();
  mockSignOut.mockRejectedValue(new Error('offline'));
  await expect(clerk.clerkSignOut()).rejects.toThrow(/Couldn't sign out/);
  mockSignOut.mockResolvedValue(undefined); // "succeeded" but the session is still there
  await expect(clerk.clerkSignOut()).rejects.toThrow(/Couldn't sign out/);
});

it('clears local state after account deletion even if Clerk cannot be reached', async () => {
  const { clerk } = await load();
  mockSignOut.mockRejectedValue(new Error('offline'));
  await expect(clerk.clerkSignOutQuietly()).resolves.toBeUndefined();
});

it('runs in local mode without a Clerk key', async () => {
  jest.resetModules();
  process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY = '';
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const supa = require('@/services/supabase/client') as typeof import('@/services/supabase/client');
  expect(supa.isSupabaseConfigured).toBe(false);
  expect(supa.supabase).toBeNull();
});
