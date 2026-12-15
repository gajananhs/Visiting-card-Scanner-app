import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Onboarding from '@/app/onboarding';
import { useSettingsStore } from '@/stores/settingsStore';

const mockSignIn = jest.fn();

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const value = (v: number) => ({ value: v, set: jest.fn() });
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    FadeIn: { delay: () => undefined },
    FadeInDown: { duration: () => undefined, delay: () => ({ duration: () => undefined }) },
    useSharedValue: value,
    useAnimatedStyle: () => ({}),
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
  };
});
jest.mock('@/services/clerk', () => ({ isClerkConfigured: true }));
jest.mock('@/features/auth/useGoogleSignIn', () => ({ useGoogleSignIn: () => mockSignIn }));

beforeEach(() => {
  mockSignIn.mockReset();
  useSettingsStore.setState({ hasOnboarded: false });
});

describe('onboarding', () => {
  it('introduces the app and ends at a required Google sign-in', async () => {
    await render(<Onboarding />);
    expect(screen.getByText('Event Card Scanner by Canares')).toBeTruthy();
    // No way into the app from the intro: skipping only skips the slides.
    expect(screen.queryByText(/^Skip$/)).toBeNull();
    expect(screen.queryByText(/guest|without (an )?account|start using/i)).toBeNull();
    await fireEvent.press(screen.getByTestId('skip-intro'));

    expect(screen.getByTestId('continue-with-google')).toBeTruthy();
    expect(screen.getByText('Event Card Scanner by Canares')).toBeTruthy();
    for (const f of [
      'Scan business cards',
      'Save and organise contacts',
      'Manage event leads',
      'Create and share digital business cards',
      'Track follow-ups',
    ]) {
      expect(screen.getByText(f)).toBeTruthy();
    }
    expect(screen.queryByText(/skip|later|not now|guest/i)).toBeNull();
    expect(screen.queryByPlaceholderText(/email|password/i)).toBeNull();
  });

  it('starts at sign-in for people who have seen the intro (e.g. after signing out)', async () => {
    useSettingsStore.setState({ hasOnboarded: true });
    await render(<Onboarding />);
    expect(screen.getByTestId('continue-with-google')).toBeTruthy();
  });

  it('stays on the sign-in step when Google is cancelled or fails', async () => {
    useSettingsStore.setState({ hasOnboarded: true });
    await render(<Onboarding />);
    mockSignIn.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByTestId('continue-with-google'));
    expect(await screen.findByText(/cancelled/)).toBeTruthy();

    mockSignIn.mockRejectedValueOnce(new Error('No connection. Check your internet and try again.'));
    await fireEvent.press(screen.getByTestId('continue-with-google'));
    expect(await screen.findByText('No connection. Check your internet and try again.')).toBeTruthy();
    expect(screen.getByTestId('continue-with-google')).toBeTruthy();
  });

  it('one button signs up new users and signs in returning ones; the app opens once Clerk has a session', async () => {
    await render(<Onboarding />);
    await fireEvent.press(screen.getByTestId('skip-intro'));
    mockSignIn.mockResolvedValueOnce(true);
    await fireEvent.press(screen.getByTestId('continue-with-google'));
    await waitFor(() => expect(useSettingsStore.getState().hasOnboarded).toBe(true));
    expect(mockSignIn).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/account is created automatically/)).toBeTruthy();
  });
});
