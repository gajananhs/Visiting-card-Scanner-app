import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import NewContactScreen from '@/app/(app)/contact/new';
import { startScanSession } from '@/features/scanner/session';
import { confirm } from '@/stores/dialogStore';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const value = (v: number) => ({ value: v, set: jest.fn() });
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    Easing: { in: () => undefined, quad: undefined },
    FadeInDown: { delay: () => ({ duration: () => undefined }) },
    useSharedValue: value,
    useAnimatedStyle: () => ({}),
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
  };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  usePreventRemove: () => jest.fn(),
}));
jest.mock('@/db', () => ({ contactsRepo: {}, eventsRepo: { getEvent: jest.fn() }, notesRepo: {} }));
jest.mock('@/hooks/useLiveQuery', () => ({ useLiveQuery: () => ({ data: null }) }));
jest.mock('@/features/scanner/session', () => ({ startScanSession: jest.fn() }));
jest.mock('@/stores/dialogStore', () => ({ confirm: jest.fn(), actionSheet: jest.fn() }));
// The editor is covered elsewhere; a stub lets the test make the draft dirty.
jest.mock('@/features/contacts/components/ContactDraftEditor', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    ContactDraftEditor: ({ onChange }: { onChange: (p: object) => void }) => (
      <Pressable testID="type-name" onPress={() => onChange({ fullName: 'Typed Name' })}>
        <Text>editor</Text>
      </Pressable>
    ),
  };
});

let mockParams: Record<string, string | undefined> = {};
const start = startScanSession as jest.Mock;
const ask = confirm as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

describe('Add New Contact → Scan Business Card', () => {
  it('starts a single-card scan session and opens the existing scanner', async () => {
    await render(<NewContactScreen />);
    await fireEvent.press(screen.getByTestId('scan-business-card'));
    expect(ask).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledWith({ eventId: null, batch: false });
    expect(router.replace).toHaveBeenCalledWith('/scan/camera');
  });

  it('asks before discarding typed details, and keeps them if the user says no', async () => {
    ask.mockResolvedValueOnce(false);
    await render(<NewContactScreen />);
    await fireEvent.press(screen.getByTestId('type-name'));
    await fireEvent.press(screen.getByTestId('scan-business-card'));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce(true);
    await fireEvent.press(screen.getByTestId('scan-business-card'));
    expect(start).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/scan/camera');
  });

  it('is hidden when the form was filled from a scanned QR code', async () => {
    mockParams = { prefill: JSON.stringify({ fullName: 'From QR', source: 'qr' }) };
    await render(<NewContactScreen />);
    expect(screen.queryByTestId('scan-business-card')).toBeNull();
  });
});
