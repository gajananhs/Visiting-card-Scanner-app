import { DEFAULT_LEAD_FIELDS, type ContactListItem } from '@/types/models';

import { emptyDraft } from '../draft';
import { buildSections, indexLetter } from '../sections';

const item = (fullName: string, company = '', createdAt = '2026-01-01T10:00:00.000Z'): ContactListItem => ({
  ...DEFAULT_LEAD_FIELDS,
  ...emptyDraft({ fullName, company }),
  id: fullName || company,
  createdAt,
  updatedAt: createdAt,
  deletedAt: null,
  tags: [],
  thumbnailUri: null,
});

describe('contact sections', () => {
  it('maps names to index letters', () => {
    expect(indexLetter('Ánanya')).toBe('A');
    expect(indexLetter('9 to 5 Co')).toBe('#');
    expect(indexLetter('राहुल')).toBe('#');
  });

  it('groups by letter with # last', () => {
    const s = buildSections([item('123 Studio'), item('Aditi'), item('arjun'), item('Bala')], 'name');
    expect(s.map((x) => x.title)).toEqual(['A', 'B', '#']);
    expect(s[0].data).toHaveLength(2);
  });

  it('groups by company, keeping repository order', () => {
    const s = buildSections([item('A', 'Acme'), item('B', 'acme'), item('C', '')], 'company');
    expect(s.map((x) => x.title)).toEqual(['Acme', 'No company']);
    expect(s[0].data).toHaveLength(2);
  });

  it('uses company as the name when the contact has no name', () => {
    const s = buildSections([item('', 'Zeta Corp')], 'name');
    expect(s[0].title).toBe('Z');
  });
});
