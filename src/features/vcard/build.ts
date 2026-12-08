import type { CardFields, ContactDraft, PhoneKind, PostalAddress, SocialKind } from '@/types/models';

import { publicFields } from '@/features/cards/model';

/**
 * vCard 3.0 writer (RFC 2426). Hand-written rather than pulled from a library
 * so escaping, line folding and Indian phone formats are fully under test.
 * 3.0 is used because it is the version every iOS / Android / Outlook
 * contacts importer accepts.
 */

export interface VCardInput {
  prefix?: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  jobTitle?: string;
  department?: string;
  company?: string;
  phones?: { kind: PhoneKind; value: string }[];
  emails?: { kind: string; value: string }[];
  websites?: string[];
  socials?: { kind: SocialKind; value: string }[];
  address?: PostalAddress | null;
  /** Free-text address used when there is no structured address. */
  addressText?: string;
  note?: string;
  photoUrl?: string | null;
}

/** Escapes a value per RFC 2426 §4: backslash, comma, semicolon and newlines. */
export function escapeValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** Folds a content line at 75 octets (UTF-8 aware), continuation lines start with a space. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const ch of line) {
    const bytes = encoder.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // continuation lines lose one octet to the leading space
    if (currentBytes + bytes > limit) {
      parts.push(current);
      current = '';
      currentBytes = 0;
    }
    current += ch;
    currentBytes += bytes;
  }
  if (current) parts.push(current);
  return parts.join('\r\n ');
}

const PHONE_TYPES: Record<PhoneKind, string> = {
  mobile: 'CELL,VOICE',
  work: 'WORK,VOICE',
  office: 'WORK,VOICE',
  home: 'HOME,VOICE',
  fax: 'WORK,FAX',
  whatsapp: 'CELL,VOICE',
  tollfree: 'WORK,VOICE',
  other: 'VOICE',
};

const SOCIAL_BASE: Partial<Record<SocialKind, string>> = {
  linkedin: 'https://www.linkedin.com/in/',
  twitter: 'https://x.com/',
  instagram: 'https://www.instagram.com/',
  facebook: 'https://www.facebook.com/',
  youtube: 'https://www.youtube.com/@',
  github: 'https://github.com/',
  telegram: 'https://t.me/',
};

/** Turns a handle or bare domain into an absolute URL. */
export function socialUrl(kind: SocialKind, value: string): string {
  const v = value.trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (/^(www\.)?[a-z0-9-]+\.[a-z]{2,}/i.test(v) && v.includes('/')) return `https://${v}`;
  if (kind === 'whatsapp') return `https://wa.me/${v.replace(/\D/g, '')}`;
  const base = SOCIAL_BASE[kind];
  return base ? `${base}${v.replace(/^@/, '')}` : v;
}

