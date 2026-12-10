import * as Crypto from 'expo-crypto';

/** RFC 4122 v4 UUID generated with the platform CSPRNG. */
export function uuid(): string {
  return Crypto.randomUUID();
}

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/**
 * Unguessable public identifier for digital-card URLs.
 *
 * 14 base62 characters ≈ 83 bits of entropy from the CSPRNG. Rejection sampling
 * avoids modulo bias.
 */
export function publicSlug(length = 14): string {
  let out = '';
  while (out.length < length) {
    const bytes = Crypto.getRandomBytes(length * 2);
    for (const b of bytes) {
      if (b < 248) out += BASE62[b % 62];
      if (out.length === length) break;
    }
  }
  return out;
}

export function isValidSlug(value: string): boolean {
  return /^[0-9A-Za-z]{10,32}$/.test(value);
}

/**
 * Deterministic UUID-shaped id derived from `seed` (cyrb128, not cryptographic).
 *
 * Used where two devices may independently create "the same" row offline —
 * e.g. the next occurrence of a recurring reminder — so both produce one id
 * and sync merges them instead of duplicating. Seeds must contain a globally
 * unique id (such as the parent row's UUID).
 */
export function derivedId(seed: string): string {
  let h1 = 1779033703,
    h2 = 3144134277,
    h3 = 1013904242,
    h4 = 2773480762;
  for (let i = 0; i < seed.length; i++) {
    const k = seed.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  const hex = [h1 ^ h2 ^ h3 ^ h4, h2 ^ h1, h3 ^ h1, h4 ^ h1].map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('');
  // Version nibble 4 and RFC 4122 variant so it is a well-formed UUID.
  const v = `${hex.slice(0, 12)}4${hex.slice(13, 16)}${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 32)}`;
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
