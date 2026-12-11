import { render, waitFor } from '@testing-library/react-native';

import { useAuthStore } from '@/stores/authStore';

import { ClerkAuthBridge } from '../ClerkAuthBridge';

let mockAuth = { isLoaded: false, isSignedIn: false as boolean | undefined };
let mockUser: { id: string; fullName: string | null; primaryEmailAddress: { emailAddress: string } | null } | null = null;
const mockSelect = jest.fn();
const mockInsert = jest.fn();

jest.mock('@clerk/expo', () => ({
  useAuth: () => mockAuth,
  useUser: () => ({ user: mockUser }),
}));
jest.mock('@/services/clerk', () => ({ isClerkConfigured: true, clerkSignOut: jest.fn() }));
jest.mock('@/services/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: () => mockSelect(id) }) }),
      insert: (row: unknown) => mockInsert(row),
    }),
  },
}));

const asha = { id: 'user_2asha000000000000', fullName: 'Asha Rao', primaryEmailAddress: { emailAddress: 'asha@example.com' } };

beforeEach(() => {
  mockAuth = { isLoaded: false, isSignedIn: undefined };
  mockUser = null;
  mockSelect.mockReset().mockResolvedValue({ data: null, error: null });
  mockInsert.mockReset().mockResolvedValue({ error: null });
  useAuthStore.setState({ status: 'initializing', user: null });
});

it('stays initializing until Clerk has restored (or not) the saved session', async () => {
  await render(<ClerkAuthBridge />);
  expect(useAuthStore.getState().status).toBe('initializing');
});

it('signs in a new Google user and creates their profile row', async () => {
  mockAuth = { isLoaded: true, isSignedIn: true };
  mockUser = asha;
  await render(<ClerkAuthBridge />);
  expect(useAuthStore.getState()).toMatchObject({
    status: 'signedIn',
    user: { id: asha.id, email: 'asha@example.com', fullName: 'Asha Rao' },
  });
  // The id is not sent: the server fills it from the verified token.
  await waitFor(() => expect(mockInsert).toHaveBeenCalledWith({ full_name: 'Asha Rao' }));
});

it('restores a returning user and their Tessera profile name', async () => {
  mockSelect.mockResolvedValue({ data: { full_name: 'Asha R.' }, error: null });
  mockAuth = { isLoaded: true, isSignedIn: true };
  mockUser = asha;
  await render(<ClerkAuthBridge />);
  await waitFor(() => expect(useAuthStore.getState().user?.fullName).toBe('Asha R.'));
  expect(mockSelect).toHaveBeenCalledWith(asha.id);
  expect(mockInsert).not.toHaveBeenCalled();
});

it('stays signed in offline when the profile cannot be fetched', async () => {
  mockSelect.mockRejectedValue(new TypeError('Network request failed'));
  mockAuth = { isLoaded: true, isSignedIn: true };
  mockUser = asha;
  await render(<ClerkAuthBridge />);
  await waitFor(() => expect(mockSelect).toHaveBeenCalled());
  expect(useAuthStore.getState().status).toBe('signedIn');
});

it('signs out when the Clerk session expires or is revoked', async () => {
  mockAuth = { isLoaded: true, isSignedIn: true };
  mockUser = asha;
  const view = await render(<ClerkAuthBridge />);
  expect(useAuthStore.getState().status).toBe('signedIn');

  mockAuth = { isLoaded: true, isSignedIn: false };
  mockUser = null;
  await view.rerender(<ClerkAuthBridge />);
  expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', user: null });
});

it('switches cleanly to a different account', async () => {
  mockAuth = { isLoaded: true, isSignedIn: true };
  mockUser = asha;
  const view = await render(<ClerkAuthBridge />);
  mockUser = { id: 'user_2ravi000000000000', fullName: 'Ravi', primaryEmailAddress: { emailAddress: 'ravi@example.com' } };
  await view.rerender(<ClerkAuthBridge />);
  expect(useAuthStore.getState().user).toEqual({ id: 'user_2ravi000000000000', email: 'ravi@example.com', fullName: 'Ravi' });
});
