import { getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import { Linking, Platform } from 'react-native';

import { websiteUrl } from '@/features/vcard/build';
import type { PhoneEntry, PostalAddress } from '@/types/models';

import { formatAddress } from './draft';

/**
 * URL builders for contact quick actions. The builders are pure (and unit
 * tested); `openExternal` performs the side effect.
 */

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/** Best-effort E.164 for a phone entry, using the stored value when present. */
export function toE164(phone: Pick<PhoneEntry, 'value' | 'e164'>, country: CountryCode = 'IN'): string | null {
  if (phone.e164) return phone.e164;
  try {
    const parsed = parsePhoneNumberFromString(phone.value, country);
    return parsed?.isValid() ? parsed.number : null;
  } catch {
    return null;
  }
}

/** `tel:` URL. Keeps a leading "+" and digits only, so extensions/spaces never break dialing. */
export function dialUrl(phone: Pick<PhoneEntry, 'value' | 'e164'>, country: CountryCode = 'IN'): string | null {
  const e164 = toE164(phone, country);
  if (e164) return `tel:${e164}`;
  const raw = phone.value.trim();
  const digits = digitsOnly(raw);
  if (digits.length < 3) return null;
  return `tel:${raw.startsWith('+') ? '+' : ''}${digits}`;
}

export function smsUrl(phone: Pick<PhoneEntry, 'value' | 'e164'>, country: CountryCode = 'IN'): string | null {
  const dial = dialUrl(phone, country);
  return dial ? dial.replace(/^tel:/, 'sms:') : null;
}

/**
 * WhatsApp click-to-chat (https://wa.me/<number>). WhatsApp needs the full
 * international number without "+", so local numbers get the default
 * country's calling code.
 */
export function whatsappUrl(
  phone: Pick<PhoneEntry, 'value' | 'e164'>,
  country: CountryCode = 'IN',
  text?: string,
): string | null {
  const e164 = toE164(phone, country);
  let digits = e164 ? digitsOnly(e164) : digitsOnly(phone.value);
  if (!e164) {
    if (phone.value.trim().startsWith('+')) {
      // already international
    } else if (digits.startsWith('00')) {
      digits = digits.slice(2);
    } else {
      digits = `${getCountryCallingCode(country)}${digits.replace(/^0+/, '')}`;
    }
  }
  if (digits.length < 8) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function emailUrl(address: string, opts: { subject?: string; body?: string } = {}): string | null {
  const a = address.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) return null;
  const query = [
    opts.subject ? `subject=${encodeURIComponent(opts.subject)}` : '',
    opts.body ? `body=${encodeURIComponent(opts.body)}` : '',
  ]
    .filter(Boolean)
    .join('&');
  return `mailto:${a}${query ? `?${query}` : ''}`;
}

export function webUrl(value: string): string | null {
  const url = websiteUrl(value);
  return url || null;
}

/** Native maps URL for an address, falling back to Google Maps on the web. */
export function mapsUrl(address: PostalAddress | string, platform: string = Platform.OS): string | null {
  const text = typeof address === 'string' ? address.trim() : formatAddress(address).trim();
  if (!text) return null;
  const q = encodeURIComponent(text);
  if (platform === 'ios') return `https://maps.apple.com/?q=${q}`;
  if (platform === 'android') return `geo:0,0?q=${q}`;
  return mapsWebUrl(text);
}

export function mapsWebUrl(text: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;
}

/** Opens a URL; tries `fallback` if no app can handle the first one. Returns success. */
export async function openExternal(url: string | null, fallback?: string | null): Promise<boolean> {
  if (!url) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    if (fallback) {
      try {
        await Linking.openURL(fallback);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}
