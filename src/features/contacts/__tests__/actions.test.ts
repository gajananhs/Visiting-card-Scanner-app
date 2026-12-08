import { dialUrl, emailUrl, mapsUrl, smsUrl, toE164, webUrl, whatsappUrl } from '../actions';

describe('contact action URLs', () => {
  it('dials E.164 when the number parses', () => {
    expect(dialUrl({ value: '098765 43210' })).toBe('tel:+919876543210');
    expect(dialUrl({ value: 'x', e164: '+14155550100' })).toBe('tel:+14155550100');
  });

  it('falls back to digits for unparseable numbers', () => {
    expect(dialUrl({ value: '1800-123 (ext 4)' })).toBe('tel:18001234');
    expect(dialUrl({ value: '12' })).toBeNull();
  });

  it('builds SMS URLs from the dial URL', () => {
    expect(smsUrl({ value: '+91 98765 43210' })).toBe('sms:+919876543210');
  });

  it('adds the default calling code for WhatsApp', () => {
    expect(whatsappUrl({ value: '98765 43210' })).toBe('https://wa.me/919876543210');
    expect(whatsappUrl({ value: '+44 7700 900123' })).toBe('https://wa.me/447700900123');
    expect(whatsappUrl({ value: '98765 43210' }, 'IN', 'Hi there')).toBe('https://wa.me/919876543210?text=Hi%20there');
    expect(whatsappUrl({ value: '123' })).toBeNull();
  });

  it('computes E.164 with the default country', () => {
    expect(toE164({ value: '022 2345 6789' })).toBe('+912223456789');
    expect(toE164({ value: 'abc' })).toBeNull();
  });

  it('validates and encodes email links', () => {
    expect(emailUrl('priya@acme.in', { subject: 'Great meeting you' })).toBe(
      'mailto:priya@acme.in?subject=Great%20meeting%20you',
    );
    expect(emailUrl('not an email')).toBeNull();
  });

  it('adds a scheme to bare websites', () => {
    expect(webUrl('acme.in')).toBe('https://acme.in');
    expect(webUrl('http://acme.in')).toBe('http://acme.in');
    expect(webUrl('  ')).toBeNull();
  });

  it('builds platform maps URLs from structured addresses', () => {
    const a = { street: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001', country: 'India' };
    expect(mapsUrl(a, 'android')).toMatch(/^geo:0,0\?q=12%20MG%20Road/);
    expect(mapsUrl(a, 'ios')).toMatch(/^https:\/\/maps\.apple\.com\/\?q=/);
    expect(mapsUrl(a, 'web')).toMatch(/^https:\/\/www\.google\.com\/maps\/search/);
    expect(mapsUrl({ street: '', city: '', state: '', postalCode: '', country: '' }, 'ios')).toBeNull();
  });
});
