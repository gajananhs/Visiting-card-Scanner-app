import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { scanFromURLAsync } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { openBrowserAsync } from 'expo-web-browser';
import { Platform, Share } from 'react-native';

import { ExistingQrSection } from '../components/ExistingQrSection';
import { useSavedLinks } from '../savedLinks';

// lucide ships ESM-only .mjs, which the shared Jest transform does not cover; icons are irrelevant here.
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// The sheet's open/close animation is irrelevant here and needs Reanimated's native runtime.
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const value = (v: number) => ({ value: v, set: jest.fn() });
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    Easing: { in: () => undefined, quad: undefined },
    useSharedValue: value,
    useAnimatedStyle: () => ({}),
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn().mockResolvedValue({ type: 'opened' }) }));
jest.mock('expo-camera', () => ({ scanFromURLAsync: jest.fn() }));
jest.mock('expo-media-library', () => ({ requestPermissionsAsync: jest.fn(), Asset: { create: jest.fn() } }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn().mockResolvedValue(true), shareAsync: jest.fn() }));
// The user's own cards, to show views for a saved link that points at one of them.
const mockCards = [{ id: 'c1', slug: 'OwnCardSlug12345', viewCount: 7 }];
jest.mock('@/hooks/useLiveQuery', () => ({ useLiveQuery: () => ({ data: mockCards, loading: false }) }));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

const scan = scanFromURLAsync as jest.Mock;
const pickerPermission = ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock;
const pickImage = ImagePicker.launchImageLibraryAsync as jest.Mock;

const press = (text: string | RegExp) => fireEvent.press(screen.getByText(text));

async function openChooser() {
  await render(<ExistingQrSection />);
  await press('Add Existing QR / Link');
}

beforeEach(() => {
  jest.clearAllMocks();
  useSavedLinks.setState({ items: [] });
  pickerPermission.mockResolvedValue({ granted: true });
  pickImage.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///gallery/qr.png' }] });
});

