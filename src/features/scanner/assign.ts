import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

import type { ContactDraft } from '@/types/models';

export type AssignTarget =
  | 'fullName'
  | 'jobTitle'
  | 'company'
  | 'department'
  | 'phone'
  | 'email'
  | 'website'
  | 'address'
  | 'note'
  | 'custom';

export const ASSIGN_OPTIONS: { value: AssignTarget; label: string }[] = [
  { value: 'fullName', label: 'Name' },
  { value: 'jobTitle', label: 'Job title' },
  { value: 'company', label: 'Company' },
  { value: 'department', label: 'Department' },
  { value: 'phone', label: 'Phone' },
  { value: 'email', label: 'Email' },
  { value: 'website', label: 'Website' },
  { value: 'address', label: 'Add to address' },
  { value: 'note', label: 'Add to notes' },
  { value: 'custom', label: 'Custom field' },
];

/** Suggests the most likely target for an unplaced OCR line (shown first in the picker). */
export function suggestTarget(text: string): AssignTarget | null {
  const t = text.trim();
  if (/@/.test(t) && /\.[a-z]{2,}$/i.test(t)) return 'email';
  if (/^(https?:\/\/|www\.)/i.test(t) || /\.(com|in|co|org|net|io)(\/|$)/i.test(t)) return 'website';
  if (t.replace(/\D/g, '').length >= 8 && /^[+\d\s()./-]+$/.test(t)) return 'phone';
  return null;
}

/**
 * Applies a tap-to-assign choice to the draft. Pure: returns the patch to
 * merge plus the review field that should be considered confirmed.
 */
export function assignText(
  draft: ContactDraft,
  text: string,
  target: AssignTarget,
  defaultCountry: CountryCode = 'IN',
): { patch: Partial<ContactDraft>; field?: 'fullName' | 'jobTitle' | 'company' | 'department' | 'phones' | 'emails' | 'websites' | 'address' } {
  const value = text.trim();
  switch (target) {
    case 'fullName':
      return { patch: { fullName: value, firstName: '', lastName: '' }, field: 'fullName' };
    case 'jobTitle':
      return { patch: { jobTitle: draft.jobTitle ? `${draft.jobTitle}, ${value}` : value }, field: 'jobTitle' };
    case 'company':
      return { patch: { company: value }, field: 'company' };
    case 'department':
      return { patch: { department: value }, field: 'department' };
    case 'phone': {
      let e164: string | undefined;
      try {
        const p = parsePhoneNumberFromString(value, defaultCountry);
        e164 = p?.isValid() ? p.number : undefined;
      } catch {
        e164 = undefined;
      }
      return { patch: { phones: [...draft.phones, { kind: 'work', value, e164 }] }, field: 'phones' };
    }
    case 'email':
      return {
        patch: { emails: [...draft.emails, { kind: 'work', value: value.replace(/\s+/g, '').toLowerCase() }] },
        field: 'emails',
      };
    case 'website':
      return { patch: { websites: [...draft.websites, { value: value.replace(/\s+/g, '') }] }, field: 'websites' };
    case 'address': {
      const street = draft.address.street ? `${draft.address.street}, ${value}` : value;
      return { patch: { address: { ...draft.address, street } }, field: 'address' };
    }
    case 'note':
      return { patch: { notes: draft.notes ? `${draft.notes}\n${value}` : value } };
    case 'custom':
      return { patch: { customFields: [...draft.customFields, { label: 'Note', value }] } };
  }
}
