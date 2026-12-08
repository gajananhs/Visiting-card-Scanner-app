import { emptyDraft } from '../draft';
import { validateDraft } from '../validation';

describe('validateDraft', () => {
  it('rejects a completely empty contact', () => {
    const r = validateDraft(emptyDraft());
    expect(r.ok).toBe(false);
    expect(r.errors.fullName).toMatch(/at least/);
  });

  it('accepts a contact with only a phone number', () => {
    expect(validateDraft(emptyDraft({ phones: [{ kind: 'mobile', value: '98765 43210' }] })).ok).toBe(true);
  });

  it('flags malformed emails and short phones by path', () => {
    const r = validateDraft(
      emptyDraft({
        fullName: 'A',
        emails: [{ kind: 'work', value: 'not-an-email' }],
        phones: [{ kind: 'mobile', value: '12' }],
      }),
    );
    expect(r.ok).toBe(false);
    expect(r.errors['emails.0.value']).toBeDefined();
    expect(r.errors['phones.0.value']).toBeDefined();
  });

  it('ignores blank rows', () => {
    const r = validateDraft(emptyDraft({ fullName: 'A', emails: [{ kind: 'work', value: '' }] }));
    expect(r.ok).toBe(true);
  });
});
