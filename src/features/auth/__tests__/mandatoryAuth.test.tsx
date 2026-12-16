import { Slot } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import AppLayout from '@/app/(app)/_layout';
import { RootNavigator } from '@/components/navigation/RootNavigator';
import { hasForeignData } from '@/features/account/ownership';
import { useAuthStore } from '@/stores/authStore';

import { gateFor } from '../gate';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// expo-router's test harness installs its own Reanimated mock, which has no
// createAnimatedComponent; the pressable animation is irrelevant here.
jest.mock('@/components/ui/Pressable', () => {
  const { Pressable } = jest.requireActual('react-native');
  return { ScalePressable: Pressable };
});
jest.mock('@/components/ui/ToastHost', () => ({ ToastHost: () => null }));
jest.mock('@/components/ui/DialogHost', () => ({ DialogHost: () => null }));
jest.mock('@/services/clerk', () => ({ isClerkConfigured: true, clerkSignOut: jest.fn(), clerkSignOutQuietly: jest.fn() }));
jest.mock('@/services/supabase/client', () => ({ supabase: null, isSupabaseConfigured: true }));
jest.mock('@/features/account/ownership', () => ({ hasForeignData: jest.fn(), removeForeignData: jest.fn() }));

const foreign = hasForeignData as jest.Mock;
const USER = { id: 'user_2TestUserAAAAAAAAAAAAAAAAA', email: 'test@example.com', fullName: 'Test User' };

/** Root layout wired exactly like the app: the gate follows the auth store. */
function Root() {
  const status = useAuthStore((s) => s.status);
  return <RootNavigator gate={gateFor(status, { clerkConfigured: true })} />;
}

const stub = (label: string) => {
  const Screen = () => <Text>{label}</Text>;
  Screen.displayName = label;
  return Screen;
};

const ROUTES = {
  _layout: Root,
  onboarding: stub('ONBOARDING'),
  'auth/callback': stub('CALLBACK'),
  '(app)/_layout': AppLayout,
  '(app)/(tabs)/_layout': () => <Slot />,
  '(app)/(tabs)/index': stub('HOME'),
  '(app)/contact/[id]': stub('CONTACT DETAIL'),
  '(app)/cards/[id]/share': stub('CARD SHARE'),
  '(app)/settings/privacy': stub('PRIVACY SETTINGS'),
  '(app)/c/[slug]': stub('PUBLIC CARD IN APP'),
  '(app)/events/join': stub('JOIN EVENT'),
  '(app)/events/shared/[id]': stub('SHARED EVENT'),
};

beforeEach(() => {
  foreign.mockReset().mockResolvedValue(false);
  useAuthStore.setState({ status: 'signedOut', user: null });
});

describe('mandatory Google sign-in', () => {
  it('opens on onboarding when signed out', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });
    expect(await screen.findByText('ONBOARDING')).toBeTruthy();
    expect(screen.queryByText('HOME')).toBeNull();
  });

  it.each([
    '/contact/abc',
    '/cards/abc/share',
    '/settings/privacy',
    '/c/SomeSlug12345',
    `/events/join?token=${'ab'.repeat(32)}`,
    '/events/shared/e0000000-0000-0000-0000-00000000000a',
  ])(
    'a deep link to %s cannot bypass sign-in',
    async (url) => {
      await renderRouter(ROUTES, { initialUrl: url });
      expect(await screen.findByText('ONBOARDING')).toBeTruthy();
      for (const t of ['HOME', 'CONTACT DETAIL', 'CARD SHARE', 'PRIVACY SETTINGS', 'PUBLIC CARD IN APP']) {
        expect(screen.queryByText(t)).toBeNull();
      }
    },
  );

  it('never shows the app while Clerk is still restoring the session', async () => {
    useAuthStore.setState({ status: 'initializing', user: null });
    await renderRouter(ROUTES, { initialUrl: '/contact/abc' });
    expect(screen.queryByText('CONTACT DETAIL')).toBeNull();
    expect(screen.queryByText('HOME')).toBeNull();
  });

  it('goes to Home after signing in', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });
    await screen.findByText('ONBOARDING');
    await act(async () => useAuthStore.getState().setSession('signedIn', USER));
    expect(await screen.findByText('HOME')).toBeTruthy();
    expect(screen).toHavePathname('/');
  });

  it('opens deep links normally once signed in', async () => {
    useAuthStore.setState({ status: 'signedIn', user: USER });
    await renderRouter(ROUTES, { initialUrl: '/contact/abc' });
    expect(await screen.findByText('CONTACT DETAIL')).toBeTruthy();
  });

  it('returns to sign-in when the session ends (sign-out, expiry or revocation)', async () => {
    useAuthStore.setState({ status: 'signedIn', user: USER });
    await renderRouter(ROUTES, { initialUrl: '/settings/privacy' });
    await screen.findByText('PRIVACY SETTINGS');
    await act(async () => useAuthStore.getState().setSession('signedOut', null));
    expect(await screen.findByText('ONBOARDING')).toBeTruthy();
    expect(screen.queryByText('PRIVACY SETTINGS')).toBeNull();
  });

  it("keeps another account's data on this phone hidden until it is removed", async () => {
    foreign.mockResolvedValue(true);
    useAuthStore.setState({ status: 'signedIn', user: USER });
    await renderRouter(ROUTES, { initialUrl: '/' });
    expect(await screen.findByText('Data from another account')).toBeTruthy();
    expect(screen.queryByText('HOME')).toBeNull();
    expect(foreign).toHaveBeenCalledWith(USER.id);
  });
});

describe('gateFor', () => {
  it('unlocks the app only for an active session', () => {
    expect(gateFor('signedIn', { clerkConfigured: true })).toBe('app');
    expect(gateFor('signedOut', { clerkConfigured: true })).toBe('auth');
    expect(gateFor('initializing', { clerkConfigured: true })).toBe('loading');
    expect(gateFor('initializing', { clerkConfigured: true, timedOut: true })).toBe('auth');
    // A build without Clerk can never be used without signing in.
    expect(gateFor('signedIn', { clerkConfigured: false })).toBe('auth');
  });
});
