import { parseBusinessCard } from '../index';
import { card } from '../__fixtures__/card';

describe('parseBusinessCard — more Indian formats', () => {
  it('reads STD codes in brackets and bare .co.in domains', () => {
    const parsed = parseBusinessCard(
      card(
        ['Venkata Sai Krishna', 24],
        'Assistant Vice President',
        ['Meridian Capital Advisors', 22],
        'Ph: (022) 2345 6789',
        'Mobile: 9821098210',
        'VSKrishna@MeridianCap.co.in',
        'meridiancap.co.in',
        '701, Hallmark Business Plaza, Bandra (E), Mumbai - 400051',
      ),
    );
    expect(parsed.fullName?.value).toBe('Venkata Sai Krishna');
    expect(parsed.jobTitle?.value).toBe('Assistant Vice President');
    expect(parsed.company?.value).toBe('Meridian Capital Advisors');
    expect(parsed.phones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'office', e164: '+912223456789' }),
        expect.objectContaining({ kind: 'mobile', e164: '+919821098210' }),
      ]),
    );
    expect(parsed.emails[0].value).toBe('vskrishna@meridiancap.co.in');
    expect(parsed.websites[0].value).toBe('meridiancap.co.in');
    expect(parsed.address).toEqual(expect.objectContaining({ city: 'Mumbai', postalCode: '400051', country: 'India' }));
  });

  it('copes with a company-only card', () => {
    const parsed = parseBusinessCard(
      card(
        ['GREENLEAF ORGANICS PVT LTD', 28],
        'Plot 45, MIDC Industrial Area, Chakan, Pune 410501',
        'Tel: 020-6789 1234',
        'sales@greenleaforganics.com',
      ),
    );
    expect(parsed.company?.value).toBe('GREENLEAF ORGANICS PVT LTD');
    expect(parsed.fullName).toBeNull();
    expect(parsed.address).toEqual(expect.objectContaining({ city: 'Pune', state: 'Maharashtra', postalCode: '410501' }));
  });

  it('handles Gurgaon spellings and an unknown town before the PIN', () => {
    const parsed = parseBusinessCard(
      card(['Rohit Malhotra', 24], 'Founder & CEO', ['Kitebird Labs', 20], 'rohit@kitebird.io', 'DLF Cyber City, Phase 2, Gurgaon 122002'),
    );
    expect(parsed.address).toEqual(expect.objectContaining({ city: 'Gurugram', state: 'Haryana', postalCode: '122002', country: 'India' }));
    expect(parsed.jobTitle?.value).toBe('Founder & CEO');

    const town = parseBusinessCard(card('Survey No. 112, Peenya Road, Tumkur - 572101'));
    expect(town.address).toEqual(expect.objectContaining({ city: 'Tumkur', state: 'Karnataka', postalCode: '572101' }));
  });

  it('keeps chartered-accountant prefixes', () => {
    const parsed = parseBusinessCard(card(['CA Neelam Joshi', 24], 'Partner', 'Joshi & Associates', 'neelam@joshiassociates.in'));
    expect(parsed.prefix).toBe('CA');
    expect(parsed.fullName?.value).toBe('Neelam Joshi');
    expect(parsed.company?.value).toBe('Joshi & Associates');
    expect(parsed.jobTitle?.value).toBe('Partner');
  });

  it('never duplicates a number seen twice', () => {
    const parsed = parseBusinessCard(card(['Amit Shah', 24], 'M: 98250 12345', 'WhatsApp: +91 98250 12345'));
    expect(parsed.phones).toHaveLength(1);
    expect(parsed.phones[0].e164).toBe('+919825012345');
  });
});

describe('stateFromPin', () => {
  const { stateFromPin } = jest.requireActual('../pincodes') as typeof import('../pincodes');
  it.each([
    ['560001', 'Karnataka'],
    ['400051', 'Maharashtra'],
    ['403001', 'Goa'],
    ['110001', 'Delhi'],
    ['248001', 'Uttarakhand'],
    ['201301', 'Uttar Pradesh'],
    ['834001', 'Jharkhand'],
    ['800001', 'Bihar'],
    ['737101', 'Sikkim'],
    ['160017', null],
    ['012345', null],
  ])('%s → %s', (pin, state) => {
    expect(stateFromPin(pin)).toBe(state);
  });
});
