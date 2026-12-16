/**
 * Scenario B end to end inside the app: a fresh install recovers the
 * invitation, the sign-in screen says what will happen, and once signed in the
 * app joins through the server and opens the event dashboard by itself.
 */
import { render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { acceptInvitation, previewInvitation, publicInvitationPreview } from '../api';
import { captureDeferredInvite, resetDeferredInviteStateForTests, savePendingInvite, usePendingInviteStore } from '../deferred';
import { PendingInviteBanner } from '../PendingInviteBanner';
import { PendingInviteHandler } from '../PendingInviteHandler';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-native-community/netinfo', () => ({ addEventListener: jest.fn(() => jest.fn()) }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const builder: unknown = new Proxy(() => builder, { get: () => builder, apply: () => builder });
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    FadeIn: builder,
    FadeInDown: builder,
    FadeInUp: builder,
    ZoomIn: builder,
    Easing: builder,
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: () => ({}),
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
  };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('../api', () => ({
  previewInvitation: jest.fn(),
  acceptInvitation: jest.fn(),
  publicInvitationPreview: jest.fn(),
  SharedEventError: class extends Error {},
}));

const TOKEN = 'ab'.repeat(32);
const EVENT_ID = 'e0000000-0000-0000-0000-00000000000a';
const event = {
  id: EVENT_ID,
  name: 'Expo 2027',
  location: 'Hall 4',
  city: 'Bengaluru',
  address: '',
  startsOn: null,
  endsOn: null,
  startTime: '',
  endTime: '',
  organizer: 'Canares',
  description: '',
};

beforeEach(async () => {
  jest.clearAllMocks();
  await resetDeferredInviteStateForTests();
});

it('fresh install from Google Play: invitation recovered, explained at sign-in, joined after sign-in', async () => {
  // 1. First launch, signed out: the Play install referrer carries the invitation.
  await captureDeferredInvite({
    installReferrer: async () => `utm_source=invite&invite=${TOKEN}`,
    hasClipboardText: async () => false,
    clipboardText: async () => '',
  });

  // 2. The sign-in screen says what happens next (public, token-gated preview).
  (publicInvitationPreview as jest.Mock).mockResolvedValue({ status: 'valid', expiresAt: '', singleUse: false, inviterName: 'Asha', event });
  const banner = await render(<PendingInviteBanner />);
  expect(await screen.findByText(/added to “Expo 2027” automatically/)).toBeTruthy();
  expect(publicInvitationPreview).toHaveBeenCalledWith(TOKEN);
  await banner.unmount();

  // 3. Signed in: the handler validates with the server, joins and opens the dashboard.
  (previewInvitation as jest.Mock).mockResolvedValue({ status: 'valid', expiresAt: '', ownerName: 'Asha', memberCount: 1, event });
  (acceptInvitation as jest.Mock).mockResolvedValue(EVENT_ID);
  await render(<PendingInviteHandler />);
  await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: '/events/shared/[id]', params: { id: EVENT_ID } }));
  expect(acceptInvitation).toHaveBeenCalledTimes(1);
  expect(acceptInvitation).toHaveBeenCalledWith(TOKEN);
  expect(usePendingInviteStore.getState().pending).toBeNull();
});

it('an invitation link opened while signed out shows the Join screen after sign-in (no auto-join)', async () => {
  await savePendingInvite(TOKEN, 'link', false);
  (publicInvitationPreview as jest.Mock).mockResolvedValue({ status: 'valid', expiresAt: '', singleUse: false, inviterName: 'Asha', event });
  const banner = await render(<PendingInviteBanner />);
  expect(await screen.findByText(/choose whether to join/)).toBeTruthy();
  await banner.unmount();

  await render(<PendingInviteHandler />);
  await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: '/events/join', params: { token: TOKEN } }));
  expect(acceptInvitation).not.toHaveBeenCalled();
  expect(previewInvitation).not.toHaveBeenCalled();
});

it('nothing pending: the handler does nothing', async () => {
  await render(<PendingInviteHandler />);
  await new Promise((r) => setTimeout(r, 600));
  expect(router.push).not.toHaveBeenCalled();
  expect(screen.queryByTestId('pending-invite-banner')).toBeNull();
});
