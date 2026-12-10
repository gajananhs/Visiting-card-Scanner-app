import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import Papa from 'papaparse';

import { emptyDraft, formatAddress, hasMeaningfulContent, normalizeDraft } from '@/features/contacts/draft';
import { socialKindOfUrl } from '@/features/vcard';
import { LEAD_LABELS } from '@/features/contacts/labels';
import { LEAD_STATUS_LABELS, parseLeadStatus } from '@/features/leads/status';
import type { Contact, ContactDraft, ContactSource, EmailKind, LeadRating, LeadStatus, PhoneKind, SocialKind, Tag } from '@/types/models';

import type { XlsxCell } from './xlsx';

/* --------------------------------- export --------------------------------- */

export const EXPORT_COLUMNS = [
  'Full name',
  'First name',
  'Last name',
  'Job title',
  'Department',
  'Company',
  'Mobile',
  'Phone 2',
  'Phone 3',
  'Email',
  'Email 2',
  'Website',
  'LinkedIn',
  'Street',
  'City',
  'State',
  'PIN',
  'Country',
  'Tags',
  'Priority',
  'Lead status',
  'Deal value',
  'Currency',
  'Next follow-up',
  'Events',
  'Met at',
  'Notes',
  'Meeting notes',
  'Created',
] as const;

/** Data that lives outside the contact row but belongs in an export. */
export interface ExportExtras {
  tags?: Tag[];
  events?: string[];
  /** Already formatted, oldest first. */
  meetingNotes?: string[];
}

/** yyyy-mm-dd in the device's time zone. */
export function localDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const PHONE_LIKE = /^\+?[\d\s().-]+$/;

/**
 * Neutralises spreadsheet formula injection (OWASP "CSV injection"): a cell
 * starting with = + - @ tab or CR is prefixed with a single quote so Excel,
 * Sheets and Numbers treat it as text. Pure phone numbers such as
 * "+91 98765 43210" cannot contain a formula, so they are left untouched.
 */
export function safeCell(value: string): string {
  if (!value) return value;
  if (!/^[=+\-@\t\r]/.test(value)) return value;
  if (PHONE_LIKE.test(value)) return value;
  return `'${value}`;
}

function sortedPhones(c: Contact): string[] {
  const rank: Record<PhoneKind, number> = {
    mobile: 0,
    whatsapp: 1,
    work: 2,
    office: 3,
    tollfree: 4,
    home: 5,
    other: 6,
    fax: 7,
  };
  return [...c.phones].sort((a, b) => rank[a.kind] - rank[b.kind]).map((p) => p.value);
}

/**
 * One export row, typed: the deal value stays a number so spreadsheets can sum it.
 * Column order matches EXPORT_COLUMNS.
 */
export function contactToExportCells(c: Contact & { nextFollowUpAt?: string | null }, extras: ExportExtras = {}): XlsxCell[] {
  const phones = sortedPhones(c);
  const emails = c.emails.map((e) => e.value);
  const linkedin = c.socials.find((s) => s.kind === 'linkedin')?.value ?? '';
  const extraFields = c.customFields.filter((f) => f.value).map((f) => `${f.label}: ${f.value}`);
  return [
    c.fullName,
    c.firstName,
    c.lastName,
    c.jobTitle,
    c.department,
    c.company,
    phones[0] ?? '',
    phones[1] ?? '',
    phones.slice(2).join(' / '),
    emails[0] ?? '',
    emails.slice(1).join(' / '),
    c.websites.map((w) => w.value).join(' / '),
    linkedin,
    c.address.street,
    c.address.city,
    c.address.state,
    c.address.postalCode,
    c.address.country,
    (extras.tags ?? []).map((t) => t.name).join(', '),
    c.leadRating ? LEAD_LABELS[c.leadRating] : '',
    LEAD_STATUS_LABELS[c.leadStatus] ?? '',
    c.dealValue,
    c.dealValue !== null ? c.dealCurrency : '',
    localDay(c.nextFollowUpAt),
    (extras.events ?? []).join(', '),
    c.metAt,
    [c.notes, ...extraFields].filter(Boolean).join('\n'),
    (extras.meetingNotes ?? []).join('\n'),
    localDay(c.createdAt),
  ];
}

