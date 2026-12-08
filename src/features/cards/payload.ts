import { buildVCard, cardToVCardInput } from '@/features/vcard/build';
import type { CardFields, DigitalCard } from '@/types/models';

/**
 * Pure helpers that decide what a shared card contains: its public URL and the
 * offline vCard QR payload. Private fields never leave the device.
 */

export function normalizeBaseUrl(base: string | null | undefined): string | null {
  const b = (base ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+/i.test(b)) return null;
  return b;
}

/** `https://cards.example.com/c/<slug>` or null when no card site is configured. */
export function publicCardUrl(slug: string, base: string | null | undefined = process.env.EXPO_PUBLIC_CARD_BASE_URL): string | null {
  const b = normalizeBaseUrl(base);
  if (!b || !slug) return null;
  return `${b}/c/${encodeURIComponent(slug)}`;
}

export function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Above ~900 bytes a vCard QR gets too dense for older phone cameras to read reliably. */
export const VCARD_QR_MAX_BYTES = 900;

type CardForVCard = Pick<DigitalCard, 'fields' | 'visibility' | 'photoUrl'>;

/** Optional extras removed, in this order, until the vCard fits in a QR code. */
const DROP_ORDER: { label: string; apply: (f: CardFields, c: { photo: boolean }) => void }[] = [
  { label: 'Photo link', apply: (_f, c) => (c.photo = false) },
  { label: 'About', apply: (f) => (f.bio = '') },
  { label: 'Other links', apply: (f) => (f.links = []) },
  {
    label: 'Social profiles',
    apply: (f) => {
      f.instagram = '';
      f.facebook = '';
      f.twitter = '';
    },
  },
  { label: 'Address', apply: (f) => (f.address = '') },
  { label: 'LinkedIn', apply: (f) => (f.linkedin = '') },
];

export interface VCardQrPayload {
  payload: string;
  bytes: number;
  /** Human-readable names of the fields left out to keep the code scannable. */
  dropped: string[];
  /** True if even the trimmed vCard is above the limit (still usable, just dense). */
  oversize: boolean;
}

/** Builds the offline vCard QR payload from the card's public fields only. */
export function vcardQrPayload(card: CardForVCard, maxBytes = VCARD_QR_MAX_BYTES): VCardQrPayload {
  const fields: CardFields = { ...card.fields, links: [...card.fields.links] };
  const ctx = { photo: Boolean(card.photoUrl) };
  const dropped: string[] = [];
  const render = () =>
    buildVCard(
      cardToVCardInput({ fields, visibility: card.visibility, photoUrl: ctx.photo ? card.photoUrl : null }, true),
    );
  let payload = render();
  for (const step of DROP_ORDER) {
    if (utf8Length(payload) <= maxBytes) break;
    const before = payload;
    step.apply(fields, ctx);
    payload = render();
    if (payload !== before) dropped.push(step.label);
  }
  const bytes = utf8Length(payload);
  return { payload, bytes, dropped, oversize: bytes > maxBytes };
}

/** Text used when sharing a card link through the share sheet or WhatsApp. */
export function shareMessage(card: Pick<DigitalCard, 'fields' | 'visibility'>, url: string | null): string {
  const name = card.visibility.fullName && card.fields.fullName ? card.fields.fullName : '';
  const role = [
    card.visibility.designation ? card.fields.designation : '',
    card.visibility.company ? card.fields.company : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const intro = name ? `Here's my digital business card — ${name}${role ? `, ${role}` : ''}.` : "Here's my digital business card.";
  return url ? `${intro}\n${url}` : intro;
}
