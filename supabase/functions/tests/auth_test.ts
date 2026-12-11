// Run: deno test --config supabase/functions/delete-account/deno.json supabase/functions/tests/
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';

import { normaliseIssuer, verifyClerkToken } from '../_shared/auth.ts';

const ISSUER = 'https://tessera-test.clerk.accounts.dev';
const { publicKey, privateKey } = await generateKeyPair('RS256');
const other = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
const keys = createLocalJWKSet({ keys: [jwk] });

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function token(claims: Record<string, unknown>, opts: { key?: CryptoKey; iss?: string; exp?: string | number } = {}) {
  return await new SignJWT({ role: 'authenticated', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(opts.iss ?? ISSUER)
    .setSubject((claims.sub as string) ?? 'user_2abcDEF123')
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '60s')
    .sign(opts.key ?? privateKey);
}

const verify = (t: string) => verifyClerkToken(t, { issuer: ISSUER, keys });

Deno.test('accepts a valid Clerk session token and returns the Clerk user id', async () => {
  assert((await verify(await token({ sub: 'user_2abcDEF123' }))) === 'user_2abcDEF123', 'valid token');
});

Deno.test('rejects a token signed by another key (forged)', async () => {
  assert((await verify(await token({}, { key: other.privateKey }))) === null, 'forged');
});

Deno.test('rejects a token from another issuer', async () => {
  assert((await verify(await token({}, { iss: 'https://evil.clerk.accounts.dev' }))) === null, 'issuer');
});

Deno.test('rejects an expired token (beyond clock tolerance)', async () => {
  const expired = await token({}, { exp: Math.floor(Date.now() / 1000) - 30 });
  assert((await verify(expired)) === null, 'expired');
});

Deno.test('rejects a token without the authenticated role', async () => {
  assert((await verify(await token({ role: 'anon' }))) === null, 'role');
});

Deno.test('rejects a subject that is not a Clerk user id', async () => {
  assert((await verify(await token({ sub: '11111111-1111-1111-1111-111111111111' }))) === null, 'uuid sub');
  assert((await verify(await token({ sub: 'user_../x' }))) === null, 'path-like sub');
});

Deno.test('rejects unsigned and HMAC tokens', async () => {
  const unsigned = `${btoa(JSON.stringify({ alg: 'none' }))}.${btoa(JSON.stringify({ sub: 'user_2x', iss: ISSUER, role: 'authenticated' }))}.`;
  assert((await verify(unsigned)) === null, 'alg none');
  const hmac = await new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setSubject('user_2abcDEF123')
    .setExpirationTime('60s')
    .sign(new TextEncoder().encode('x'.repeat(32)));
  assert((await verify(hmac)) === null, 'HS256');
  assert((await verify('garbage')) === null, 'garbage');
});

Deno.test('normalises the configured issuer', () => {
  assert(normaliseIssuer('tessera.clerk.accounts.dev/') === 'https://tessera.clerk.accounts.dev', 'bare host');
  assert(normaliseIssuer(' https://clerk.tessera.app ') === 'https://clerk.tessera.app', 'https');
});