export function contactToCsvRow(c: Contact & { nextFollowUpAt?: string | null }, tags: Tag[] = [], extras: Omit<ExportExtras, 'tags'> = {}): string[] {
  return contactToExportCells(c, { ...extras, tags }).map((v) => safeCell(v === null || v === undefined ? '' : String(v)));
}

/** CSV with a UTF-8 BOM so Excel opens Hindi / Tamil / accented names correctly. */
export function exportContactsCsv(
  contacts: (Contact & { nextFollowUpAt?: string | null })[],
  tagsByContact: Map<string, Tag[]> = new Map(),
  extrasByContact: Map<string, Omit<ExportExtras, 'tags'>> = new Map(),
): string {
  const rows = contacts.map((c) => contactToCsvRow(c, tagsByContact.get(c.id) ?? [], extrasByContact.get(c.id)));
  const csv = Papa.unparse({ fields: [...EXPORT_COLUMNS], data: rows }, { newline: '\r\n', quotes: false });
  return `\uFEFF${csv}\r\n`;
}

/* --------------------------------- import --------------------------------- */

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

export function parseCsv(text: string): ParsedCsv {
  const clean = text.replace(/^\uFEFF/, '');
  const res = Papa.parse<string[]>(clean, { header: false, skipEmptyLines: 'greedy' });
  const [first = [], ...rest] = res.data;
  const headers = first.map((h, i) => (h ?? '').trim() || `Column ${i + 1}`);
  const rows = rest.map((r) => headers.map((_, i) => (r[i] ?? '').trim()));
  return { headers, rows };
}

export type ImportField =
  | 'fullName'
  | 'firstName'
  | 'middleName'
  | 'lastName'
  | 'prefix'
  | 'jobTitle'
  | 'department'
  | 'company'
  | 'phone.mobile'
  | 'phone.work'
  | 'phone.home'
  | 'phone.fax'
  | 'phone.other'
  | 'email.work'
  | 'email.personal'
  | 'email.other'
  | 'website'
  | 'linkedin'
  | 'twitter'
  | 'instagram'
  | 'facebook'
  | 'street'
  | 'city'
  | 'state'
  | 'postalCode'
  | 'country'
  | 'addressText'
  | 'notes'
  | 'tags'
  | 'metAt'
  | 'leadRating'
  | 'leadStatus'
  | 'dealValue'
  | 'dealCurrency';

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  fullName: 'Full name',
  firstName: 'First name',
  middleName: 'Middle name',
  lastName: 'Last name',
  prefix: 'Prefix (Mr., Dr.)',
  jobTitle: 'Job title',
  department: 'Department',
  company: 'Company',
  'phone.mobile': 'Mobile phone',
  'phone.work': 'Work phone',
  'phone.home': 'Home phone',
  'phone.fax': 'Fax',
  'phone.other': 'Other phone',
  'email.work': 'Work email',
  'email.personal': 'Personal email',
  'email.other': 'Email',
  website: 'Website',
  linkedin: 'LinkedIn',
  twitter: 'X (Twitter)',
  instagram: 'Instagram',
  facebook: 'Facebook',
  street: 'Street',
  city: 'City',
  state: 'State',
  postalCode: 'PIN / ZIP',
  country: 'Country',
  addressText: 'Full address',
  notes: 'Notes',
  tags: 'Tags / labels',
  metAt: 'Met at',
  leadRating: 'Priority',
  leadStatus: 'Lead status',
  dealValue: 'Deal value',
  dealCurrency: 'Deal currency',
};

