// node --test web-card/scripts/build.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { configJs, csp, downloadUrl, keyRole, routesManifest } from './build.mjs';

const jwt = (payload) => `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.y`;

test('only anon keys are accepted', () => {
  assert.equal(keyRole(jwt({ role: 'anon' })), 'anon');
  assert.equal(keyRole(jwt({ role: 'service_role' })), 'service_role');
  assert.equal(keyRole('sb_publishable_abc'), 'anon');
  assert.equal(keyRole('sb_secret_abc'), null);
  assert.equal(keyRole('garbage'), null);
});

test('CSP only allows the configured Supabase origin', () => {
  const policy = csp('https://abc.supabase.co/');
  assert.match(policy, /connect-src https:\/\/abc\.supabase\.co;/);
  assert.match(policy, /script-src 'self'/);
  assert.doesNotMatch(policy, /unsafe/);
});

test('card links route to the card page and are noindex', () => {
  const m = routesManifest('https://abc.supabase.co');
  const card = m.htmlRoutes.find((r) => r.page === '/c/[slug]');
  assert.ok(new RegExp(card.namedRegex).test('/c/AbCdEf1234567x'));
  assert.ok(!new RegExp(card.namedRegex).test('/c/a/b'));
  assert.ok(new RegExp(m.pageHeaders[0].namedRegex).test('/c/AbCdEf1234567x'));
  assert.equal(m.pageHeaders[0].headers['X-Robots-Tag'], 'noindex, nofollow, noarchive');
});

test('generated config contains only public values', () => {
  const js = configJs({ supabaseUrl: 'https://abc.supabase.co', anonKey: 'k', scheme: 'tessera' });
  assert.match(js, /"supabaseAnonKey": "k"/);
  assert.doesNotMatch(js, /service/);
});

test('invitation links route to the invitation page, uncached and noindex', () => {
  const m = routesManifest('https://abc.supabase.co');
  const inv = m.htmlRoutes.find((r) => r.page === '/invite/[token]');
  assert.equal(inv.file, 'invite/[token].html');
  assert.ok(new RegExp(inv.namedRegex).test('/invite/' + 'a'.repeat(64)));
  assert.ok(!new RegExp(inv.namedRegex).test('/invite/a/b'));
  const headers = m.pageHeaders.find((h) => new RegExp(h.namedRegex).test('/invite/' + 'a'.repeat(64)));
  assert.equal(headers.headers['X-Robots-Tag'], 'noindex, nofollow, noarchive');
  assert.equal(headers.headers['Cache-Control'], 'no-store');
  // Card routes are unchanged.
  assert.ok(m.htmlRoutes.find((r) => r.page === '/c/[slug]'));
});

test('download links must be https; the Play link must be a Play listing', () => {
  assert.equal(downloadUrl('', 'TESSERA_ANDROID_APK_URL'), '');
  assert.equal(downloadUrl('https://expo.dev/artifacts/eas/x.apk', 'TESSERA_ANDROID_APK_URL'), 'https://expo.dev/artifacts/eas/x.apk');
  assert.throws(() => downloadUrl('http://example.com/x.apk', 'TESSERA_ANDROID_APK_URL'));
  assert.throws(() => downloadUrl('javascript:alert(1)', 'TESSERA_ANDROID_APK_URL'));
  assert.equal(
    downloadUrl('https://play.google.com/store/apps/details?id=app.tessera.cards', 'TESSERA_ANDROID_PLAY_URL'),
    'https://play.google.com/store/apps/details?id=app.tessera.cards',
  );
  assert.throws(() => downloadUrl('https://evil.example/store?id=x', 'TESSERA_ANDROID_PLAY_URL'));
});

test('generated config carries the download links and package', () => {
  const js = configJs({ supabaseUrl: 'https://abc.supabase.co', anonKey: 'k', scheme: 'tessera', apkUrl: 'https://x/y.apk' });
  assert.match(js, /"androidApkUrl": "https:\/\/x\/y.apk"/);
  assert.match(js, /"appPackage": "app.tessera.cards"/);
});
