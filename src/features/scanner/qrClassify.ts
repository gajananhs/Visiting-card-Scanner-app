import type { CountryCode } from 'libphonenumber-js';

import { parseMeCard, parseVCard } from '@/features/vcard';
import { isValidSlug } from '@/lib/ids';
import type { ContactDraft } from '@/types/models';

export type QrContent =
  | { kind: 'card'; slug: string }
  | { kind: 'contact'; draft: ContactDraft }
  | { kind: 'url'; url: string }
  | { kind: 'text'; text: string };

/** Classifies the payload of a scanned QR code. Pure — unit tested. */
export function classifyQr(
  data: string,
  opts: { cardBaseUrl?: string; defaultCountry?: CountryCode } = {},
): QrContent {
  const text = data.trim();
  const cardBaseUrl = opts.cardBaseUrl ?? process.env.EXPO_PUBLIC_CARD_BASE_URL ?? '';
  const defaultCountry = opts.defaultCountry ?? 'IN';

  const vcard = /BEGIN:VCARD/i.test(text) ? parseVCard(text, defaultCountry) : null;
  if (vcard) return { kind: 'contact', draft: vcard };
  const mecard = /^MECARD:/i.test(text) ? parseMeCard(text, defaultCountry) : null;
  if (mecard) return { kind: 'contact', draft: mecard };

  const slugFrom = (path: string) => {
    const m = /^\/?c\/([A-Za-z0-9]+)\/?$/.exec(path);
    return m && isValidSlug(m[1]) ? m[1] : null;
  };
  if (/^tessera:\/\//i.test(text)) {
    const slug = slugFrom(text.replace(/^tessera:\/\//i, ''));
    if (slug) return { kind: 'card', slug };
  }
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      const base = cardBaseUrl ? new URL(cardBaseUrl) : null;
      if (base && url.host === base.host) {
        const slug = slugFrom(url.pathname);
        if (slug) return { kind: 'card', slug };
      }
    } catch {
      // fall through
    }
    return { kind: 'url', url: text };
  }
  return { kind: 'text', text };
}

