import appConfig from '../../../../app.config';
import { describeClerkKey } from '../index';

const keyFor = (prefix: 'pk_live_' | 'pk_test_', host: string) => prefix + Buffer.from(`${host}$`).toString('base64');

describe('publishable key → Clerk instance', () => {
  it('a pk_live_ key is the production instance on its own Frontend API domain', () => {
    expect(describeClerkKey(keyFor('pk_live_', 'clerk.auth.canares.com'))).toEqual({
      instance: 'production',
      frontendApi: 'clerk.auth.canares.com',
    });
  });

  it('a pk_test_ key is a development instance, so the two cannot be confused', () => {
    expect(describeClerkKey(keyFor('pk_test_', 'tessera-dev.clerk.accounts.dev'))).toEqual({
      instance: 'development',
      frontendApi: 'tessera-dev.clerk.accounts.dev',
    });
  });

  it('rejects malformed keys, which leaves the app in local mode', () => {
    expect(describeClerkKey('')).toBeNull();
    expect(describeClerkKey('sk_live_' + Buffer.from('clerk.example.com$').toString('base64'))).toBeNull();
    expect(describeClerkKey('pk_live_' + Buffer.from('no-terminator.example.com').toString('base64'))).toBeNull();
    expect(describeClerkKey('pk_live_not-base64!!')).toBeNull();
  });
});

describe('Expo config for the Clerk Android callback', () => {
  const cfg = appConfig({ config: {} } as never);

  it('ships the package registered in Clerk and the Clerk config plugin (callback intent filter)', () => {
    expect(cfg.android?.package).toBe('app.tessera.cards');
    expect(cfg.plugins).toContain('@clerk/expo');
    expect(cfg.scheme).toBe('tessera');
  });
});
