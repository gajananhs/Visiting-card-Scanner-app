import { findPhoneNumbersInText, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

import type { PhoneKind, SocialKind } from '@/types/models';

import { FREE_EMAIL_DOMAINS } from './dictionaries';
import { fixDigitConfusions } from './normalize';
import type { ScoredEmail, ScoredPhone, ScoredSocial, ScoredWebsite } from './types';

/* --------------------------------- emails --------------------------------- */

const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}/gi;

/** Repairs common OCR damage around e-mail addresses before matching. */
export function repairEmailText(text: string): string {
  return text
    .replace(/\s*(?:\(at\)|\[at\]|\{at\})\s*/gi, '@')
    .replace(/\b([a-z0-9._-]{2,})\s+at\s+([a-z0-9-]+\s*\.\s*[a-z]{2,6})\b/gi, '$1@$2')
    .replace(/\s*(?:\(dot\)|\[dot\])\s*/gi, '.')
    .replace(/([a-z0-9])\s*@\s*([a-z0-9])/gi, '$1@$2')
    .replace(/@([a-z0-9-]+)\s*\.\s*(com|in|co|net|org|io)\b/gi, '@$1.$2')
    .replace(/@([a-z0-9-]+)\.c0m\b/gi, '@$1.com')
    .replace(/@([a-z0-9-]+)\s(com|in)\b/gi, '@$1.$2');
}

export function extractEmails(text: string, line: number): { emails: ScoredEmail[]; rest: string } {
  const repaired = repairEmailText(text);
  const emails: ScoredEmail[] = [];
  const rest = repaired.replace(EMAIL_RE, (m) => {
    const value = m.replace(/[.,;:]+$/, '').toLowerCase();
    const domain = value.split('@')[1] ?? '';
    emails.push({
      kind: FREE_EMAIL_DOMAINS.has(domain) ? 'personal' : 'work',
      value,
      confidence: /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,6}$/.test(value) ? 0.96 : 0.7,
      lines: [line],
    });
    return ' ';
  });
  return { emails, rest };
}

/* ------------------------------ web & social ------------------------------ */

const TLD =
  '(?:co\\.in|org\\.in|net\\.in|gov\\.in|ac\\.in|edu\\.in|nic\\.in|firm\\.in|co\\.uk|org\\.uk|com\\.au|com\\.sg|co\\.ae|com|in|net|org|io|co|biz|info|ai|app|dev|me|us|uk|edu|gov|ae|sg|au|ca|de|tech|store|online|site|xyz|global|world|agency|studio|design|club|live|cloud|digital|solutions|services|consulting)';
const URL_RE = new RegExp(
  `(?:https?:\\/\\/)?(?:www\\s?\\.\\s?)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\\.${TLD}(?![a-z0-9])(?:\\/[^\\s,;]*)?`,
  'gi',
);

const SOCIAL_PATTERNS: { kind: SocialKind; re: RegExp }[] = [
  { kind: 'linkedin', re: /linkedin\.com\/(?:in|company|pub)\/[^\s,;]+/i },
  { kind: 'instagram', re: /instagram\.com\/[^\s,;]+|instagr\.am\/[^\s,;]+/i },
  { kind: 'facebook', re: /(?:facebook|fb)\.com\/[^\s,;]+/i },
  { kind: 'twitter', re: /(?:twitter|x)\.com\/[^\s,;]+/i },
  { kind: 'youtube', re: /(?:youtube\.com|youtu\.be)\/[^\s,;]+/i },
  { kind: 'github', re: /github\.com\/[^\s,;]+/i },
  { kind: 'whatsapp', re: /wa\.me\/[^\s,;]+/i },
  { kind: 'telegram', re: /t\.me\/[^\s,;]+/i },
];

const SOCIAL_LABELS: { kind: SocialKind; re: RegExp }[] = [
  { kind: 'linkedin', re: /^(?:linkedin|linked in|in)\s*[:/-]\s*(.+)$/i },
  { kind: 'instagram', re: /^(?:instagram|insta|ig)\s*[:/-]\s*@?(.+)$/i },
  { kind: 'twitter', re: /^(?:twitter|x)\s*[:/-]\s*@?(.+)$/i },
  { kind: 'facebook', re: /^(?:facebook|fb)\s*[:/-]\s*(.+)$/i },
  { kind: 'github', re: /^(?:github|gh)\s*[:/-]\s*@?(.+)$/i },
];

export function extractWeb(text: string, line: number): { websites: ScoredWebsite[]; socials: ScoredSocial[]; rest: string } {
  const websites: ScoredWebsite[] = [];
  const socials: ScoredSocial[] = [];
  let rest = text;

  for (const { kind, re } of SOCIAL_LABELS) {
    const m = re.exec(rest.trim());
    if (m && !/\s{2,}/.test(m[1]) && m[1].split(' ').length <= 3) {
      socials.push({ kind, value: m[1].trim(), confidence: 0.75, lines: [line] });
      return { websites, socials, rest: '' };
    }
  }

  rest = rest.replace(URL_RE, (m) => {
    const value = m.replace(/\s/g, '').replace(/[.,;:)]+$/, '');
    const social = SOCIAL_PATTERNS.find((p) => p.re.test(value));
    if (social) {
      socials.push({ kind: social.kind, value: normalizeUrl(value), confidence: 0.92, lines: [line] });
    } else {
      // Reject things like "pvt.ltd" or "no.12" that look like domains.
      const host = value.replace(/^https?:\/\//i, '').split('/')[0];
      const label = host.replace(/^www\./i, '').split('.')[0] ?? '';
      if (label.length < 2 || /^(pvt|ltd|no|st|rd|dr|mr|ms|co)$/i.test(label)) return m;
      websites.push({
        value: value.replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase(),
        confidence: /^(https?:\/\/|www\.)/i.test(value) ? 0.94 : 0.78,
        lines: [line],
      });
    }
    return ' ';
  });
  return { websites, socials, rest };
}