export type ColumnMapping = Record<string, ImportField | null>;

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Header synonyms from Google Contacts, Outlook, LinkedIn, Zoho, CamCard and our own export. */
const SYNONYMS: [RegExp, ImportField][] = [
  [/^(full )?name$|^display name$|^contact name$|^file as$/, 'fullName'],
  [/^(first|given) name$|^first$/, 'firstName'],
  [/^(middle|additional) name$/, 'middleName'],
  [/^(last|family|sur) ?name$|^last$|^surname$/, 'lastName'],
  [/^(name )?prefix$|^salutation$|^honorific$/, 'prefix'],
  [/^(job title|designation|position|role|organization( \d+)? title|occupation)$/, 'jobTitle'],
  [/^(department|organization( \d+)? department)$/, 'department'],
  [/^(company|company name|organization|organisation|organization( \d+)? name|employer|firm|business name)$/, 'company'],
  [/^(mobile|mobile phone|mobile number|cell|cell phone|mobile no|phone mobile|whatsapp)$/, 'phone.mobile'],
  [/^(business phone( \d)?|work phone|office phone|company main phone|phone work|office|landline|telephone)$/, 'phone.work'],
  [/^(home phone( \d)?|phone home)$/, 'phone.home'],
  [/^(business fax|home fax|fax|fax number)$/, 'phone.fax'],
  [/^(phone|phone number|phone \d+ value|phone \d+|contact number|other phone|primary phone|phone 2|phone 3)$/, 'phone.other'],
  [/^(work email|business email|email work)$/, 'email.work'],
  [/^(personal email|home email|email home)$/, 'email.personal'],
  [/^(e ?mail( address)?|e ?mail \d+ value|e ?mail \d+( address)?|email 2|primary email)$/, 'email.other'],
  [/^(website|web page|web site|url|homepage|website \d+ value|company website)$/, 'website'],
  [/^(linkedin|linkedin url|linkedin profile)$/, 'linkedin'],
  [/^(twitter|x|twitter handle)$/, 'twitter'],
  [/^instagram$/, 'instagram'],
  [/^facebook$/, 'facebook'],
  [/^(street|address|address line 1|address 1 street|business street|street address|home street|mailing street)$/, 'street'],
  [/^(city|town|address 1 city|business city|home city|mailing city)$/, 'city'],
  [/^(state|province|region|address 1 region|business state|home state|mailing state)$/, 'state'],
  [/^(pin|pin code|pincode|postal code|zip|zip code|postcode|address 1 postal code|business postal code|home postal code)$/, 'postalCode'],
  [/^(country|address 1 country|business country region|home country region|country region)$/, 'country'],
  [/^(full address|address 1 formatted|formatted address)$/, 'addressText'],
  [/^(notes?|description|comments?|remarks)$/, 'notes'],
  [/^(tags?|labels|categories|category|group membership|groups)$/, 'tags'],
  [/^(met at|event|source event|where we met)$/, 'metAt'],
  [/^(lead rating|rating|priority|lead priority|temperature)$/, 'leadRating'],
  [/^(lead status|status|stage|pipeline stage|deal stage)$/, 'leadStatus'],
  [/^(deal value|deal amount|deal size|amount|opportunity value|value)$/, 'dealValue'],
  [/^(currency|deal currency)$/, 'dealCurrency'],
];

/**
 * Proposes a field for every CSV column. Context-sensitive cases:
 * Outlook's "Title" is the name prefix (it also has "Job Title"), and a bare
 * "URL" column in a LinkedIn connections export is the LinkedIn profile.
 */
export function guessMapping(headers: string[]): ColumnMapping {
  const normalized = headers.map(norm);
  const has = (re: RegExp) => normalized.some((h) => re.test(h));
  const isLinkedIn = has(/^connected on$/);
  const hasJobTitle = has(/^job title$/);
  const used = new Set<ImportField>();
  const singleUse = new Set<ImportField>([
    'fullName',
    'firstName',
    'middleName',
    'lastName',
    'prefix',
    'jobTitle',
    'department',
    'company',
    'street',
    'city',
    'state',
    'postalCode',
    'country',
    'addressText',
    'notes',
    'tags',
    'metAt',
    'leadRating',
    'leadStatus',
    'dealValue',
    'dealCurrency',
    'linkedin',
  ]);
  const mapping: ColumnMapping = {};

  headers.forEach((header, i) => {
    const h = normalized[i];
    let field: ImportField | null = null;
    if (/ (label|type)$/.test(h)) {
      field = null; // e.g. "Phone 1 - Label": read alongside the value column
    } else if (h === 'title') {
      field = hasJobTitle ? 'prefix' : 'jobTitle';
    } else if (h === 'url' && isLinkedIn) {
      field = 'linkedin';
    } else {
      field = SYNONYMS.find(([re]) => re.test(h))?.[1] ?? null;
    }
    if (field && singleUse.has(field)) {
      if (used.has(field)) field = null;
      else used.add(field);
    }
    mapping[header] = field;
  });
  return mapping;
}

