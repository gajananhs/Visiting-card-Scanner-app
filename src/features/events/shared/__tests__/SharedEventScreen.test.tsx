import { fireEvent, render, screen } from '@testing-library/react-native';

import SharedEventScreen from '@/app/(app)/events/shared/[id]';
import { useSharedEventData, type SharedEventData } from '@/features/events/shared/hooks';
import { useScanStore } from '@/stores/scanStore';
import { router } from 'expo-router';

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
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: () => ({}),
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
  };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ id: 'e0000000-0000-0000-0000-00000000000a' }),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/features/events/shared/hooks', () => ({ useSharedEventData: jest.fn() }));
jest.mock('@/features/events/shared/SharedCardThumb', () => ({ SharedCardThumb: () => null }));
jest.mock('@/features/events/shared/api', () => ({
  describeActivity: (a: { actorName: string; subjectName: string }) => `${a.actorName} shared ${a.subjectName}`,
  invitationState: () => 'active',
  leaveEvent: jest.fn(),
  removeMember: jest.fn(),
  revokeInvitation: jest.fn(),
}));
jest.mock('@/stores/dialogStore', () => ({ actionSheet: jest.fn(), confirm: jest.fn() }));
jest.mock('@/stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { id: 'user_A' } }) }));

const hook = useSharedEventData as jest.Mock;
const now = new Date().toISOString();

function data(role: 'owner' | 'member', over: Partial<SharedEventData> = {}): SharedEventData {
  return {
    access: 'ok',
    summary: {
      eventId: 'e0000000-0000-0000-0000-00000000000a',
      name: 'Expo 2027',
      location: 'Hall 4',
      city: 'Bengaluru',
      address: '',
      description: '',
      organizer: '',
      startsOn: null,
      endsOn: null,
      startTime: '',
      endTime: '',
      role,
      ownerId: 'user_A',
      ownerName: 'Asha',
      memberCount: 2,
      contactCount: 1,
      joinedAt: now,
      lastActivityAt: now,
    },
    members: [
      { userId: 'user_A', role: 'owner', status: 'active', displayName: 'Asha', joinedAt: now, invitedBy: null },
      { userId: 'user_B', role: 'member', status: 'active', displayName: 'Bala', joinedAt: now, invitedBy: 'user_A' },
    ],
    names: new Map([
      ['user_A', 'Asha'],
      ['user_B', 'Bala'],
    ]),
    contacts: [
      {
        contact: {
          id: 's1',
          eventId: 'e1',
          userId: 'user_B',
          sourceContactId: null,
          fullName: 'Priya Sharma',
          company: 'Acme',
          jobTitle: 'CTO',
          department: '',
          phones: [],
          emails: [],
          websites: [],
          address: { street: '', city: '', state: '', postalCode: '', country: '' },
          leadStatus: 'new',
          cardImagePath: null,
          cardImageLocalUri: null,
          scannedAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        pending: false,
        mine: false,
      },
    ],
    activity: [
      {
        id: 1,
        kind: 'contact_shared',
        userId: 'user_B',
        actorName: 'Bala',
        subjectName: 'Priya Sharma',
        sharedContactId: 's1',
        createdAt: now,
        details: {},
      },
    ],
    invitations: [],
    followUps: {
      totals: { cards: 1, followedUp: 1, followUps: 2, overdue: 0, byStatus: { discussing: 1 } },
      statuses: [],
      members: [
        { userId: 'user_A', name: 'Asha', role: 'owner', status: 'active', cardsScanned: 0, followUps: 1, conversions: 0 },
        { userId: 'user_B', name: 'Bala', role: 'member', status: 'active', cardsScanned: 1, followUps: 1, conversions: 1 },
      ],
      contacts: [{ id: 's1', status: 'discussing', lastFollowUpAt: now, nextFollowUpAt: null, lastActorName: 'Asha', records: 2 }],
      generatedAt: now,
    },
    pendingFollowUps: [],
    statusOf: (id: string) =>
      id === 's1'
        ? { status: 'discussing', lastFollowUpAt: now, nextFollowUpAt: null, lastActorName: 'Asha', records: 2 }
        : { status: 'pending', lastFollowUpAt: null, nextFollowUpAt: null, lastActorName: '', records: 0 },
    refreshing: false,
    refresh: jest.fn(),
    ...over,
  };
}

beforeEach(() => jest.clearAllMocks());

describe('event team dashboard', () => {
  it('owner: overview with counts, recent activity, scan and invite', async () => {
    hook.mockReturnValue(data('owner'));
    await render(<SharedEventScreen />);
    expect(screen.getAllByText('Expo 2027').length).toBeGreaterThan(0);
    expect(screen.getByText('Owner')).toBeTruthy();
    expect(screen.getByText('Bala shared Priya Sharma')).toBeTruthy();
    expect(screen.getByTestId('invite-members')).toBeTruthy();
    expect(screen.getByText('Invitations')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('shared-scan'));
    expect(useScanStore.getState().sharedEvent).toEqual({ id: 'e0000000-0000-0000-0000-00000000000a', name: 'Expo 2027' });
    expect(useScanStore.getState().eventId).toBe('e0000000-0000-0000-0000-00000000000a');
    expect(router.push).toHaveBeenCalledWith('/scan/camera');
  });

  it('member: can invite (own invitations only); shared contacts show who scanned them and the follow-up status', async () => {
    hook.mockReturnValue(data('member'));
    await render(<SharedEventScreen />);
    expect(screen.getByTestId('invite-members')).toBeTruthy();
    expect(screen.queryByText('Invitations')).toBeNull();
    expect(screen.getByText('My invitations')).toBeTruthy();
    await fireEvent.press(screen.getByText('Shared contacts 1'));
    expect(screen.getByText('Priya Sharma')).toBeTruthy();
    expect(screen.getByText(/Scanned by Bala/)).toBeTruthy();
    expect(screen.getByText('Discussing')).toBeTruthy();

    // Members tab: who invited whom (the signed-in user_A invited Bala); only the owner can remove members.
    await fireEvent.press(screen.getByText('Members 2'));
    expect(screen.getByText(/invited by you/)).toBeTruthy();
    expect(screen.queryByLabelText('Remove Bala')).toBeNull();

    await fireEvent.press(screen.getByText('Overview'));
    await fireEvent.press(screen.getByTestId('shared-scan'));
    // A member's scan is shared with the event but not added to anyone's private event list.
    expect(useScanStore.getState().eventId).toBeNull();
    expect(useScanStore.getState().sharedEvent?.id).toBe('e0000000-0000-0000-0000-00000000000a');
  });

  it('follow-ups tab: totals, status distribution and member performance', async () => {
    hook.mockReturnValue(data('member'));
    await render(<SharedEventScreen />);
    await fireEvent.press(screen.getByText('Follow-ups'));
    expect(screen.getByText('1 of 1 cards followed up')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.getByText('Member performance')).toBeTruthy();
    expect(screen.getByLabelText('Bala: 1 cards scanned, 1 follow-ups completed, 1 leads converted')).toBeTruthy();
    expect(screen.getByLabelText('Asha: 0 cards scanned, 1 follow-ups completed, 0 leads converted')).toBeTruthy();
  });

  it('owner sees the remove action for members', async () => {
    hook.mockReturnValue(data('owner'));
    await render(<SharedEventScreen />);
    await fireEvent.press(screen.getByText('Members 2'));
    expect(screen.getByLabelText('Remove Bala')).toBeTruthy();
  });

  it('removed member: nothing shared is shown', async () => {
    hook.mockReturnValue(data('member', { access: 'no-access', summary: null, contacts: [], members: [], activity: [] }));
    await render(<SharedEventScreen />);
    expect(screen.getByText('You no longer have access')).toBeTruthy();
    expect(screen.queryByText('Priya Sharma')).toBeNull();
    expect(screen.queryByTestId('shared-scan')).toBeNull();
  });
});
