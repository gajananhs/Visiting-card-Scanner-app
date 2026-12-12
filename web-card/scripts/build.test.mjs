// node --test web-card/scripts/build.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { configJs, csp, keyRole, routesManifest } from './build.mjs';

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