export interface ImportRecord {
  draft: ContactDraft;
  tags: string[];
  /** Pipeline fields, kept off the draft; applied after the contact is saved. */
  lead?: { status?: LeadStatus; dealValue?: number; dealCurrency?: string };
}

/** "₹1,50,000", "1 500.50", "USD 2500" → number; anything else → undefined. */
export function parseAmount(raw: string): number | undefined {
  const cleaned = raw.replace(/[^\d.,-]/g, '').replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 && n < 1e12 ? Math.round(n * 100) / 100 : undefined;
}

const PHONE_KIND_WORDS: [RegExp, PhoneKind][] = [
  [/mobile|cell|iphone/i, 'mobile'],
  [/fax/i, 'fax'],
  [/work|business|office/i, 'work'],
  [/home/i, 'home'],
  [/whatsapp/i, 'whatsapp'],
];

const EMAIL_KIND_WORDS: [RegExp, EmailKind][] = [
  [/work|business|office/i, 'work'],
  [/home|personal|private/i, 'personal'],
];

/** Google exports put several values in one cell separated by ":::". */
const splitMulti = (v: string) =>
  v
    .split(/\s*:::\s*|\s+\/\s+|\s*;\s*/)
    .map((x) => x.trim())
    .filter(Boolean);

function toE164(value: string, country: CountryCode): string | undefined {
  try {
    const p = parsePhoneNumberFromString(value, country);
    return p?.isValid() ? p.number : undefined;
  } catch {
    return undefined;
  }
}

function leadOf(value: string): LeadRating | null {
  const v = value.trim().toLowerCase();
  if (/\bhot\b|^high$|^a$/.test(v)) return 'hot';
  if (/\bwarm\b|^medium$|^b$/.test(v)) return 'warm';
  if (/\bcold\b|^low$|^c$/.test(v)) return 'cold';
  return null;
}

/** Value of the "… Label" / "… Type" column paired with a value column, if any. */
function siblingLabel(headers: string[], row: string[], header: string): string {
  const base = header.replace(/\s*-?\s*(value|number|address)$/i, '').trim();
  if (base === header) return '';
  for (const suffix of [' - Label', ' - Type', ' Label', ' Type']) {
    const idx = headers.indexOf(`${base}${suffix}`);
    if (idx >= 0) return row[idx] ?? '';
  }
  return '';
}

