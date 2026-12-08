import { cardDefaults } from '../model';
import { applyFormValues, cardFormSchema, firstErrorMessage, toFormValues } from '../form';
import type { DigitalCard } from '@/types/models';

function card(): DigitalCard {
  const d = cardDefaults();
  return {
    id: 'c1',
    kind: 'personal',
    label: 'Personal card',
    slug: 'AbCdEfGhIjKlMn',
    isActive: true,
    isPrimary: true,
    theme: d.theme,
    fields: { ...d.fields, fullName: 'Asha Iyer' },
    visibility: d.visibility,
    photoLocalUri: null,
    photoUrl: null,
    logoLocalUri: null,
    logoUrl: null,
    viewCount: 0,
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
  };
}

describe('card form', () => {
  it('accepts a valid card', () => {
    expect(cardFormSchema.safeParse(toFormValues(card())).success).toBe(true);
  });

  it('rejects broken contact fields', () => {
    const v = toFormValues(card());
    v.fields.email = 'asha@';
    v.fields.website = 'not a site';
    v.fields.fullName = '';
    const r = cardFormSchema.safeParse(v);
    expect(r.success).toBe(false);
    const paths = r.success ? [] : r.error.issues.map((i) => i.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['fields.email', 'fields.website', 'fields.fullName']));
  });

  it('accepts bare domains and Indian numbers', () => {
    const v = toFormValues(card());
    v.fields.website = 'acme.in';
    v.fields.phone = '+91 98450 12345';
    expect(cardFormSchema.safeParse(v).success).toBe(true);
  });

  it('drops empty links and trims on apply', () => {
    const v = toFormValues(card());
    v.label = '  Work  ';
    v.fields.links = [{ label: ' Site ', url: ' https://x.in ' }];
    const out = applyFormValues(card(), v);
    expect(out.label).toBe('Work');
    expect(out.fields.links).toEqual([{ label: 'Site', url: 'https://x.in' }]);
  });

  it('finds the first nested error message', () => {
    expect(firstErrorMessage({ fields: { email: { message: 'Bad email', ref: {} } } })).toBe('Bad email');
    expect(firstErrorMessage({})).toBeNull();
  });
});
