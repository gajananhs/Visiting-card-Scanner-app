import { emptyDraft } from '@/features/contacts/draft';
import { DEFAULT_LEAD_FIELDS, type Contact } from '@/types/models';

import { findDuplicates, mergeConflicts, mergeDrafts, phoneKey, similarity } from '../index';

function contact(id: string, overrides: Partial<Contact>): Contact {
  return {
    ...DEFAULT_LEAD_FIELDS,
    ...emptyDraft(),
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

const existing: Contact[] = [
  contact('a', {
    fullName: 'Rajesh Kumar',
    company: 'Acme Technologies Pvt Ltd',
    phones: [{ kind: 'mobile', value: '98450 12345', e164: '+919845012345' }],
    emails: [{ kind: 'work', value: 'rajesh.kumar@acmetech.in' }],
  }),
  contact('b', { fullName: 'Priya Sharma', company: 'Sunrise Hospital' }),
  contact('c', { fullName: 'Rajesh Kumar', company: 'Totally Different Co' }),
  contact('d', { fullName: 'Gone Person', deletedAt: '2026-02-01T00:00:00.000Z', emails: [{ kind: 'work', value: 'x@y.com' }] }),
];

describe('findDuplicates', () => {
  it('matches on phone regardless of formatting', () => {
    const m = findDuplicates(emptyDraft({ phones: [{ kind: 'mobile', value: '+91-9845012345' }] }), existing);
    expect(m[0].contact.id).toBe('a');
    expect(m[0].reasons).toContain('phone');
  });

  it('matches on e-mail case-insensitively', () => {
    const m = findDuplicates(emptyDraft({ emails: [{ kind: 'work', value: 'Rajesh.Kumar@ACMETECH.in' }] }), existing);
    expect(m.map((x) => x.contact.id)).toEqual(['a']);
  });

  it('matches on name + company even with suffix differences', () => {
    const m = findDuplicates(emptyDraft({ fullName: 'Priya Sharma', company: 'Sunrise Hospital Pvt. Ltd.' }), existing);
    expect(m[0]).toEqual(expect.objectContaining({ reasons: ['name_company'] }));
    expect(m[0].contact.id).toBe('b');
  });

  it('treats a bare name match as a weak hint and ranks stronger matches first', () => {
    const m = findDuplicates(
      emptyDraft({ fullName: 'Rajesh Kumar', company: 'Acme Technologies', phones: [{ kind: 'mobile', value: '9845012345' }] }),
      existing,
    );
    expect(m.map((x) => x.contact.id)).toEqual(['a', 'c']);
    expect(m[1].reasons).toEqual(['name']);
    expect(m[1].score).toBeLessThan(0.8);
  });

  it('ignores deleted contacts and the contact being edited', () => {
    expect(findDuplicates(emptyDraft({ emails: [{ kind: 'work', value: 'x@y.com' }] }), existing)).toEqual([]);
    expect(findDuplicates(emptyDraft({ emails: [{ kind: 'work', value: 'rajesh.kumar@acmetech.in' }] }), existing, 'a')).toEqual([]);
  });
});

describe('helpers', () => {
  it('phoneKey prefers E.164 and falls back to the last 10 digits', () => {
    expect(phoneKey({ value: '098450 12345', e164: null })).toBe('9845012345');
    expect(phoneKey({ value: 'x', e164: '+14155550132' })).toBe('+14155550132');
  });

  it('similarity ignores company suffixes and punctuation', () => {
    expect(similarity('Acme Technologies Pvt. Ltd.', 'ACME TECHNOLOGIES')).toBe(1);
    expect(similarity('Rajesh Kumar', 'Rajesh Kumaar')).toBeGreaterThan(0.85);
    expect(similarity('Rajesh Kumar', 'Meera Iyer')).toBeLessThan(0.3);
  });
});

describe('mergeDrafts', () => {
  const a = emptyDraft({
    fullName: 'Rajesh Kumar',
    firstName: 'Rajesh',
    lastName: 'Kumar',
    jobTitle: 'Manager',
    phones: [{ kind: 'mobile', value: '98450 12345', e164: '+919845012345' }],
    emails: [{ kind: 'work', value: 'rajesh@acme.in' }],
    notes: 'Met at expo',
  });
  const b = emptyDraft({
    fullName: 'Rajesh K.',
    jobTitle: 'Senior Manager',
    company: 'Acme',
    phones: [
      { kind: 'mobile', value: '+91 98450 12345', e164: '+919845012345' },
      { kind: 'office', value: '080 2345 6789', e164: '+918023456789' },
    ],
    emails: [{ kind: 'personal', value: 'RAJESH@gmail.com' }],
    notes: 'Interested in demo',
    isFavorite: true,
  });

  it('lists genuine conflicts only', () => {
    expect(mergeConflicts(a, b)).toEqual(['fullName', 'jobTitle']);
  });

  it('unions multi-value fields, fills blanks and honours choices', () => {
    const merged = mergeDrafts(a, b, { jobTitle: 'secondary' });
    expect(merged.fullName).toBe('Rajesh Kumar');
    expect(merged.jobTitle).toBe('Senior Manager');
    expect(merged.company).toBe('Acme');
    expect(merged.phones.map((p) => p.e164)).toEqual(['+919845012345', '+918023456789']);
    expect(merged.emails.map((e) => e.value)).toEqual(['rajesh@acme.in', 'RAJESH@gmail.com']);
    expect(merged.notes).toBe('Met at expo\n\nInterested in demo');
    expect(merged.isFavorite).toBe(true);
  });

  it('takes the secondary name parts when its name is chosen', () => {
    const merged = mergeDrafts(a, emptyDraft({ fullName: 'Rajesh Kumar Sharma', firstName: 'Rajesh Kumar', lastName: 'Sharma' }), {
      fullName: 'secondary',
    });
    expect(merged).toEqual(expect.objectContaining({ fullName: 'Rajesh Kumar Sharma', lastName: 'Sharma' }));
  });
});
