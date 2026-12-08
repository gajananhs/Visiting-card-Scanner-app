import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

import { emptyAddress, emptyDraft } from '@/features/contacts/draft';
import type { ContactDraft, EmailKind, PhoneKind, SocialKind } from '@/types/models';

/**
 * Reads contact QR codes and .vcf files: vCard 2.1 / 3.0 / 4.0 and MECARD
 * (the compact format many printed cards and Android apps put in QR codes).
 */

function unescapeValue(v: string): string {
  return v.replace(/\\n/gi, '\n').replace(/\\([,;:\\])/g, '$1');
}

/** Splits on unescaped separators. */
function splitUnescaped(v: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < v.length; i++) {
    const ch = v[i];
    if (ch === '\\' && i + 1 < v.length) {
      cur += ch + v[i + 1];
      i++;
    } else if (ch === sep) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function decodeQuotedPrintable(v: string): string {
  const bytes: number[] = [];
  const s = v.replace(/=\r?\n/g, '');
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(...new TextEncoder().encode(s[i]));
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

function phoneKindFromTypes(types: string[]): PhoneKind {
  const t = types.map((x) => x.toLowerCase());
  if (t.includes('fax')) return 'fax';
  if (t.includes('cell') || t.includes('mobile') || t.includes('iphone')) return 'mobile';
  if (t.includes('work')) return 'work';
  if (t.includes('home')) return 'home';
  return 'other';
}

function emailKindFromTypes(types: string[]): EmailKind {
  const t = types.map((x) => x.toLowerCase());
  if (t.includes('work')) return 'work';
  if (t.includes('home') || t.includes('personal')) return 'personal';
  return 'other';
}

const SOCIAL_HOSTS: [RegExp, SocialKind][] = [
  [/linkedin\.com/i, 'linkedin'],
  [/(twitter|x)\.com/i, 'twitter'],
  [/instagram\.com/i, 'instagram'],
  [/facebook\.com|fb\.com/i, 'facebook'],
  [/youtube\.com|youtu\.be/i, 'youtube'],
  [/github\.com/i, 'github'],
  [/wa\.me|whatsapp\.com/i, 'whatsapp'],
  [/t\.me|telegram\./i, 'telegram'],
];

export function socialKindOfUrl(url: string): SocialKind | null {
  for (const [re, kind] of SOCIAL_HOSTS) if (re.test(url)) return kind;
  return null;
}

function e164(value: string, country: CountryCode): string | undefined {
  try {
    const p = parsePhoneNumberFromString(value, country);
    return p?.isValid() ? p.number : undefined;
  } catch {
    return undefined;
  }
}

interface Prop {
  name: string;
  params: Record<string, string[]>;
  value: string;
}

function unfold(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
    .filter((l) => l.trim());
}

function parseProp(line: string): Prop | null {
  const colon = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  let value = line.slice(colon + 1);
  const [rawName, ...paramParts] = head.split(';');
  const name = rawName.replace(/^item\d+\./i, '').toUpperCase();
  const params: Record<string, string[]> = {};
  for (const part of paramParts) {
    const eq = part.indexOf('=');
    if (eq < 0) {
      // vCard 2.1 bare types: TEL;CELL;WORK:...
      (params.TYPE ??= []).push(part.toLowerCase());
    } else {
      const key = part.slice(0, eq).toUpperCase();
      const vals = part
        .slice(eq + 1)
        .replace(/"/g, '')
        .split(',')
        .map((v) => v.toLowerCase());
      (params[key] ??= []).push(...vals);
    }
  }
  if (params.ENCODING?.includes('quoted-printable')) value = decodeQuotedPrintable(value);
  return { name, params, value };
}

export function parseVCard(text: string, defaultCountry: CountryCode = 'IN'): ContactDraft | null {
  if (!/BEGIN:VCARD/i.test(text)) return null;
  const body = text.slice(text.search(/BEGIN:VCARD/i));
  const end = body.search(/END:VCARD/i);
  const lines = unfold(end >= 0 ? body.slice(0, end) : body);
  const d = emptyDraft({ source: 'qr' });
  const address = emptyAddress();
  const notes: string[] = [];

  for (const line of lines) {
    const prop = parseProp(line);
    if (!prop) continue;
    const types = prop.params.TYPE ?? [];
    switch (prop.name) {
      case 'FN':
        d.fullName = unescapeValue(prop.value).trim();
        break;
      case 'N': {
        const [last = '', first = '', middle = '', prefix = ''] = splitUnescaped(prop.value, ';').map(unescapeValue);
        d.lastName = last.trim();
        d.firstName = [first, middle].filter(Boolean).join(' ').trim();
        d.prefix = prefix.trim();
        break;
      }
      case 'ORG': {
        const [company = '', department = ''] = splitUnescaped(prop.value, ';').map(unescapeValue);
        d.company = company.trim();
        d.department = department.trim();
        break;
      }
      case 'TITLE':
        d.jobTitle = unescapeValue(prop.value).trim();
        break;
      case 'TEL': {
        const value = unescapeValue(prop.value).replace(/^tel:/i, '').trim();
        if (value) d.phones.push({ kind: phoneKindFromTypes(types), value, e164: e164(value, defaultCountry) });
        break;
      }
      case 'EMAIL': {
        const value = unescapeValue(prop.value).replace(/^mailto:/i, '').trim();
        if (value) d.emails.push({ kind: emailKindFromTypes(types), value });
        break;
      }
      case 'URL':
      case 'X-SOCIALPROFILE': {
        const value = unescapeValue(prop.value).trim();
        if (!value) break;
        const social = socialKindOfUrl(value);
        if (social) {
          if (!d.socials.some((s) => s.value === value)) d.socials.push({ kind: social, value });
        } else if (!d.websites.some((w) => w.value === value)) {
          d.websites.push({ value });
        }
        break;
      }
      case 'ADR': {
        const [, extended = '', street = '', city = '', state = '', postal = '', country = ''] = splitUnescaped(
          prop.value,
          ';',
        ).map(unescapeValue);
        if (!address.street && !address.city) {
          address.street = [extended, street].filter(Boolean).join(', ').trim();
          address.city = city.trim();
          address.state = state.trim();
          address.postalCode = postal.trim();
          address.country = country.trim();
        }
        break;
      }
      case 'NOTE':
        notes.push(unescapeValue(prop.value).trim());
        break;
      default:
        break;
    }
  }
  d.address = address;
  d.notes = notes.filter(Boolean).join('\n');
  if (!d.fullName) d.fullName = [d.prefix, d.firstName, d.lastName].filter(Boolean).join(' ').trim();
  return d.fullName || d.company || d.phones.length || d.emails.length ? d : null;
}

/** MECARD:N:Sharma,Priya;TEL:+919876543210;EMAIL:priya@example.com;ORG:Acme;; */
export function parseMeCard(text: string, defaultCountry: CountryCode = 'IN'): ContactDraft | null {
  const m = /^MECARD:(.*)$/is.exec(text.trim());
  if (!m) return null;
  const d = emptyDraft({ source: 'qr' });
  for (const field of splitUnescaped(m[1], ';')) {
    const idx = field.indexOf(':');
    if (idx < 0) continue;
    const key = field.slice(0, idx).toUpperCase();
    const value = unescapeValue(field.slice(idx + 1)).trim();
    if (!value) continue;
    if (key === 'N') {
      const [last, first] = value.split(',').map((s) => s.trim());
      if (first !== undefined) {
        d.firstName = first;
        d.lastName = last;
      } else {
        d.fullName = last;
      }
    } else if (key === 'TEL') d.phones.push({ kind: 'mobile', value, e164: e164(value, defaultCountry) });
    else if (key === 'EMAIL') d.emails.push({ kind: 'other', value });
    else if (key === 'ORG') d.company = value;
    else if (key === 'TITLE') d.jobTitle = value;
    else if (key === 'URL') {
      const social = socialKindOfUrl(value);
      if (social) d.socials.push({ kind: social, value });
      else d.websites.push({ value });
    } else if (key === 'ADR') d.address = { ...emptyAddress(), street: value };
    else if (key === 'NOTE') d.notes = value;
  }
  if (!d.fullName) d.fullName = [d.firstName, d.lastName].filter(Boolean).join(' ');
  return d.fullName || d.phones.length || d.emails.length ? d : null;
}

/** Splits a .vcf file that may hold many contacts. */
export function splitVCards(text: string): string[] {
  const out: string[] = [];
  const re = /BEGIN:VCARD[\s\S]*?END:VCARD/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(m[0]);
  return out;
}
