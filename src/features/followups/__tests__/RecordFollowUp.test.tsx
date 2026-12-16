import { fireEvent, render, screen } from '@testing-library/react-native';

import RecordFollowUpScreen from '@/app/(app)/follow-up/new';
import { recordContactFollowUp, recordTeamFollowUp } from '@/features/followups/service';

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
  const builder: unknown = new Proxy(() => builder, { get: () => builder, apply: () => builder });
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    FadeIn: builder,
    FadeInDown: builder,
    Easing: builder,
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: () => ({}),
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
  };
});
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
}));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('@/features/contacts/hooks', () => ({
  MODAL_EDGES: [],
  useContact: (id?: string) => ({
    data: id ? { id, fullName: 'Priya Sharma', company: 'Acme', leadStatus: 'contacted', emails: [], phones: [] } : null,
    loading: false,
  }),
}));
jest.mock('@/features/followups/hooks', () => {
  const none = { status: 'pending', lastFollowUpAt: null, nextFollowUpAt: null, lastActorName: '', records: 0 };
  return {
    useContactFollowUps: () => ({ records: [], current: none, loading: false, error: null }),
    useSharedFollowUps: () => ({ records: [], current: none, access: 'ok', refresh: jest.fn() }),
  };
});
jest.mock('@/features/followups/service', () => ({
  recordContactFollowUp: jest.fn(async () => ({
    id: 'f1',
    previousStatus: 'pending',
    reminderId: null,
    notified: false,
    leadStatusChanged: true,
  })),
  recordTeamFollowUp: jest.fn(async () => ({
    id: 'f2',
    previousStatus: 'pending',
    reminderId: null,
    notified: false,
    leadStatusChanged: false,
  })),
}));
jest.mock('@/features/events/shared/api', () => ({
  cachedSharedEvents: async () => [{ eventId: 'e0000000-0000-0000-0000-00000000000a', name: 'Expo 2027' }],
  isUuid: (v: string) => /^[0-9a-f-]{36}$/.test(v),
}));
jest.mock('@/stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { id: 'user_A' } }) }));

beforeEach(() => jest.clearAllMocks());

describe('record a follow-up', () => {
  it('private contact: requires an outcome, then saves it and offers to move the lead stage forward', async () => {
    mockParams = { contactId: 'c1' };
    await render(<RecordFollowUpScreen />);
    await fireEvent.press(screen.getByText('Save follow-up'));
    expect(screen.getByText('Choose the outcome of this follow-up.')).toBeTruthy();
    expect(recordContactFollowUp).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Converted to lead'));
    expect(screen.getByText('Move lead stage to Qualified')).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('What was discussed, what was agreed'), 'Wants a demo');
    await fireEvent.press(screen.getByText('Save follow-up'));
    expect(recordContactFollowUp).toHaveBeenCalledWith(
      'c1',
      'Priya Sharma',
      expect.objectContaining({ status: 'lead', notes: 'Wants a demo', nextFollowUpAt: null, updateLeadTo: 'qualified' }),
    );
  });

  it('shared card: saves a team record with the event, tells who can see it, and never touches the lead stage', async () => {
    mockParams = {
      eventId: 'e0000000-0000-0000-0000-00000000000a',
      sharedContactId: '5c000000-0000-0000-0000-000000000001',
      name: 'ABC Technologies',
    };
    await render(<RecordFollowUpScreen />);
    expect(screen.getByText(/Shared with the members of/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Follow-up required'));
    expect(screen.queryByText(/Move lead stage/)).toBeNull();
    // "Follow-up required" suggests a next date and offers a reminder.
    expect(screen.getByText('Remind me')).toBeTruthy();
    await fireEvent.press(screen.getByText('Save follow-up'));
    expect(recordTeamFollowUp).toHaveBeenCalledWith(
      'e0000000-0000-0000-0000-00000000000a',
      '5c000000-0000-0000-0000-000000000001',
      [],
      expect.objectContaining({ contactName: 'ABC Technologies' }),
      expect.objectContaining({ status: 'follow_up_required', remind: true, nextFollowUpAt: expect.any(Date) }),
    );
  });
});
