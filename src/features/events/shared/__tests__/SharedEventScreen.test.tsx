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
      { userId: 'user_A', role: 'owner', status: 'active', displayName: 'Asha', joinedAt: now },
      { userId: 'user_B', role: 'member', status: 'active', displayName: 'Bala', joinedAt: now },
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
    activity: [{ id: 1, kind: 'contact_shared', userId: 'user_B', actorName: 'Bala', subjectName: 'Priya Sharma', sharedContactId: 's1', createdAt: now }],
    invitations: [],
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

  it('member: shared contacts show who scanned them; no invitation management', async () => {
    hook.mockReturnValue(data('member'));
    await render(<SharedEventScreen />);
    expect(screen.queryByTestId('invite-members')).toBeNull();
    expect(screen.queryByText('Invitations')).toBeNull();
    await fireEvent.press(screen.getByText('Shared contacts 1'));
    expect(screen.getByText('Priya Sharma')).toBeTruthy();
    expect(screen.getByText(/Scanned by Bala/)).toBeTruthy();

    await fireEvent.press(screen.getByText('Overview'));
    await fireEvent.press(screen.getByTestId('shared-scan'));
    // A member's scan is shared with the event but not added to anyone's private event list.
    expect(useScanStore.getState().eventId).toBeNull();
    expect(useScanStore.getState().sharedEvent?.id).toBe('e0000000-0000-0000-0000-00000000000a');
  });

  it('removed member: nothing shared is shown', async () => {
    hook.mockReturnValue(data('member', { access: 'no-access', summary: null, contacts: [], members: [], activity: [] }));
    await render(<SharedEventScreen />);
    expect(screen.getByText('You no longer have access')).toBeTruthy();
    expect(screen.queryByText('Priya Sharma')).toBeNull();
    expect(screen.queryByTestId('shared-scan')).toBeNull();
  });
});