export function rowToRecord(
  headers: string[],
  row: string[],
  mapping: ColumnMapping,
  defaultCountry: CountryCode,
  source: ContactSource = 'import_csv',
): ImportRecord {
  const d = emptyDraft({ source });
  const tags: string[] = [];
  const lead: NonNullable<ImportRecord['lead']> = {};
  let middle = '';
  let addressText = '';

  headers.forEach((header, i) => {
    const field = mapping[header];
    const raw = (row[i] ?? '').trim();
    if (!field || !raw) return;
    const label = siblingLabel(headers, row, header);

    if (field.startsWith('phone.')) {
      let kind = field.slice(6) as PhoneKind;
      if (label) kind = PHONE_KIND_WORDS.find(([re]) => re.test(label))?.[1] ?? kind;
      for (const value of splitMulti(raw)) {
        d.phones.push({ kind, value, e164: toE164(value, defaultCountry) });
      }
      return;
    }
    if (field.startsWith('email.')) {
      let kind = field.slice(6) as EmailKind;
      if (label) kind = EMAIL_KIND_WORDS.find(([re]) => re.test(label))?.[1] ?? kind;
      for (const value of splitMulti(raw)) d.emails.push({ kind, value: value.toLowerCase() });
      return;
    }
    switch (field) {
      case 'fullName':
        d.fullName = raw;
        break;
      case 'firstName':
        d.firstName = raw;
        break;
      case 'middleName':
        middle = raw;
        break;
      case 'lastName':
        d.lastName = raw;
        break;
      case 'prefix':
        d.prefix = raw;
        break;
      case 'jobTitle':
        d.jobTitle = raw;
        break;
      case 'department':
        d.department = raw;
        break;
      case 'company':
        d.company = raw;
        break;
      case 'website':
        for (const value of splitMulti(raw)) {
          const social = socialKindOfUrl(value);
          if (social) d.socials.push({ kind: social, value });
          else d.websites.push({ value });
        }
        break;
      case 'linkedin':
      case 'twitter':
      case 'instagram':
      case 'facebook':
        d.socials.push({ kind: field as SocialKind, value: raw });
        break;
      case 'street':
        d.address.street = raw;
        break;
      case 'city':
        d.address.city = raw;
        break;
      case 'state':
        d.address.state = raw;
        break;
      case 'postalCode':
        d.address.postalCode = raw;
        break;
      case 'country':
        d.address.country = raw;
        break;
      case 'addressText':
        addressText = raw;
        break;
      case 'notes':
        d.notes = d.notes ? `${d.notes}\n${raw}` : raw;
        break;
      case 'tags':
        for (const t of raw.split(/\s*(?::::|,|;)\s*/)) {
          const name = t.replace(/^\*\s*/, '').trim();
          // Google adds system groups such as "* myContacts"
          if (name && !/^my ?contacts$|^starred$/i.test(name)) tags.push(name);
        }
        break;
      case 'metAt':
        d.metAt = raw;
        break;
      case 'leadRating':
        d.leadRating = leadOf(raw);
        break;
      case 'leadStatus':
        lead.status = parseLeadStatus(raw) ?? undefined;
        break;
      case 'dealValue':
        lead.dealValue = parseAmount(raw);
        if (!lead.dealCurrency) {
          const code = /\b([A-Z]{3})\b/.exec(raw.toUpperCase())?.[1] ?? (raw.includes('₹') ? 'INR' : raw.includes('$') ? 'USD' : raw.includes('€') ? 'EUR' : raw.includes('£') ? 'GBP' : undefined);
          if (code) lead.dealCurrency = code;
        }
        break;
      case 'dealCurrency':
        if (/^[A-Za-z]{3}$/.test(raw)) lead.dealCurrency = raw.toUpperCase();
        break;
      default:
        break;
    }
  });

  if (middle) d.firstName = [d.firstName, middle].filter(Boolean).join(' ');
  if (!d.fullName) d.fullName = [d.prefix, d.firstName, d.lastName].filter(Boolean).join(' ');
  if (addressText && !formatAddress(d.address)) d.address.street = addressText;
  const hasLead = lead.status !== undefined || lead.dealValue !== undefined;
  return { draft: normalizeDraft(d), tags: Array.from(new Set(tags)), ...(hasLead ? { lead } : {}) };
}

/** Converts CSV rows to contact records, dropping rows with no usable data. */
export function rowsToRecords(
  parsed: ParsedCsv,
  mapping: ColumnMapping,
  defaultCountry: CountryCode,
  source: ContactSource = 'import_csv',
): ImportRecord[] {
  return parsed.rows
    .map((row) => rowToRecord(parsed.headers, row, mapping, defaultCountry, source))
    .filter((r) => hasMeaningfulContent(r.draft));
}

export function rowsToDrafts(parsed: ParsedCsv, mapping: ColumnMapping, defaultCountry: CountryCode): ContactDraft[] {
  return rowsToRecords(parsed, mapping, defaultCountry).map((r) => r.draft);
}
