import { cardDisplay, prettyUrl } from '../display';
import { defaultCardTheme, defaultVisibility, emptyCardFields } from '../model';
import { cardToContactPrefill, publicPayloadToCard } from '../publicCard';

describe('publicPayloadToCard', () => {
  it('maps RPC JSON and treats absent keys as private', () => {
    const card = publicPayloadToCard({
      slug: 'AbCdEfGhIjKlMn',
      kind: 'personal',
      theme: { templateId: 'split', accentColor: '#2F5FD0', font: 'serif', align: 'center', dark: true },
      fields: { fullName: 'Asha Iyer', email: 'asha@x.in', links: [{ label: 'Site', url: 'https://x.in' }, { label: '', url: '' }] },
      photoUrl: null,
      logoUrl: 'https://cdn/x.png',
      updatedAt: null,
    });
    expect(card.theme).toEqual({ templateId: 'split', accentColor: '#2F5FD0', font: 'serif', align: 'center', dark: true });
    expect(card.fields.fullName).toBe('Asha Iyer');
    expect(card.fields.links).toEqual([{ label: 'Site', url: 'https://x.in' }]);
    expect(card.visibility.phone).toBe(false);
    expect(card.visibility.email).toBe(true);
    expect(card.visibility.logo).toBe(true);
    expect(card.visibility.photo).toBe(false);
  });

  it('falls back to safe defaults for malformed themes', () => {
    const card = publicPayloadToCard({
      slug: 'x',
      kind: 'x',
      theme: { templateId: 'nope' as never, accentColor: 'red' },
      fields: null,
      photoUrl: null,
      logoUrl: null,
      updatedAt: null,
    });
    expect(card.theme.templateId).toBe('minimal');
    expect(card.theme.accentColor).toBe(defaultCardTheme().accentColor);
  });
});

describe('cardToContactPrefill', () => {
  it('turns card fields into a contact draft', () => {
    const fields = { ...emptyCardFields(), fullName: 'Asha', phone: '+91 1', whatsapp: '+91 1', linkedin: 'asha', website: 'x.in' };
    const d = cardToContactPrefill({ fields });
    expect(d.phones).toEqual([{ kind: 'mobile', value: '+91 1' }]);
    expect(d.socials).toEqual([{ kind: 'linkedin', value: 'asha' }]);
    expect(d.websites).toEqual([{ value: 'x.in' }]);
    expect(d.source).toBe('qr');
  });
});

describe('cardDisplay', () => {
  const base = {
    theme: defaultCardTheme(),
    visibility: defaultVisibility(),
    photoLocalUri: 'file:///p.jpg',
    photoUrl: null,
    logoLocalUri: null,
    logoUrl: null,
  };

  it('hides private fields and the photo in public mode', () => {
    const fields = { ...emptyCardFields(), fullName: 'Asha', address: 'Home', phone: '1' };
    const d = cardDisplay({ ...base, fields, visibility: { ...defaultVisibility(), photo: false } }, { publicOnly: true });
    expect(d.lines.map((l) => l.kind)).toEqual(['phone']);
    expect(d.photoUri).toBeNull();
    const own = cardDisplay({ ...base, fields, visibility: { ...defaultVisibility(), photo: false } });
    expect(own.lines.map((l) => l.kind)).toEqual(['phone', 'address']);
    expect(own.photoUri).toBe('file:///p.jpg');
  });

  it('shows placeholders only when asked', () => {
    expect(cardDisplay({ ...base, fields: emptyCardFields() }, { placeholders: true }).name).toBe('Your name');
    expect(cardDisplay({ ...base, fields: emptyCardFields() }).isEmpty).toBe(true);
  });

  it('prettifies URLs', () => {
    expect(prettyUrl('https://www.acme.in/')).toBe('acme.in');
  });
});
