import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import EditEventScreen from '@/app/(app)/events/edit';
import { eventsRepo } from '@/db';
import { scanEventPoster } from '@/features/events/posterScan';
import { actionSheet, confirm } from '@/stores/dialogStore';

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
  useLocalSearchParams: () => ({}),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/features/events/components/EventQrScanner', () => ({ EventQrScanner: () => null }));
jest.mock('@/features/reminders/components/DateTimeField', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    DateTimeField: ({ label, value }: { label: string; value: Date | null }) => (
      <Text>{`${label}: ${value ? `${value.getFullYear()}-${value.getMonth() + 1}-${value.getDate()}` : 'none'}`}</Text>
    ),
  };
});
jest.mock('@/db', () => ({
  eventsRepo: { createEvent: jest.fn().mockResolvedValue('ev1'), listEventCategories: jest.fn().mockResolvedValue([]), getEvent: jest.fn() },
}));
jest.mock('@/hooks/useLiveQuery', () => ({ useLiveQuery: () => ({ data: [] }) }));
jest.mock('@/features/events/posterScan', () => ({
  scanEventPoster: jest.fn(),
  keepPoster: jest.fn().mockResolvedValue('file:///kept/poster.jpg'),
}));
jest.mock('@/services/files', () => ({ deleteFileQuietly: jest.fn() }));
jest.mock('@/stores/dialogStore', () => ({ confirm: jest.fn(), actionSheet: jest.fn() }));

const scan = scanEventPoster as jest.Mock;
const sheet = actionSheet as jest.Mock;
const ask = confirm as jest.Mock;
const create = eventsRepo.createEvent as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

describe('Create Event → Scan Event Poster / QR', () => {
  it('fills the form from a poster, flags what is missing, and saves the poster and links', async () => {
    sheet.mockResolvedValueOnce('library');
    scan.mockResolvedValueOnce({
      ok: true,
      imageUri: 'file:///tmp/poster.jpg',
      textFound: true,
      scan: {
        name: 'Sample Maker Fair',
        organizer: 'Example Guild',
        startsOn: '2027-03-14',
        startTime: '10:00',
        endTime: '18:00',
        venue: 'Example Hall',
        registrationUrl: 'https://forms.gle/Abc123',
        links: ['https://forms.gle/Abc123'],
        notes: [],
      },
    });
    await render(<EditEventScreen />);
    await fireEvent.press(screen.getByTestId('scan-event-poster'));

    await screen.findByTestId('scan-review');
    expect(scan).toHaveBeenCalledWith('library');
    expect(screen.getByDisplayValue('Sample Maker Fair')).toBeTruthy();
    expect(screen.getByDisplayValue('Example Guild')).toBeTruthy();
    expect(screen.getByDisplayValue('10:00')).toBeTruthy();
    expect(screen.getByText('Starts: 2027-3-14')).toBeTruthy();
    // City was not on the poster: it is listed as missing, not invented.
    expect(screen.getByText('Missing: City')).toBeTruthy();
    expect(screen.getAllByText('Not found').length).toBe(1);

    await fireEvent.press(screen.getByText('Create event'));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toMatchObject({
      name: 'Sample Maker Fair',
      organizer: 'Example Guild',
      location: 'Example Hall',
      city: '',
      startTime: '10:00',
      endTime: '18:00',
      registrationUrl: 'https://forms.gle/Abc123',
      posterLocalUri: 'file:///kept/poster.jpg',
    });
  });

  it('never opens a scanned link without confirmation', async () => {
    sheet.mockResolvedValueOnce('camera');
    scan.mockResolvedValueOnce({
      ok: true,
      imageUri: 'file:///tmp/p.jpg',
      textFound: true,
      scan: { name: 'Meetup', website: 'https://example.org', links: ['https://example.org'], notes: [] },
    });
    await render(<EditEventScreen />);
    await fireEvent.press(screen.getByTestId('scan-event-poster'));
    await screen.findByTestId('scan-review');
    expect(Linking.openURL).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByText('Preview'));
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Open example.org?' }));
    expect(Linking.openURL).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce(true);
    await fireEvent.press(screen.getByText('Preview'));
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith('https://example.org'));
  });

  it('reports a failed read without changing the form', async () => {
    sheet.mockResolvedValueOnce('library');
    scan.mockResolvedValueOnce({ ok: false, reason: 'failed', message: 'On-device text recognition is not available in this build.' });
    await render(<EditEventScreen />);
    await fireEvent.press(screen.getByTestId('scan-event-poster'));
    await waitFor(() => expect(scan).toHaveBeenCalled());
    expect(screen.queryByTestId('scan-review')).toBeNull();
  });
});
