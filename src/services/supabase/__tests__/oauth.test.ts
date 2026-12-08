import { completeOAuthFromUrl, exchangeOAuthCode, parseOAuthRedirect } from '../oauth';

const mockExchange = jest.fn();
jest.mock('../client', () => ({
  requireSupabase: () => ({ auth: { exchangeCodeForSession: mockExchange } }),
}));

beforeEach(() => mockExchange.mockReset());

describe('parseOAuthRedirect', () => {
  it('reads the PKCE code from the query', () => {
    expect(parseOAuthRedirect('tessera://auth/callback?code=abc123')).toEqual({ code: 'abc123', error: null });
  });
  it('reads provider errors from query or fragment', () => {
    expect(parseOAuthRedirect('tessera://auth/callback?error=access_denied&error_description=User+denied').error).toBe('User+denied');
    expect(parseOAuthRedirect('tessera://auth/callback#error_description=nope').error).toBe('nope');
  });
  it('returns nothing for a bare redirect', () => {
    expect(parseOAuthRedirect('tessera://auth/callback')).toEqual({ code: null, error: null });
  });
});

describe('completeOAuthFromUrl', () => {
  it('exchanges the code once even when called twice (browser result + deep link)', async () => {
    mockExchange.mockResolvedValue({ error: null });
    await Promise.all([
      completeOAuthFromUrl('tessera://auth/callback?code=dup1'),
      exchangeOAuthCode('dup1'),
    ]);
    expect(mockExchange).toHaveBeenCalledTimes(1);
  });
  it('surfaces provider errors without exchanging', async () => {
    await expect(completeOAuthFromUrl('tessera://auth/callback?error_description=User+denied')).rejects.toThrow('User denied');
    expect(mockExchange).not.toHaveBeenCalled();
  });
  it('rejects a redirect with no code', async () => {
    await expect(completeOAuthFromUrl('tessera://auth/callback')).rejects.toThrow(/login code/);
  });
  it('propagates a failed mockExchange', async () => {
    mockExchange.mockResolvedValue({ error: new Error('invalid grant') });
    await expect(completeOAuthFromUrl('tessera://auth/callback?code=bad1')).rejects.toThrow('invalid grant');
  });
});