function normalizeUrl(v: string): string {
  return /^https?:\/\//i.test(v) ? v : `https://${v.replace(/^www\./i, 'www.')}`;
}

/* --------------------------------- phones --------------------------------- */

const KIND_LABELS: { kind: PhoneKind; re: RegExp }[] = [
  { kind: 'fax', re: /\bfax\b|\bf\s*[:.]/i },
  { kind: 'whatsapp', re: /whats\s?app|\bwa\s*[:.]/i },
  { kind: 'tollfree', re: /toll[\s-]?free/i },
  { kind: 'mobile', re: /\bmob(?:ile)?\b|\bcell\b|\bm\s*[:.]|\bhp\b|hand\s?phone/i },
  { kind: 'office', re: /\boff(?:ice)?\b|\bo\s*[:.]|\bboard\b|\bdirect\b|\bdir\b|\bt\s*[:.]|\btel\b|\blandline\b/i },
  { kind: 'home', re: /\bres(?:idence)?\b|\br\s*[:.]|\bhome\b/i },
];

function labelKind(context: string): PhoneKind | null {
  for (const { kind, re } of KIND_LABELS) if (re.test(context)) return kind;
  return null;
}

/**
 * Finds phone numbers with libphonenumber (full metadata, so numbers can be
 * classified as mobile / landline / toll-free) and falls back to digit runs.
 */
export function extractPhones(
  text: string,
  line: number,
  defaultCountry: CountryCode,
): { phones: ScoredPhone[]; rest: string } {
  const fixed = fixDigitConfusions(text);
  const phones: ScoredPhone[] = [];
  const spans: [number, number][] = [];

  for (const found of findPhoneNumbersInText(fixed, { defaultCountry })) {
    const n = found.number;
    const before = fixed.slice(Math.max(0, found.startsAt - 14), found.startsAt);
    const labelled = labelKind(before);
    const type = n.getType();
    let kind: PhoneKind = labelled ?? 'other';
    if (!labelled) {
      if (type === 'MOBILE') kind = 'mobile';
      else if (type === 'FIXED_LINE') kind = 'office';
      else if (type === 'TOLL_FREE') kind = 'tollfree';
      else if (type === 'FIXED_LINE_OR_MOBILE') kind = /^[6-9]\d{9}$/.test(n.nationalNumber) ? 'mobile' : 'office';
    }
    phones.push({
      kind,
      value: n.country === defaultCountry ? n.formatNational() : n.formatInternational(),
      e164: n.number,
      confidence: n.isValid() ? 0.95 : 0.7,
      lines: [line],
    });
    spans.push([found.startsAt, found.endsAt]);
  }

  let rest = fixed;
  for (const [s, e] of [...spans].sort((a, b) => b[0] - a[0])) rest = rest.slice(0, s) + ' ' + rest.slice(e);

  // Fallback: long digit runs libphonenumber did not accept (damaged numbers).
  rest = rest.replace(/\+?\d[\d\s().-]{8,}\d/g, (m) => {
    const digits = m.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) return m;
    if (/^[1-9]\d{5}$/.test(digits)) return m; // PIN code
    const parsed = parsePhoneNumberFromString(m, defaultCountry);
    phones.push({
      kind: labelKind(text) ?? 'other',
      value: m.trim(),
      e164: parsed?.isPossible() ? parsed.number : null,
      confidence: parsed?.isPossible() ? 0.6 : 0.4,
      lines: [line],
    });
    return ' ';
  });

  return { phones, rest };
}

/** Removes duplicates (same E.164 or same digits), keeping the most confident. */
export function dedupePhones(phones: ScoredPhone[]): ScoredPhone[] {
  const byKey = new Map<string, ScoredPhone>();
  for (const p of phones) {
    const key = p.e164 ?? p.value.replace(/\D/g, '').slice(-10);
    const prev = byKey.get(key);
    if (!prev || p.confidence > prev.confidence || (prev.kind === 'other' && p.kind !== 'other')) {
      byKey.set(key, prev && prev.kind !== 'other' && p.kind === 'other' ? { ...p, kind: prev.kind } : p);
    }
  }
  return [...byKey.values()];
}

/* --------------------------------- tax ids -------------------------------- */

const GSTIN_RE = /\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/;
const PAN_RE = /\bPAN\s*(?:no\.?)?\s*[:.-]?\s*([A-Z]{5}\d{4}[A-Z])\b/i;
const CIN_RE = /\b([LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6})\b/;

export function extractTaxIds(text: string): { fields: { label: string; value: string }[]; rest: string } {
  const fields: { label: string; value: string }[] = [];
  let rest = text;
  const upper = text.toUpperCase().replace(/\s+/g, ' ');
  const gst = GSTIN_RE.exec(upper.replace(/(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z])\s?Z\s?([0-9A-Z])/, '$1Z$2'));
  if (gst) {
    fields.push({ label: 'GSTIN', value: gst[1] });
    rest = '';
  }
  const pan = PAN_RE.exec(text);
  if (pan) {
    fields.push({ label: 'PAN', value: pan[1].toUpperCase() });
    rest = '';
  }
  const cin = CIN_RE.exec(upper);
  if (cin) {
    fields.push({ label: 'CIN', value: cin[1] });
    rest = '';
  }
  return { fields, rest };
}
