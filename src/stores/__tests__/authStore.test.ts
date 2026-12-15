import { useAuthStore, getCurrentUserId } from '../authStore';

const mockClerkSignOut = jest.fn();
const mockUpsert = jest.fn();

jest.mock('@/services/clerk', () => ({
  isClerkConfigured: true,
  clerkSignOut: () => mockClerkSignOut(),
  clerkSignOutQuietly: jest.fn(),
}));
jest.mock('@/services/supabase/client', () => ({
  supabase: { from: (table: string) => ({ upsert: (row: unknown) => mockUpsert(table, row) }) },
}));

const user = { id: 'user_2abcdefghijklmnop', email: 'a@example.com', fullName: 'Asha Rao' };

beforeEach(() => {
  mockClerkSignOut.mockReset().mockResolvedValue(undefined);
  mockUpsert.mockReset().mockResolvedValue({ error: null });
  useAuthStore.setState({ status: 'initializing', user: null });
});

it('starts initializing while Clerk restores the session', () => {
  expect(useAuthStore.getState().status).toBe('initializing');
  expect(getCurrentUserId()).toBeNull();
});

it('exposes the Clerk user id once signed in', () => {
  useAuthStore.getState().setSession('signedIn', user);
  expect(getCurrentUserId()).toBe('user_2abcdefghijklmnop');
});

describe('signOut', () => {
  it('ends the Clerk session and clears the user', async () => {
    useAuthStore.getState().setSession('signedIn', user);
    await useAuthStore.getState().signOut();
    expect(mockClerkSignOut).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', user: null });
  });

  it('stays signed in and reports the problem when Clerk could not end the session', async () => {
    useAuthStore.getState().setSession('signedIn', user);
    mockClerkSignOut.mockRejectedValueOnce(new Error("Couldn't sign out. Check your internet connection and try again."));
    await expect(useAuthStore.getState().signOut()).rejects.toThrow(/Couldn't sign out/);
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', user });
  });
});

describe('updateDisplayName', () => {
  it('saves the name to the caller’s profile row and the store', async () => {
    useAuthStore.getState().setSession('signedIn', user);
    await useAuthStore.getState().updateDisplayName('  Asha R  ');
    expect(mockUpsert).toHaveBeenCalledWith('profiles', { id: user.id, full_name: 'Asha R' });
    expect(useAuthStore.getState().user?.fullName).toBe('Asha R');
  });

  it('keeps the old name and explains when the server refuses', async () => {
    useAuthStore.getState().setSession('signedIn', user);
    mockUpsert.mockResolvedValue({ error: { message: 'new row violates row-level security policy' } });
    await expect(useAuthStore.getState().updateDisplayName('X')).rejects.toThrow(/couldn't be saved/);
    expect(useAuthStore.getState().user?.fullName).toBe('Asha Rao');
  });

  it('does nothing when signed out', async () => {
    useAuthStore.getState().setSession('signedOut', null);
    await useAuthStore.getState().updateDisplayName('X');
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});