describe('Add Existing QR / Link', () => {
  it('is offered with both ways to add', async () => {
    await openChooser();
    expect(screen.getByText('Import QR code from gallery')).toBeTruthy();
    expect(screen.getByText('Paste a link')).toBeTruthy();
  });

  describe('importing a QR image', () => {
    it('decodes a valid QR code, previews it, and saves the original data on confirm', async () => {
      scan.mockResolvedValue([{ data: 'https://cards.example.com/c/AbC123?src=print' }]);
      await openChooser();
      await press('Import QR code from gallery');

      await screen.findByText('Save this?');
      expect(scan).toHaveBeenCalledWith('file:///gallery/qr.png', ['qr']);
      expect(screen.getByText('https://cards.example.com/c/AbC123?src=print')).toBeTruthy();
      expect(useSavedLinks.getState().items).toHaveLength(0); // nothing saved before confirming

      await press('Save to My Card');
      expect(useSavedLinks.getState().items).toMatchObject([
        { kind: 'qr', data: 'https://cards.example.com/c/AbC123?src=print' },
      ]);
      expect(screen.getByText('Saved QR codes & links')).toBeTruthy();
      expect(screen.getByText('cards.example.com/c/AbC123?src=print')).toBeTruthy();
    });

    it('shows a clear error for an image without a readable QR code', async () => {
      scan.mockResolvedValue([]);
      await openChooser();
      await press('Import QR code from gallery');

      expect(await screen.findByText(/No readable QR code was found/)).toBeTruthy();
      expect(screen.queryByText('Save this?')).toBeNull();
      expect(useSavedLinks.getState().items).toHaveLength(0);
    });

    it('shows an error when the image cannot be decoded at all', async () => {
      scan.mockRejectedValue(new Error('boom'));
      await openChooser();
      await press('Import QR code from gallery');
      expect(await screen.findByText(/couldn’t be read/)).toBeTruthy();
      expect(useSavedLinks.getState().items).toHaveLength(0);
    });

    it('does nothing when the gallery is dismissed', async () => {
      pickImage.mockResolvedValue({ canceled: true, assets: null });
      await openChooser();
      await press('Import QR code from gallery');
      await waitFor(() => expect(pickImage).toHaveBeenCalled());
      expect(scan).not.toHaveBeenCalled();
      expect(screen.queryByText('Save this?')).toBeNull();
    });

    it('explains when photo access is off', async () => {
      pickerPermission.mockResolvedValue({ granted: false });
      await openChooser();
      await press('Import QR code from gallery');
      expect(await screen.findByText(/Photo access is off/)).toBeTruthy();
      expect(pickImage).not.toHaveBeenCalled();
    });

    it('cancelling the preview saves nothing', async () => {
      scan.mockResolvedValue([{ data: 'https://example.com/x' }]);
      await openChooser();
      await press('Import QR code from gallery');
      await screen.findByText('Save this?');
      await press('Cancel');
      expect(useSavedLinks.getState().items).toHaveLength(0);
      expect(screen.queryByText('Save this?')).toBeNull();
    });
  });

  describe('adding a link manually', () => {
    const typeLink = async (value: string) => {
      await openChooser();
      await press('Paste a link');
      await fireEvent.changeText(screen.getByPlaceholderText('https://example.com/your-card'), value);
      await press('Preview');
    };

    it('validates, previews and saves a valid link', async () => {
      await typeLink('example.com/priya');
      await screen.findByText('Save this?');
      expect(screen.getByText('https://example.com/priya')).toBeTruthy();
      await press('Save to My Card');
      expect(useSavedLinks.getState().items).toMatchObject([{ kind: 'link', data: 'https://example.com/priya' }]);
    });

    it('rejects an invalid link with a message and does not save', async () => {
      await typeLink('not a link');
      expect(await screen.findByText('A link can’t contain spaces.')).toBeTruthy();
      expect(screen.queryByText('Save this?')).toBeNull();
      expect(useSavedLinks.getState().items).toHaveLength(0);
    });

    it('rejects non-web links', async () => {
      await typeLink('javascript:alert(1)');
      expect(await screen.findByText(/Only web links starting with http/)).toBeTruthy();
      expect(useSavedLinks.getState().items).toHaveLength(0);
    });

    it('does not save the same link twice', async () => {
      useSavedLinks.getState().add('link', 'https://example.com/priya');
      await typeLink('https://example.com/priya');
      await screen.findByText('Save this?');
      await press('Save to My Card');
      expect(useSavedLinks.getState().items).toHaveLength(1);
    });
  });

  describe('saved entries', () => {
    it('shows the QR code, copies the link and opens it', async () => {
      useSavedLinks.getState().add('qr', 'https://example.com/me');
      await render(<ExistingQrSection />);
      await press('example.com/me');

      await screen.findByText('Saved QR / link');
      expect(screen.getByLabelText('QR code for example.com/me')).toBeTruthy();
      expect(screen.getByText('https://example.com/me')).toBeTruthy();

      await press('Copy link');
      await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith('https://example.com/me'));
      await press('Open link');
      await waitFor(() => expect(openBrowserAsync).toHaveBeenCalledWith('https://example.com/me'));
    });

    it('does not offer Open link for QR data that is not a web link', async () => {
      useSavedLinks.getState().add('qr', 'WIFI:S:Cafe;T:WPA;P:secret;;');
      await render(<ExistingQrSection />);
      await press(/WIFI:S:Cafe/);
      await screen.findByText('Saved QR / link');
      expect(screen.getByText('Copy')).toBeTruthy();
      expect(screen.queryByText('Open link')).toBeNull();
    });
  });

  describe('sharing a saved entry', () => {
    it('opens the native share sheet with the saved link', async () => {
      const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
      useSavedLinks.getState().add('link', 'https://example.com/me');
      await render(<ExistingQrSection />);
      await press('example.com/me');
      await screen.findByText('Saved QR / link');
      expect(screen.getByText('Share QR image')).toBeTruthy();
      expect(screen.getByText('Save QR to gallery')).toBeTruthy();
      await press('Share link');
      const link = 'https://example.com/me';
      await waitFor(() =>
        expect(share).toHaveBeenCalledWith(Platform.OS === 'ios' ? { url: link } : { message: link }, { dialogTitle: 'Share link' }),
      );
    });

    it('shows views when the link is one of your own Tessera cards', async () => {
      // App deep link form of the card link (the https form depends on the build's card site).
      useSavedLinks.getState().add('qr', 'tessera://c/OwnCardSlug12345');
      await render(<ExistingQrSection />);
      expect(screen.getByText(/Imported QR code · 7 views/)).toBeTruthy();
      await press('tessera://c/OwnCardSlug12345');
      await screen.findByText('Card views');
      expect(screen.getByText('7')).toBeTruthy();
    });

    it('shows the date for links that are not your cards', async () => {
      useSavedLinks.getState().add('link', 'https://example.com/other');
      await render(<ExistingQrSection />);
      expect(screen.queryByText(/views/)).toBeNull();
    });
  });
});
