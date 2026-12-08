import { emptyDraft } from '@/features/contacts/draft';

import { assignText, suggestTarget } from '../assign';
import { classifyQr } from '../qrClassify';

describe('classifyQr', () => {
  const base = 'https://cards.example.com';

  it('recognises Tessera card links on the configured host', () => {
    expect(classifyQr('https://cards.example.com/c/AbCdEf1234567x', { cardBaseUrl: base })).toEqual({
      kind: 'card',
      slug: 'AbCdEf1234567x',
    });
    expect(classifyQr('tessera://c/AbCdEf1234567x', { cardBaseUrl: base })).toEqual({ kind: 'card', slug: 'AbCdEf1234567x' });
  });

  it('treats other hosts as plain links', () => {
    expect(classifyQr('https://evil.example.org/c/AbCdEf1234567x', { cardBaseUrl: base }).kind).toBe('url');
  });

  it('parses vCard and MECARD payloads into drafts', () => {
    const v = classifyQr('BEGIN:VCARD\nVERSION:3.0\nFN:Asha Rao\nTEL:+91 98450 12345\nEND:VCARD');
    expect(v.kind).toBe('contact');
    if (v.kind === 'contact') expect(v.draft.phones[0].e164).toBe('+919845012345');
    const m = classifyQr('MECARD:N:Rao,Asha;EMAIL:asha@x.in;;');
    expect(m.kind).toBe('contact');
  });

  it('falls back to text', () => {
    expect(classifyQr('hello world')).toEqual({ kind: 'text', text: 'hello world' });
  });
});

describe('tap-to-assign', () => {
  it('suggests a target from the text shape', () => {
    expect(suggestTarget('priya@acme.in')).toBe('email');
    expect(suggestTarget('www.acme.in')).toBe('website');
    expect(suggestTarget('+91 80 4123 4567')).toBe('phone');
    expect(suggestTarget('Regional Manager')).toBeNull();
  });

  it('adds phones with E.164 and marks the field confirmed', () => {
    const r = assignText(emptyDraft(), '080 4123 4567', 'phone', 'IN');
    expect(r.field).toBe('phones');
    expect(r.patch.phones?.[0]).toMatchObject({ value: '080 4123 4567', e164: '+918041234567' });
  });

  it('appends to address and replaces name parts', () => {
    const d = emptyDraft({ address: { street: '12 MG Road', city: '', state: '', postalCode: '', country: '' } });
    expect(assignText(d, 'Near Metro', 'address').patch.address?.street).toBe('12 MG Road, Near Metro');
    expect(assignText(d, 'Asha Rao', 'fullName').patch).toEqual({ fullName: 'Asha Rao', firstName: '', lastName: '' });
  });
});
