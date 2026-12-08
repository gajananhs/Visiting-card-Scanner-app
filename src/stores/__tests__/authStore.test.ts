import { useAuthStore } from '../authStore';

const mockSignInWithOAuth = jest.fn();
const mockSignOut = jest.fn().mockResolvedValue({ error: null });
const mockComplete = jest.fn();
const mockOpenAuthSession = jest.fn();

jest.mock('@/services/supabase/client', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: { signInWithOAuth: (...a: unknown[]) => mockSignInWithOAuth(...a), signOut: (...a: unknown[]) => mockSignOut(...a), getSession: jest.fn(), onAuthStateChange: jest.fn() } },
}));
jest.mock('@/services/supabase/oauth', () => ({ completeOAuthFromUrl: (...a: unknown[]) => mockComplete(...a) }));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: (...a: unknown[]) => mockOpenAuthSession(...a) }));
jest.mock('expo-linking', () => ({ createURL: (p: string) => `tessera:/${p}` }));

beforeEach(() => {
  [mockSignInWithOAuth, mockComplete, mockOpenAuthSession].forEach((m) => m.mockReset());
});

describe('signInWithGoogle', () => {
  it('starts a PKCE Google flow that returns to the app and finishes with the redirect URL', async () => {
    mockSignInWithOAuth.mockResolvedValue({ data: { url: 'https://accounts.google.com/x' }, error: null });
    mockOpenAuthSession.mockResolvedValue({ type: 'success', url: 'tessera://auth/callback?code=c1' });
    mockComplete.mockResolvedValue(undefined);

    await expect(useAuthStore.getState().signInWithGoogle()).resolves.toBe(true);

    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: expect.objectContaining({ redirectTo: 'tessera://auth/callback', skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } }),
    });
    expect(mockOpenAuthSession).toHaveBeenCalledWith('https://accounts.google.com/x', 'tessera://auth/callback');
    expect(mockComplete).toHaveBeenCalledWith('tessera://auth/callback?code=c1');
  });

  it('returns false and signs nobody in when the Google window is closed', async () => {
    mockSignInWithOAuth.mockResolvedValue({ data: { url: 'https://accounts.google.com/x' }, error: null });
    mockOpenAuthSession.mockResolvedValue({ type: 'cancel' });
    await expect(useAuthStore.getState().signInWithGoogle()).resolves.toBe(false);
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it('explains when the Google provider is not enabled on the backend', async () => {
    mockSignInWithOAuth.mockResolvedValue({ data: {}, error: { message: 'Unsupported provider: provider is not enabled' } });
    await expect(useAuthStore.getState().signInWithGoogle()).rejects.toThrow(/not set up/);
  });

  it('surfaces a failed code exchange', async () => {
    mockSignInWithOAuth.mockResolvedValue({ data: { url: 'https://accounts.google.com/x' }, error: null });
    mockOpenAuthSession.mockResolvedValue({ type: 'success', url: 'tessera://auth/callback?code=c2' });
    mockComplete.mockRejectedValue(new Error('invalid grant'));
    await expect(useAuthStore.getState().signInWithGoogle()).rejects.toThrow('invalid grant');
  });
});

describe('signOut', () => {
  it('clears the local session', async () => {
    useAuthStore.setState({ status: 'signedIn', user: { id: 'u' } as never, session: {} as never });
    await useAuthStore.getState().signOut();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', user: null, session: null });
  });
});
