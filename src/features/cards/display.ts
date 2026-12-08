import { initials } from '@/lib/strings';
import type { CardFields, DigitalCard } from '@/types/models';

import { publicFields } from './model';

export type ContactLineKind = 'phone' | 'whatsapp' | 'email' | 'website' | 'address';

export interface ContactLine {
  kind: ContactLineKind;
  text: string;
}

export interface CardDisplay {
  name: string;
  designation: string;
  company: string;
  initials: string;
  lines: ContactLine[];
  photoUri: string | null;
  logoUri: string | null;
  bio: string;
  isEmpty: boolean;
}

export type CardLike = Pick<
  DigitalCard,
  'theme' | 'fields' | 'visibility' | 'photoLocalUri' | 'photoUrl' | 'logoLocalUri' | 'logoUrl'
>;

/** `https://www.acme.in/` → `acme.in` for compact display. */
export function prettyUrl(url: string): string {
  return url
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '');
}

/**
 * Everything a card template needs, already filtered for privacy. With
 * `publicOnly` the result matches exactly what the public page shows.
 */
export function cardDisplay(card: CardLike, opts: { publicOnly?: boolean; placeholders?: boolean } = {}): CardDisplay {
  const f: CardFields = opts.publicOnly ? publicFields(card) : card.fields;
  const showPhoto = !opts.publicOnly || card.visibility.photo;
  const showLogo = !opts.publicOnly || card.visibility.logo;
  const lines: ContactLine[] = [];
  if (f.phone.trim()) lines.push({ kind: 'phone', text: f.phone.trim() });
  if (f.whatsapp.trim() && f.whatsapp.replace(/\D/g, '') !== f.phone.replace(/\D/g, '')) {
    lines.push({ kind: 'whatsapp', text: f.whatsapp.trim() });
  }
  if (f.email.trim()) lines.push({ kind: 'email', text: f.email.trim() });
  if (f.website.trim()) lines.push({ kind: 'website', text: prettyUrl(f.website) });
  if (f.address.trim()) lines.push({ kind: 'address', text: f.address.trim().replace(/\s*\n\s*/g, ', ') });

  const isEmpty = !f.fullName.trim() && !f.company.trim() && !f.designation.trim() && lines.length === 0;
  const ph = opts.placeholders;
  const name = f.fullName.trim() || (ph ? 'Your name' : '');
  return {
    name,
    designation: f.designation.trim() || (ph && !f.fullName.trim() ? 'Your role' : ''),
    company: f.company.trim(),
    initials: initials(f.fullName || f.company || 'T') || 'T',
    lines,
    photoUri: showPhoto ? (card.photoLocalUri ?? card.photoUrl ?? null) : null,
    logoUri: showLogo ? (card.logoLocalUri ?? card.logoUrl ?? null) : null,
    bio: f.bio.trim(),
    isEmpty,
  };
}
