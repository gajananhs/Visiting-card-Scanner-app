import { isClerkOAuthCallback, redirectSystemPathForAuth } from '../oauthCallback';
import { redirectSystemPath } from '@/app/+native-intent';

// +native-intent records invitation links in AsyncStorage.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const CALLBACK = 'clerk://app.tessera.cards.hosted-callback?rotating_token_nonce=abc123';

it('recognises only the Clerk callback link', () => {
  expect(isClerkOAuthCallback(CALLBACK)).toBe(true);
  expect(isClerkOAuthCallback('clerk://app.tessera.cards.hosted-callback')).toBe(true);
  expect(isClerkOAuthCallback('tessera://contact/123')).toBe(false);
  expect(isClerkOAuthCallback('https://example.com/c/abc')).toBe(false);
  expect(isClerkOAuthCallback('clerk://evil.example/hosted-callback')).toBe(false);
});

it('keeps the callback out of navigation so it is completed once, by the browser session', () => {
  expect(redirectSystemPathForAuth({ path: CALLBACK, initial: false })).toBeNull();
  // Cold start from the link: open the home screen rather than an unmatched route.
  expect(redirectSystemPathForAuth({ path: CALLBACK, initial: true })).toBe('/');
});

it('passes every other link through unchanged', () => {
  for (const path of ['tessera://auth/callback', 'tessera://contact/1', 'https://example.com/c/abc', '/settings']) {
    expect(redirectSystemPath({ path, initial: false })).toBe(path);
  }
  expect(redirectSystemPath({ path: CALLBACK, initial: false })).toBeNull();
});
