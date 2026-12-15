import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import NewCardScreen from '@/app/(app)/cards/new';
import { TEMPLATES } from '@/features/cards/model';
import { createCardFromForm } from '@/features/cards/service';

// lucide ships ESM-only .mjs, which the shared Jest transform does not cover; icons are irrelevant here.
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
  usePreventRemove: () => jest.fn(),
}));
jest.mock('@/features/cards/images', () => ({ pickCardImage: jest.fn() }));
jest.mock('@/services/files', () => ({ deleteFileQuietly: jest.fn() }));
jest.mock('@/features/cards/service', () => {
  const actual = jest.requireActual('@/features/cards/model');
  return {
    createCardFromForm: jest.fn().mockResolvedValue('new-id'),
    draftCard: () => ({
      id: 'draft',
      kind: 'personal',
      label: 'My card',
      slug: '',
      isActive: true,
      isPrimary: false,
      ...actual.cardDefaults(),
      photoLocalUri: null,
      photoUrl: null,
      logoLocalUri: null,
      logoUrl: null,
      viewCount: 0,
      createdAt: '2026-12-12T00:00:00.000Z',
      updatedAt: '2026-12-12T00:00:00.000Z',
      deletedAt: null,
    }),
  };
});

const create = createCardFromForm as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe('Create New Card flow', () => {
  it('offers every template with a live preview', async () => {
    await render(<NewCardScreen />);
    for (const t of TEMPLATES) expect(screen.getByText(t.name)).toBeTruthy();
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(8);
    expect(screen.getAllByLabelText(/^Business card:/).length).toBe(TEMPLATES.length);
  });

  it('walks template → details → preview and saves only on confirm', async () => {
    await render(<NewCardScreen />);
    await fireEvent.press(screen.getByTestId('template-tech'));
    await fireEvent.press(screen.getByTestId('next-step'));

    await fireEvent.changeText(await screen.findByPlaceholderText('e.g. Priya Sharma'), 'Test Person');
    await fireEvent.changeText(screen.getByPlaceholderText('e.g. Founder & CEO'), 'QA Lead');
    await fireEvent.changeText(screen.getByPlaceholderText('Office address'), '12 Private Road');
    await fireEvent.press(screen.getByTestId('next-step'));

    await screen.findByText('What people see');
    expect(create).not.toHaveBeenCalled();
    // address is private by default and is shown as such before saving
    const previews = screen.getAllByLabelText(/^Business card:/).map((n) => String(n.props.accessibilityLabel));
    expect(previews).toHaveLength(2); // your card + what people see
    expect(previews[0]).toContain('12 Private Road');
    expect(previews[1]).not.toContain('12 Private Road');
    expect(previews[1]).toContain('Test Person');
    expect(screen.getAllByText('Private').length).toBeGreaterThan(0);
    expect(screen.getByText('Template: Tech Professional')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('save-card'));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const values = create.mock.calls[0][0];
    expect(values.theme.templateId).toBe('tech');
    expect(values.fields.fullName).toBe('Test Person');
    expect(values.visibility.address).toBe(false);
  });

  it('does not leave the details step without a name', async () => {
    await render(<NewCardScreen />);
    await fireEvent.press(screen.getByTestId('next-step'));
    await screen.findByPlaceholderText('e.g. Priya Sharma');
    await fireEvent.press(screen.getByTestId('next-step'));
    await waitFor(() => expect(screen.queryByText('What people see')).toBeNull());
    expect(await screen.findByText('Your name is shown on the card')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });
});
