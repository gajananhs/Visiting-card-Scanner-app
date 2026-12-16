import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import JoinEventScreen from '@/app/(app)/events/join';
import { acceptInvitation, previewInvitation } from '@/features/events/shared/api';
import { handleScannedQr } from '@/features/scanner/qr';
import { router } from 'expo-router';

const TOKEN = 'c0ffee'.repeat(10) + 'beef';
let mockParams: Record<string, string> = {};

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  // Layout animations are chainable builders (FadeIn.duration(200).delay(50)…).
  const builder: unknown = new Proxy(() => builder, { get: () => builder, apply: () => builder });
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    FadeIn: builder,
    FadeInDown: builder,
    FadeInUp: builder,
    ZoomIn: builder,
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: () => ({}),
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
  };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/features/events/components/EventQrScanner', () => ({ EventQrScanner: () => null }));
jest.mock('@/features/events/shared/api', () => ({
  previewInvitation: jest.fn(),
  acceptInvitation: jest.fn(),
  SharedEventError: class extends Error {},
}));
jest.mock('@/stores/settingsStore', () => ({ getSettings: () => ({ defaultCountry: 'IN' }) }));
jest.mock('@/stores/dialogStore', () => ({ actionSheet: jest.fn(), confirm: jest.fn() }));

const preview = previewInvitation as jest.Mock;
const accept = acceptInvitation as jest.Mock;

const valid = {
  status: 'valid',
  expiresAt: '2027-01-27T00:00:00Z',
  ownerName: 'Asha',
  memberCount: 3,
  event: {
    id: 'e0000000-0000-0000-0000-00000000000a',
    name: 'Expo 2027',
    location: 'Hall 4',
    city: 'Bengaluru',
    address: '',
    startsOn: '2027-01-20T00:00:00Z',
    endsOn: null,
    startTime: '',
    endTime: '',
    organizer: 'Canares',
    description: '',
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

describe('joining an event from an invitation', () => {
  it('scanning an invitation QR only opens the Join screen', async () => {
    await expect(handleScannedQr(`tessera://events/join?token=${TOKEN}`)).resolves.toBe(true);
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/events/join', params: { token: TOKEN } });
    expect(accept).not.toHaveBeenCalled();
  });

  it('shows the event, name of the organizer and members, and joins only after Accept', async () => {
    mockParams = { token: TOKEN };
    preview.mockResolvedValue(valid);
    accept.mockResolvedValue(valid.event.id);
    await render(<JoinEventScreen />);
    expect(await screen.findByText('Expo 2027')).toBeTruthy();
    expect(screen.getByText('Hall 4, Bengaluru')).toBeTruthy();
    expect(screen.getByText('Organized by Asha')).toBeTruthy();
    expect(screen.getByText('3 members')).toBeTruthy();
    expect(accept).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('accept-invite'));
    await waitFor(() => expect(accept).toHaveBeenCalledWith(TOKEN));
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/events/shared/[id]', params: { id: valid.event.id } });
  });

  it('declining changes nothing', async () => {
    mockParams = { token: TOKEN };
    preview.mockResolvedValue(valid);
    await render(<JoinEventScreen />);
    await fireEvent.press(await screen.findByTestId('decline-invite'));
    expect(accept).not.toHaveBeenCalled();
    expect(router.back).toHaveBeenCalled();
  });

  it.each([
    ['expired', 'Invitation expired'],
    ['revoked', 'Invitation revoked'],
    ['invalid', 'Invitation not found'],
    ['used_up', 'Invitation already used'],
    ['removed', 'You were removed from this event'],
  ])('a %s invitation cannot be accepted', async (status, title) => {
    mockParams = { token: TOKEN };
    preview.mockResolvedValue({ status });
    await render(<JoinEventScreen />);
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.queryByTestId('accept-invite')).toBeNull();
    expect(screen.queryByText('Expo 2027')).toBeNull();
  });

  it('a pasted code is checked before anything is shown', async () => {
    preview.mockResolvedValue(valid);
    await render(<JoinEventScreen />);
    await fireEvent.changeText(screen.getByTestId('invite-code-input'), 'not a code');
    await fireEvent.press(screen.getByTestId('invite-code-continue'));
    expect(preview).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('invite-code-input'), `tessera://events/join?token=${TOKEN}`);
    await fireEvent.press(screen.getByTestId('invite-code-continue'));
    await waitFor(() => expect(preview).toHaveBeenCalledWith(TOKEN));
    expect(await screen.findByTestId('accept-invite')).toBeTruthy();
    expect(accept).not.toHaveBeenCalled();
  });
});
