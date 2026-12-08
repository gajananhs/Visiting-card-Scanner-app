import { defaultVisibility, emptyCardFields } from '@/features/cards/model';
import { emptyDraft } from '@/features/contacts/draft';

import {
  buildVCard,
  cardToVCardInput,
  contactToVCardInput,
  escapeValue,
  foldLine,
  parseMeCard,
  parseVCard,
  socialUrl,
  splitVCards,
  vcardFileName,
} from '../index';

describe('vCard writer', () => {
  it('escapes reserved characters', () => {
    expect(escapeValue('A, B; C\\D\nE')).toBe('A\\, B\\; C\\\\D\\nE');
  });

  it('folds long lines at 75 octets without splitting multi-byte characters', () => {
    const line = `NOTE:${'नमस्ते '.repeat(20)}`;
    const folded = foldLine(line);
    const enc = new TextEncoder();
    for (const part of folded.split('\r\n')) expect(enc.encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });

  it('writes a complete contact', () => {
    const draft = emptyDraft({
      fullName: 'Priya Sharma',
      firstName: 'Priya',
      lastName: 'Sharma',
      jobTitle: 'Head of Sales',
      company: 'Acme Pvt. Ltd.',
      phones: [{ kind: 'mobile', value: '+91 98765 43210' }],
      emails: [{ kind: 'work', value: 'priya@acme.in' }],
      websites: [{ value: 'acme.in' }],
      socials: [{ kind: 'linkedin', value: 'priyasharma' }],
      address: { street: '12, MG Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001', country: 'India' },
    });
    const v = buildVCard(contactToVCardInput(draft));
    expect(v.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\n')).toBe(true);
    expect(v).toContain('N:Sharma;Priya;;;');
    expect(v).toContain('FN:Priya Sharma');
    expect(v).toContain('ORG:Acme Pvt. Ltd.');
    expect(v).toContain('TEL;TYPE=CELL,VOICE:+91 98765 43210');
    expect(v).toContain('EMAIL;TYPE=INTERNET,WORK:priya@acme.in');
    expect(v).toContain('URL:https://acme.in');
    expect(v).toContain('https://www.linkedin.com/in/priyasharma');
    expect(v).toContain('ADR;TYPE=WORK:;;12\\, MG Road;Bengaluru;Karnataka;560001;India');
    expect(v.endsWith('END:VCARD\r\n')).toBe(true);
  });

  it('only includes public fields of a digital card by default', () => {
    const fields = { ...emptyCardFields(), fullName: 'Rahul Verma', phone: '+91 90000 00000', address: 'Secret street', whatsapp: '+91 91111 11111' };
    const v = buildVCard(cardToVCardInput({ fields, visibility: defaultVisibility(), photoUrl: null }));
    expect(v).toContain('FN:Rahul Verma');
    expect(v).toContain('+91 90000 00000');
    expect(v).not.toContain('Secret street');
    expect(v).not.toContain('91111');
  });

  it('builds social URLs from handles', () => {
    expect(socialUrl('instagram', '@tessera')).toBe('https://www.instagram.com/tessera');
    expect(socialUrl('whatsapp', '+91 98765 43210')).toBe('https://wa.me/919876543210');
    expect(socialUrl('linkedin', 'https://linkedin.com/in/x')).toBe('https://linkedin.com/in/x');
  });

  it('makes safe file names', () => {
    expect(vcardFileName('Dr. Anjali Rao / Apollo')).toBe('Dr-Anjali-Rao-Apollo.vcf');
    expect(vcardFileName('')).toBe('contact.vcf');
  });
});

describe('vCard reader', () => {
  it('round-trips the writer output', () => {
    const draft = emptyDraft({
      fullName: 'Priya Sharma',
      firstName: 'Priya',
      lastName: 'Sharma',
      company: 'Acme; Labs',
      jobTitle: 'CTO',
      phones: [{ kind: 'mobile', value: '+91 98765 43210' }],
      emails: [{ kind: 'work', value: 'priya@acme.in' }],
      websites: [{ value: 'https://acme.in' }],
    });
    const parsed = parseVCard(buildVCard(contactToVCardInput(draft)));
    expect(parsed?.fullName).toBe('Priya Sharma');
    expect(parsed?.company).toBe('Acme; Labs');
    expect(parsed?.phones[0]).toMatchObject({ kind: 'mobile', value: '+91 98765 43210', e164: '+919876543210' });
    expect(parsed?.emails[0]).toEqual({ kind: 'work', value: 'priya@acme.in' });
    expect(parsed?.websites[0].value).toBe('https://acme.in');
  });

  it('reads vCard 2.1 with bare types and quoted-printable', () => {
    const text = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Kul=C3=A9;Ana',
      'TEL;CELL:9876543210',
      'TEL;WORK;FAX:02212345678',
      'END:VCARD',
    ].join('\r\n');
    const d = parseVCard(text);
    expect(d?.lastName).toBe('Kulé');
    expect(d?.fullName).toBe('Ana Kulé');
    expect(d?.phones.map((p) => p.kind)).toEqual(['mobile', 'fax']);
  });

  it('handles folded lines and social URLs', () => {
    const text = 'BEGIN:VCARD\nVERSION:3.0\nFN:Long\n  Name\nURL:https://www.linkedin.com/in/long\nEND:VCARD';
    const d = parseVCard(text);
    expect(d?.fullName).toBe('Long Name');
    expect(d?.socials).toEqual([{ kind: 'linkedin', value: 'https://www.linkedin.com/in/long' }]);
  });

  it('parses MECARD QR payloads', () => {
    const d = parseMeCard('MECARD:N:Sharma,Priya;TEL:+919876543210;EMAIL:priya@acme.in;ORG:Acme;URL:acme.in;;');
    expect(d?.fullName).toBe('Priya Sharma');
    expect(d?.company).toBe('Acme');
    expect(d?.phones[0].e164).toBe('+919876543210');
    expect(d?.websites[0].value).toBe('acme.in');
  });

  it('splits multi-contact files', () => {
    const one = 'BEGIN:VCARD\nVERSION:3.0\nFN:A\nEND:VCARD';
    const two = 'BEGIN:VCARD\nVERSION:3.0\nFN:B\nEND:VCARD';
    expect(splitVCards(`${one}\n${two}\n`)).toHaveLength(2);
  });

  it('rejects empty cards', () => {
    expect(parseVCard('BEGIN:VCARD\nVERSION:3.0\nEND:VCARD')).toBeNull();
    expect(parseVCard('hello')).toBeNull();
  });
});
