import { BUILTIN_TEMPLATES, firstName, missingValues, renderTemplate, templatesFor } from '../templates';

describe('renderTemplate', () => {
  it('fills known placeholders', () => {
    expect(renderTemplate('Hi {first_name}, this is {my_name} from {my_company}.', { first_name: 'Asha', my_name: 'Dev', my_company: 'Demo Co' })).toBe(
      'Hi Asha, this is Dev from Demo Co.',
    );
  });

  it('drops empty placeholders without leaving broken phrasing', () => {
    expect(renderTemplate('Great meeting you at {event}. Thanks!', {})).toBe('Great meeting you. Thanks!');
    expect(renderTemplate('Hi {first_name}, thanks', {})).toBe('Hi, thanks');
    expect(renderTemplate('Regards,\n{my_name}, {my_company}', { my_name: 'Dev' })).toBe('Regards,\nDev');
  });

  it('leaves unknown placeholders as typed', () => {
    expect(renderTemplate('Code {promo}', {})).toBe('Code {promo}');
  });

  it('every built-in renders with no stray braces when all values exist', () => {
    const all = { first_name: 'A', name: 'A B', company: 'C', event: 'E', my_name: 'M', my_company: 'MC', my_phone: '1', my_card_link: 'https://x' };
    for (const t of BUILTIN_TEMPLATES) {
      expect(renderTemplate(t.body, all)).not.toMatch(/[{}]/);
      expect(renderTemplate(t.subject, all)).not.toMatch(/[{}]/);
    }
  });
});

describe('template helpers', () => {
  it('lists missing values once', () => {
    expect(missingValues('{first_name} {first_name} {event} {promo}', { first_name: 'A' })).toEqual(['event']);
  });
  it('filters by channel and keeps built-ins first', () => {
    const own = [
      { ...BUILTIN_TEMPLATES[0], id: 'u1', name: 'Mine', channel: 'email' as const },
      { ...BUILTIN_TEMPLATES[0], id: 'u2', name: 'WA only', channel: 'whatsapp' as const },
    ];
    const wa = templatesFor('whatsapp', own);
    expect(wa[0].id.startsWith('builtin:')).toBe(true);
    expect(wa.map((t) => t.id)).toContain('u2');
    expect(wa.map((t) => t.id)).not.toContain('u1');
  });
  it('derives a first name', () => {
    expect(firstName('Asha Rao', '')).toBe('Asha');
    expect(firstName('Asha Rao', 'Ash')).toBe('Ash');
  });
});
