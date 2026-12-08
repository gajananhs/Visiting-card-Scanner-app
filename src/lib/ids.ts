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
