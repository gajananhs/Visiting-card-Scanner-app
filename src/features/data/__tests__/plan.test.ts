import { emptyDraft } from '@/features/contacts/draft';
import { DEFAULT_LEAD_FIELDS, type Contact, type ContactDraft } from '@/types/models';

import type { ImportRecord } from '../csv';
import { planImport, summarizePlan } from '../plan';

const existing = (id: string, d: Partial<ContactDraft>): Contact => ({
  ...DEFAULT_LEAD_FIELDS,
  ...emptyDraft(d),
  id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
});
const rec = (d: Partial<ContactDraft>, tags: string[] = []): ImportRecord => ({ draft: emptyDraft(d), tags });

const book = [
  existing('a', { fullName: 'Priya Sharma', company: 'Acme', phones: [{ kind: 'mobile', value: '+91 98765 43210', e164: '+919876543210' }] }),
  existing('b', { fullName: 'Rahul Verma', emails: [{ kind: 'work', value: 'rahul@infosys.com' }] }),
];

describe('planImport', () => {
  it('creates new contacts and skips duplicates with the skip strategy', () => {
    const plan = planImport(
      [
        rec({ fullName: 'P. Sharma', phones: [{ kind: 'mobile', value: '98765 43210' }] }),
        rec({ fullName: 'Someone New', phones: [{ kind: 'mobile', value: '91234 56789' }] }),
      ],
      book,
      'skip',
    );
    expect(plan.map((a) => a.type)).toEqual(['skip', 'create']);
    expect(plan[0]).toMatchObject({ matchName: 'Priya Sharma', inBatch: false });
  });

  it('merges into existing contacts, unioning multi-value fields', () => {
    const plan = planImport(
      [rec({ fullName: 'Rahul Verma', emails: [{ kind: 'work', value: 'RAHUL@infosys.com' }], phones: [{ kind: 'work', value: '080 2852 0261' }], jobTitle: 'VP' })],
      book,
      'merge',
    );
    expect(plan[0].type).toBe('merge');
    if (plan[0].type !== 'merge') throw new Error();
    expect(plan[0].targetId).toBe('b');
    expect(plan[0].merged.jobTitle).toBe('VP');
    expect(plan[0].merged.emails).toHaveLength(1);
    expect(plan[0].merged.phones).toHaveLength(1);
  });

  it('deduplicates rows within the same file', () => {
    const rows = [
      rec({ fullName: 'Asha Iyer', emails: [{ kind: 'work', value: 'asha@x.in' }] }, ['Clients']),
      rec({ fullName: 'Asha Iyer', emails: [{ kind: 'work', value: 'asha@x.in' }], phones: [{ kind: 'mobile', value: '+91 99999 00000' }] }, ['Pune']),
    ];
    const merged = planImport(rows, [], 'merge');
    expect(summarizePlan(merged)).toEqual({ create: 1, merge: 0, skip: 1 });
    if (merged[0].type !== 'create') throw new Error();
    expect(merged[0].record.draft.phones).toHaveLength(1);
    expect(merged[0].record.tags).toEqual(['Clients', 'Pune']);

    expect(summarizePlan(planImport(rows, [], 'skip'))).toEqual({ create: 1, merge: 0, skip: 1 });
  });

  it('folds several rows matching the same existing contact into one merge', () => {
    const plan = planImport(
      [
        rec({ fullName: 'Priya Sharma', phones: [{ kind: 'mobile', value: '+91 98765 43210' }], jobTitle: 'CTO' }),
        rec({ fullName: 'Priya Sharma', phones: [{ kind: 'mobile', value: '9876543210' }], emails: [{ kind: 'work', value: 'priya@acme.in' }] }),
      ],
      book,
      'merge',
    );
    expect(summarizePlan(plan)).toEqual({ create: 0, merge: 1, skip: 1 });
    if (plan[0].type !== 'merge') throw new Error();
    expect(plan[0].merged.jobTitle).toBe('CTO');
    expect(plan[0].merged.emails.map((e) => e.value)).toEqual(['priya@acme.in']);
  });

  it('keeps everything with keep-both', () => {
    const plan = planImport([rec({ fullName: 'Priya Sharma', phones: [{ kind: 'mobile', value: '9876543210' }] })], book, 'keep-both');
    expect(plan[0].type).toBe('create');
  });

  it('does not treat a shared first name as a duplicate', () => {
    const plan = planImport([rec({ fullName: 'Priya Nair', company: 'Wipro' })], book, 'skip');
    expect(plan[0].type).toBe('create');
  });
});
