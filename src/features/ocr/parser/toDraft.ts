import type { ContactDraft } from '@/types/models';

import { emptyDraft } from '@/features/contacts/draft';

import { levelOf, type ConfidenceLevel, type ParsedCard } from './types';

export type ReviewField = 'fullName' | 'jobTitle' | 'company' | 'department' | 'address' | 'phones' | 'emails' | 'websites';

/** Converts parser output into an editable contact draft. */
export function toDraft(parsed: ParsedCard): ContactDraft {
  return emptyDraft({
    prefix: parsed.prefix,
    fullName: parsed.fullName?.value ?? '',
    firstName: parsed.firstName,
    lastName: parsed.lastName,
    jobTitle: parsed.jobTitle?.value ?? '',
    department: parsed.department?.value ?? '',
    company: parsed.company?.value ?? '',
    phones: parsed.phones.map(({ kind, value, e164 }) => ({ kind, value, e164 })),
    emails: parsed.emails.map(({ kind, value }) => ({ kind, value })),
    websites: parsed.websites.map(({ value }) => ({ value })),
    socials: parsed.socials.map(({ kind, value }) => ({ kind, value })),
    address: parsed.address
      ? {
          street: parsed.address.street,
          city: parsed.address.city,
          state: parsed.address.state,
          postalCode: parsed.address.postalCode,
          country: parsed.address.country,
        }
      : { street: '', city: '', state: '', postalCode: '', country: '' },
    customFields: parsed.customFields.map(({ label, value }) => ({ label, value })),
    source: 'scan',
    rawOcrText: parsed.rawText,
  });
}

/** Confidence level per review field (absent = nothing detected). */
export function fieldConfidences(parsed: ParsedCard): Partial<Record<ReviewField, ConfidenceLevel>> {
  const out: Partial<Record<ReviewField, ConfidenceLevel>> = {};
  if (parsed.fullName) out.fullName = levelOf(parsed.fullName.confidence);
  if (parsed.jobTitle) out.jobTitle = levelOf(parsed.jobTitle.confidence);
  if (parsed.company) out.company = levelOf(parsed.company.confidence);
  if (parsed.department) out.department = levelOf(parsed.department.confidence);
  if (parsed.address) out.address = levelOf(parsed.address.confidence);
  const min = (xs: { confidence: number }[]) => (xs.length ? Math.min(...xs.map((x) => x.confidence)) : null);
  const p = min(parsed.phones);
  if (p !== null) out.phones = levelOf(p);
  const e = min(parsed.emails);
  if (e !== null) out.emails = levelOf(e);
  const w = min(parsed.websites);
  if (w !== null) out.websites = levelOf(w);
  return out;
}