export function websiteUrl(value: string): string {
  const v = value.trim();
  if (!v) return '';
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`;
}

export function buildVCard(input: VCardInput): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];
  const fullName = input.fullName.trim() || [input.firstName, input.lastName].filter(Boolean).join(' ').trim();
  let first = input.firstName?.trim() ?? '';
  let last = input.lastName?.trim() ?? '';
  if (!first && !last && fullName) {
    const parts = fullName.split(/\s+/);
    last = parts.length > 1 ? (parts.pop() ?? '') : '';
    first = parts.join(' ');
  }
  lines.push(`N:${[last, first, '', input.prefix ?? '', ''].map(escapeValue).join(';')}`);
  lines.push(`FN:${escapeValue(fullName || input.company || 'Contact')}`);
  if (input.company || input.department) {
    lines.push(`ORG:${[input.company ?? '', input.department ?? ''].filter((x, i) => i === 0 || x).map(escapeValue).join(';')}`);
  }
  if (input.jobTitle) lines.push(`TITLE:${escapeValue(input.jobTitle)}`);
  for (const p of input.phones ?? []) {
    if (p.value.trim()) lines.push(`TEL;TYPE=${PHONE_TYPES[p.kind] ?? 'VOICE'}:${escapeValue(p.value.trim())}`);
  }
  for (const e of input.emails ?? []) {
    if (!e.value.trim()) continue;
    const type = e.kind === 'work' ? 'INTERNET,WORK' : e.kind === 'personal' ? 'INTERNET,HOME' : 'INTERNET';
    lines.push(`EMAIL;TYPE=${type}:${escapeValue(e.value.trim())}`);
  }
  for (const w of input.websites ?? []) {
    if (w.trim()) lines.push(`URL:${escapeValue(websiteUrl(w))}`);
  }
  for (const s of input.socials ?? []) {
    const url = socialUrl(s.kind, s.value);
    if (!url) continue;
    lines.push(`X-SOCIALPROFILE;TYPE=${s.kind}:${escapeValue(url)}`);
    lines.push(`URL;TYPE=${s.kind}:${escapeValue(url)}`);
  }
  const a = input.address;
  if (a && (a.street || a.city || a.state || a.postalCode || a.country)) {
    lines.push(
      `ADR;TYPE=WORK:${['', '', a.street, a.city, a.state, a.postalCode, a.country].map((x) => escapeValue(x ?? '')).join(';')}`,
    );
  } else if (input.addressText?.trim()) {
    lines.push(`ADR;TYPE=WORK:;;${escapeValue(input.addressText.trim())};;;;`);
  }
  if (input.note?.trim()) lines.push(`NOTE:${escapeValue(input.note.trim())}`);
  if (input.photoUrl) lines.push(`PHOTO;VALUE=URI:${input.photoUrl}`);
  lines.push('END:VCARD');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function contactToVCardInput(c: ContactDraft): VCardInput {
  return {
    prefix: c.prefix,
    firstName: c.firstName,
    lastName: c.lastName,
    fullName: c.fullName,
    jobTitle: c.jobTitle,
    department: c.department,
    company: c.company,
    phones: c.phones,
    emails: c.emails,
    websites: c.websites.map((w) => w.value),
    socials: c.socials,
    address: c.address,
    note: [c.notes, ...c.customFields.map((f) => `${f.label}: ${f.value}`)].filter(Boolean).join('\n'),
  };
}

/**
 * vCard for a digital card. With `publicOnly` (the default) private fields
 * are removed — this is what QR codes and shared files contain.
 */
export function cardToVCardInput(
  card: { fields: CardFields; visibility: Record<string, boolean>; photoUrl?: string | null },
  publicOnly = true,
): VCardInput {
  const f: CardFields = publicOnly ? publicFields(card as never) : card.fields;
  const phones: VCardInput['phones'] = [];
  if (f.phone) phones.push({ kind: 'mobile', value: f.phone });
  if (f.whatsapp && f.whatsapp.replace(/\D/g, '') !== f.phone.replace(/\D/g, '')) {
    phones.push({ kind: 'whatsapp', value: f.whatsapp });
  }
  const socials: VCardInput['socials'] = [];
  if (f.linkedin) socials.push({ kind: 'linkedin', value: f.linkedin });
  if (f.instagram) socials.push({ kind: 'instagram', value: f.instagram });
  if (f.facebook) socials.push({ kind: 'facebook', value: f.facebook });
  if (f.twitter) socials.push({ kind: 'twitter', value: f.twitter });
  return {
    fullName: f.fullName,
    jobTitle: f.designation,
    company: f.company,
    phones,
    emails: f.email ? [{ kind: 'work', value: f.email }] : [],
    websites: [f.website, ...f.links.map((l) => l.url)].filter(Boolean),
    socials,
    addressText: f.address,
    note: f.bio,
    photoUrl: !publicOnly || card.visibility.photo ? (card.photoUrl ?? null) : null,
  };
}

export function vcardFileName(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return `${base || 'contact'}.vcf`;
}
