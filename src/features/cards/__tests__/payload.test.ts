import { contrastRatio, legibleAccent, mix, readableOn } from '../colors';
import { defaultVisibility, emptyCardFields } from '../model';
import { normalizeBaseUrl, publicCardUrl, shareMessage, utf8Length, vcardQrPayload } from '../payload';

const visibility = defaultVisibility();

describe('publicCardUrl', () => {
  it('builds the card URL from a configured base', () => {
    expect(publicCardUrl('AbC123', 'https://cards.example.com/')).toBe('https://cards.example.com/c/AbC123');
  });
  it('returns null when no base is configured', () => {
    expect(publicCardUrl('AbC123', '')).toBeNull();
    expect(publicCardUrl('AbC123', undefined)).toBeNull();
    expect(publicCardUrl('AbC123', 'cards.example.com')).toBeNull();
  });
  it('normalises trailing slashes', () => {
    expect(normalizeBaseUrl('https://x.dev///')).toBe('https://x.dev');
  });
});

describe('vcardQrPayload', () => {
  it('contains only public fields', () => {
    const fields = { ...emptyCardFields(), fullName: 'Asha Iyer', phone: '+91 98450 00000', address: 'Private lane 4' };
    const r = vcardQrPayload({ fields, visibility, photoUrl: null });
    expect(r.payload).toContain('FN:Asha Iyer');
    expect(r.payload).not.toContain('Private lane');
    expect(r.dropped).toEqual([]);
    expect(r.oversize).toBe(false);
  });

  it('drops optional extras in order until the code fits', () => {
    const fields = {
      ...emptyCardFields(),
      fullName: 'Asha Iyer',
      designation: 'Founder',
      company: 'Loom & Lantern Studio',
      phone: '+91 98450 00000',
      email: 'asha@loomlantern.in',
      bio: 'Designer of calm software. '.repeat(30),
      links: [{ label: 'Portfolio', url: 'https://loomlantern.in/work' }],
    };
    const r = vcardQrPayload({ fields, visibility, photoUrl: 'https://cdn.example.com/p.jpg' }, 400);
    expect(r.dropped.slice(0, 2)).toEqual(['Photo link', 'About']);
    expect(r.payload).toContain('asha@loomlantern.in');
    expect(r.payload).not.toContain('Designer of calm');
    expect(r.bytes).toBe(utf8Length(r.payload));
    expect(r.bytes).toBeLessThanOrEqual(400);
  });

  it('reports oversize when essentials alone exceed the limit', () => {
    const fields = { ...emptyCardFields(), fullName: 'A'.repeat(300) };
    const r = vcardQrPayload({ fields, visibility, photoUrl: null }, 100);
    expect(r.oversize).toBe(true);
  });
});

describe('shareMessage', () => {
  it('mentions only public identity fields', () => {
    const fields = { ...emptyCardFields(), fullName: 'Asha Iyer', designation: 'Founder', company: 'Loom' };
    expect(shareMessage({ fields, visibility }, 'https://x.dev/c/1')).toBe(
      "Here's my digital business card — Asha Iyer, Founder · Loom.\nhttps://x.dev/c/1",
    );
    expect(shareMessage({ fields, visibility: { ...visibility, fullName: false } }, null)).toBe(
      "Here's my digital business card.",
    );
  });
});

describe('card colours', () => {
  it('picks readable text colours', () => {
    expect(readableOn('#0D8A72')).toBe('#FFFFFF');
    expect(readableOn('#F6E7A1')).toBe('#14161A');
  });
  it('mixes colours', () => {
    expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
  });
  it('keeps accent text legible on the surface', () => {
    expect(contrastRatio(legibleAccent('#B8860B', '#FFFFFF'), '#FFFFFF')).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(legibleAccent('#14161A', '#141518'), '#141518')).toBeGreaterThanOrEqual(3);
  });
});
