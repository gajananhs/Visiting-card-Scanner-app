import { normalizeForMatch } from '@/lib/strings';
import type { Contact, ContactDraft, EmailEntry, PhoneEntry, SocialEntry, WebsiteEntry } from '@/types/models';

export type MatchReason = 'phone' | 'email' | 'name_company' | 'name';

export interface DuplicateMatch {
  contact: Contact;
  score: number;
  reasons: MatchReason[];
}

/** Comparable key for a phone: E.164 when known, otherwise the last 10 digits. */
export function phoneKey(p: Pick<PhoneEntry, 'value' | 'e164'>): string {
  if (p.e164) return p.e164;
  const digits = p.value.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function phoneKeys(phones: PhoneEntry[]): Set<string> {
  const out = new Set<string>();
  for (const p of phones) {
    const key = phoneKey(p);
    if (key.replace(/\D/g, '').length < 7) continue;
    out.add(key);
    // Also index the national 10-digit tail so "+91 98450 12345" matches "9845012345".
    const digits = key.replace(/\D/g, '');
    if (digits.length >= 10) out.add(digits.slice(-10));
  }
  return out;
}

const emailKey = (e: EmailEntry) => e.value.trim().toLowerCase();

function bigrams(s: string): string[] {
  const t = ` ${s} `;
  const out: string[] = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}

/** Sørensen–Dice similarity on character bigrams of the normalised strings (0…1). */
export function similarity(a: string, b: string): number {
  const x = normalizeForMatch(a).replace(/\b(pvt|private|ltd|limited|llp|inc|the|co)\b/g, '').replace(/\s+/g, ' ').trim();
  const y = normalizeForMatch(b).replace(/\b(pvt|private|ltd|limited|llp|inc|the|co)\b/g, '').replace(/\s+/g, ' ').trim();
  if (!x || !y) return 0;
  if (x === y) return 1;
  const bx = bigrams(x);
  const by = bigrams(y);
  const counts = new Map<string, number>();
  bx.forEach((g) => counts.set(g, (counts.get(g) ?? 0) + 1));
  let overlap = 0;
  for (const g of by) {
    const c = counts.get(g) ?? 0;
    if (c > 0) {
      overlap++;
      counts.set(g, c - 1);
    }
  }
  return (2 * overlap) / (bx.length + by.length);
}

const nameOf = (c: Pick<ContactDraft, 'fullName' | 'firstName' | 'lastName'>) =>
  c.fullName || `${c.firstName} ${c.lastName}`.trim();

/**
 * Finds existing contacts that are probably the same person as `draft`.
 * Phone and e-mail matches are decisive; name + company is strong; an exact
 * name alone is only a hint (common names collide).
 */
export function findDuplicates(draft: ContactDraft, existing: Contact[], excludeId?: string): DuplicateMatch[] {
  const phones = phoneKeys(draft.phones);
  const emails = new Set(draft.emails.map(emailKey).filter(Boolean));
  const name = nameOf(draft);
  const matches: DuplicateMatch[] = [];

  for (const c of existing) {
    if (c.id === excludeId || c.deletedAt) continue;
    const reasons: MatchReason[] = [];
    let score = 0;

    const theirPhones = phoneKeys(c.phones);
    if ([...phones].some((p) => theirPhones.has(p))) {
      reasons.push('phone');
      score += 1;
    }
    if (c.emails.some((e) => emails.has(emailKey(e)))) {
      reasons.push('email');
      score += 1;
    }
    const nameSim = name ? similarity(name, nameOf(c)) : 0;
    const companySim = draft.company && c.company ? similarity(draft.company, c.company) : 0;
    if (nameSim >= 0.85 && companySim >= 0.7) {
      reasons.push('name_company');
      score += 0.8;
    } else if (nameSim === 1 && name.includes(' ')) {
      reasons.push('name');
      score += 0.4;
    }
    if (score >= 0.4) matches.push({ contact: c, score, reasons });
  }
  return matches.sort((a, b) => b.score - a.score);
}

export const isStrongMatch = (m: DuplicateMatch) => m.score >= 0.8;

/* --------------------------------- merging -------------------------------- */

export const SCALAR_FIELDS = ['fullName', 'jobTitle', 'department', 'company', 'notes', 'metAt'] as const;
export type ScalarField = (typeof SCALAR_FIELDS)[number];

export const SCALAR_LABELS: Record<ScalarField, string> = {
  fullName: 'Name',
  jobTitle: 'Designation',
  department: 'Department',
  company: 'Company',
  notes: 'Notes',
  metAt: 'Met at',
};

/** Scalar fields where both contacts have different non-empty values. */
export function mergeConflicts(a: ContactDraft, b: ContactDraft): ScalarField[] {
  return SCALAR_FIELDS.filter((f) => {
    if (f === 'notes') return false; // notes are concatenated, never a conflict
    const x = a[f]?.trim();
    const y = b[f]?.trim();
    return Boolean(x && y && normalizeForMatch(x) !== normalizeForMatch(y));
  });
}

function unionBy<T>(a: T[], b: T[], key: (t: T) => string): T[] {
  const seen = new Set(a.map(key));
  return [...a, ...b.filter((x) => !seen.has(key(x)) && (seen.add(key(x)), true))];
}

/**
 * Combines two contacts. Multi-value fields are unioned (deduplicated),
 * empty scalar fields are filled from the other side, and `choices` decide
 * genuine conflicts (defaulting to the primary).
 */
export function mergeDrafts(
  primary: ContactDraft,
  secondary: ContactDraft,
  choices: Partial<Record<ScalarField, 'primary' | 'secondary'>> = {},
): ContactDraft {
  const pick = (f: ScalarField) => {
    const p = primary[f]?.trim() ?? '';
    const s = secondary[f]?.trim() ?? '';
    if (!p) return s;
    if (!s) return p;
    return choices[f] === 'secondary' ? s : p;
  };
  const fullName = pick('fullName');
  const nameFromSecondary = fullName !== primary.fullName.trim() && fullName === secondary.fullName.trim();
  const address = Object.values(primary.address).some(Boolean) ? primary.address : secondary.address;

  return {
    ...primary,
    prefix: primary.prefix || secondary.prefix,
    fullName,
    firstName: nameFromSecondary ? secondary.firstName : primary.firstName || secondary.firstName,
    lastName: nameFromSecondary ? secondary.lastName : primary.lastName || secondary.lastName,
    jobTitle: pick('jobTitle'),
    department: pick('department'),
    company: pick('company'),
    metAt: pick('metAt'),
    notes: [primary.notes.trim(), secondary.notes.trim()].filter(Boolean).filter((n, i, all) => all.indexOf(n) === i).join('\n\n'),
    phones: unionBy<PhoneEntry>(primary.phones, secondary.phones, phoneKey),
    emails: unionBy<EmailEntry>(primary.emails, secondary.emails, emailKey),
    websites: unionBy<WebsiteEntry>(primary.websites, secondary.websites, (w) => w.value.toLowerCase().replace(/^https?:\/\/(www\.)?|^www\.|\/$/g, '')),
    socials: unionBy<SocialEntry>(primary.socials, secondary.socials, (s) => `${s.kind}:${s.value.toLowerCase()}`),
    customFields: unionBy(primary.customFields, secondary.customFields, (f) => `${f.label}:${f.value}`.toLowerCase()),
    address,
    isFavorite: primary.isFavorite || secondary.isFavorite,
    leadRating: primary.leadRating ?? secondary.leadRating,
    avatarUri: primary.avatarUri ?? secondary.avatarUri,
    rawOcrText: [primary.rawOcrText, secondary.rawOcrText].filter(Boolean).join('\n---\n'),
    metOn: primary.metOn ?? secondary.metOn,
    category: primary.category || secondary.category,
  };
}
