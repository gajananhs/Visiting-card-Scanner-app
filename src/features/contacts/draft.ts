import type { Contact, ContactDraft, PostalAddress } from '@/types/models';

import { clean } from '@/lib/strings';

export const emptyAddress = (): PostalAddress => ({ street: '', city: '', state: '', postalCode: '', country: '' });

export function emptyDraft(overrides: Partial<ContactDraft> = {}): ContactDraft {
  return {
    prefix: '',
    firstName: '',
    lastName: '',
    fullName: '',
    jobTitle: '',
    department: '',
    company: '',
    phones: [],
    emails: [],
    websites: [],
    socials: [],
    address: emptyAddress(),
    customFields: [],
    notes: '',
    category: '',
    isFavorite: false,
    leadRating: null,
    source: 'manual',
    metAt: '',
    metOn: null,
    avatarUri: null,
    rawOcrText: '',
    ...overrides,
  };
}

export function draftFromContact(c: Contact): ContactDraft {
  const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...draft } = c;
  return draft;
}

/** Keeps `fullName`, `firstName` and `lastName` consistent and trims every field. */
export function normalizeDraft(d: ContactDraft): ContactDraft {
  let firstName = clean(d.firstName);
  let lastName = clean(d.lastName);
  let fullName = clean(d.fullName);
  if (!fullName) fullName = clean(`${firstName} ${lastName}`);
  if (fullName && !firstName && !lastName) {
    const parts = fullName.split(' ');
    lastName = parts.length > 1 ? (parts.pop() ?? '') : '';
    firstName = parts.join(' ');
  }
  return {
    ...d,
    prefix: clean(d.prefix),
    firstName,
    lastName,
    fullName,
    jobTitle: clean(d.jobTitle),
    department: clean(d.department),
    company: clean(d.company),
    phones: d.phones.map((p) => ({ ...p, value: clean(p.value) })).filter((p) => p.value),
    emails: d.emails.map((e) => ({ ...e, value: clean(e.value).toLowerCase() })).filter((e) => e.value),
    websites: d.websites.map((w) => ({ value: clean(w.value) })).filter((w) => w.value),
    socials: d.socials.map((s) => ({ ...s, value: clean(s.value) })).filter((s) => s.value),
    customFields: d.customFields
      .map((f) => ({ label: clean(f.label), value: clean(f.value) }))
      .filter((f) => f.label || f.value),
    address: {
      street: clean(d.address.street),
      city: clean(d.address.city),
      state: clean(d.address.state),
      postalCode: clean(d.address.postalCode),
      country: clean(d.address.country),
    },
    metAt: clean(d.metAt),
    category: clean(d.category),
  };
}

export function hasMeaningfulContent(d: ContactDraft): boolean {
  return Boolean(
    clean(d.fullName) ||
      clean(d.firstName) ||
      clean(d.lastName) ||
      clean(d.company) ||
      d.phones.some((p) => clean(p.value)) ||
      d.emails.some((e) => clean(e.value)),
  );
}

export function formatAddress(a: PostalAddress, multiline = false): string {
  const cityLine = [a.city, a.state].filter(Boolean).join(', ');
  const tail = [cityLine, a.postalCode].filter(Boolean).join(' ');
  const parts = [a.street, tail, a.country].filter(Boolean);
  return parts.join(multiline ? '\n' : ', ');
}
