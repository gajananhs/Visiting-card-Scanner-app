import { parseBusinessCard } from '../index';
import { toDraft } from '../toDraft';
import { card } from '../__fixtures__/card';
import type { OcrDocument } from '../types';

/** One OCR line at an explicit position, for multi-column / multi-block layouts. */
const at = (text: string, blockIndex: number, left: number, top: number, height = 20) => ({
  text,
  blockIndex,
  frame: { left, top, width: text.length * height * 0.5, height },
});
const doc = (lines: ReturnType<typeof at>[]): OcrDocument => ({ text: lines.map((l) => l.text).join('\n'), lines });

/** Street must never pick up contact details. */
function expectCleanStreet(street: string | undefined) {
  expect(street).toBeTruthy();
  expect(street).not.toMatch(/@|www\.|https?:|\+91|\d{5}\s?\d{5}/i);
}

// Recognised text supplied with the bug report (address lines verbatim; the
// rest of the card is made up).
const QUICKAIR_ADDRESS = [
  'Ground Floor and Mezzanine Floor,',
  'Plot No. 85/0, Industrial Suburb,',
  'Industrial Layout, Yeshwanthpur,',
  'Bengaluru, Karnataka - 560 022, INDIA.',
];
const QUICKAIR_EXPECTED = {
  street: 'Ground Floor and Mezzanine Floor, Plot No. 85/0, Industrial Suburb, Industrial Layout, Yeshwanthpur',
  city: 'Bengaluru',
  state: 'Karnataka',
  postalCode: '560022',
  country: 'India',
};

describe('address regression — multi-line industrial address (bug report card)', () => {
  it('reads all four lines when they are one OCR block', () => {
    const parsed = parseBusinessCard(
      card(
        ['QUICKAIR', 30],
        'Engineering Pvt. Ltd.',
        '|',
        ['Arjun Rao', 24],
        'Manager - Business Development',
        '|',
        ...QUICKAIR_ADDRESS,
        '|',
        'Tel: +91 80 2337 0000',
        'Mob: +91 98450 12345',
        'E-mail: sales@example-quickair.in, service@example-quickair.in',
        'www.example-quickair.in',
      ),
    );
    expect(parsed.address).toEqual(expect.objectContaining(QUICKAIR_EXPECTED));
    expect(parsed.address!.confidence).toBeGreaterThanOrEqual(0.8);
    // The review form receives every field.
    expect(toDraft(parsed).address).toEqual(QUICKAIR_EXPECTED);
    // The full recognised text is kept for manual review.
    for (const line of QUICKAIR_ADDRESS) expect(parsed.rawText).toContain(line);
    expect(toDraft(parsed).rawOcrText).toBe(parsed.rawText);
  });

  it('keeps the street when contact details sit in a second column at the same height', () => {
    const parsed = parseBusinessCard(
      doc([
        at('QUICKAIR', 0, 20, 10, 30),
        at('Arjun Rao', 1, 20, 60, 24),
        at('Manager - Business Development', 1, 20, 90),
        at(QUICKAIR_ADDRESS[0], 2, 20, 140),
        at(QUICKAIR_ADDRESS[1], 2, 20, 168),
        at(QUICKAIR_ADDRESS[2], 2, 20, 196),
        at(QUICKAIR_ADDRESS[3], 2, 20, 224),
        at('Tel: +91 80 2337 0000', 3, 440, 140),
        at('Mob: +91 98450 12345', 3, 440, 168),
        at('sales@example-quickair.in', 3, 440, 196),
        at('www.example-quickair.in', 3, 440, 224),
      ]),
    );
    expect(parsed.address).toEqual(expect.objectContaining(QUICKAIR_EXPECTED));
    expect(parsed.unassigned.map((u) => u.text)).not.toContain('Ground Floor and Mezzanine Floor');
  });

  it('keeps the street when OCR splits every address line into its own block with an e-mail between', () => {
    const parsed = parseBusinessCard(
      doc([
        at('QUICKAIR Engineering Pvt. Ltd.', 0, 20, 10, 30),
        at(QUICKAIR_ADDRESS[0], 1, 20, 60),
        at(QUICKAIR_ADDRESS[1], 2, 20, 88),
        at('sales@example-quickair.in, service@example-quickair.in', 3, 20, 116),
        at(QUICKAIR_ADDRESS[2], 4, 20, 144),
        at(QUICKAIR_ADDRESS[3], 5, 20, 172),
      ]),
    );
    expect(parsed.address).toEqual(expect.objectContaining(QUICKAIR_EXPECTED));
    expect(parsed.emails.map((e) => e.value)).toEqual(['sales@example-quickair.in', 'service@example-quickair.in']);
  });

  it('keeps more than four lines and a bare locality line', () => {
    const parsed = parseBusinessCard(
      card(
        'Ground Floor and Mezzanine Floor,',
        'Plot No. 85/0, Industrial Suburb,',
        '2nd Stage, Industrial Layout,',
        'Yeshwanthpur,',
        'Bengaluru, Karnataka - 560 022, INDIA.',
      ),
    );
    expect(parsed.address).toEqual(
      expect.objectContaining({
        street: 'Ground Floor and Mezzanine Floor, Plot No. 85/0, Industrial Suburb, 2nd Stage, Industrial Layout, Yeshwanthpur',
        city: 'Bengaluru',
        postalCode: '560022',
      }),
    );
  });
});

describe('address parsing — other Indian card layouts', () => {
  it('building and floor details across lines', () => {
    const parsed = parseBusinessCard(
      card(
        ['Meera Iyer', 24],
        'Director',
        '|',
        '3rd Floor, Lakeview Towers,',
        'No. 99, Residency Road,',
        'Bengaluru - 560025',
        '|',
        'meera@example-lakeview.in',
      ),
    );
    expect(parsed.address).toEqual(
      expect.objectContaining({
        street: '3rd Floor, Lakeview Towers, No. 99, Residency Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560025',
        country: 'India',
      }),
    );
  });

  it('plot number in an industrial area, state after the PIN', () => {
    const parsed = parseBusinessCard(
      card('Plot No. B-12, MIDC Industrial Area,', 'Chakan, Pune 410501, Maharashtra', '|', 'www.example-forge.co.in'),
    );
    expect(parsed.address).toEqual(
      expect.objectContaining({
        street: 'Plot No. B-12, MIDC Industrial Area, Chakan',
        city: 'Pune',
        state: 'Maharashtra',
        postalCode: '410501',
      }),
    );
  });

  it('ignores websites and several e-mails printed between address lines', () => {
    const parsed = parseBusinessCard(
      doc([
        at('Northwind Traders', 0, 20, 10, 30),
        at('Unit 7, Sunrise Industrial Estate,', 1, 20, 60),
        at('info@example-northwind.in | sales@example-northwind.in', 2, 20, 88),
        at('www.example-northwind.in', 3, 20, 116),
        at('Off Mysore Road, Bengaluru 560 039', 4, 20, 144),
      ]),
    );
    expect(parsed.address).toEqual(
      expect.objectContaining({
        street: 'Unit 7, Sunrise Industrial Estate, Off Mysore Road',
        city: 'Bengaluru',
        postalCode: '560039',
      }),
    );
    expectCleanStreet(parsed.address?.street);
    expect(parsed.emails).toHaveLength(2);
    expect(parsed.websites).toHaveLength(1);
  });

  it('ignores several phone numbers in and around the address', () => {
    const parsed = parseBusinessCard(
      card(
        'No. 14, 2nd Main Road,',
        'Ph: +91 80 4123 4567',
        'Jayanagar 4th Block,',
        'Bengaluru 560011. Mob: +91 98450 12345',
        'Fax: +91 80 4123 4568',
      ),
    );
    expect(parsed.address).toEqual(
      expect.objectContaining({ street: 'No. 14, 2nd Main Road, Jayanagar 4th Block', city: 'Bengaluru', postalCode: '560011' }),
    );
    expectCleanStreet(parsed.address?.street);
    expect(parsed.phones.length).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ['400 053', '400053'],
    ['400053', '400053'],
    ['400-053', '400053'],
    ['400 - 053', '400053'],
  ])('reads the PIN written as "%s"', (written, pin) => {
    const parsed = parseBusinessCard(card('201, Link Plaza, New Link Road,', `Andheri West, Mumbai ${written}`));
    expect(parsed.address).toEqual(
      expect.objectContaining({ street: '201, Link Plaza, New Link Road, Andheri West', city: 'Mumbai', postalCode: pin }),
    );
  });

  it('city and PIN printed before the street', () => {
    const parsed = parseBusinessCard(card(['Kavya Nair', 24], '|', 'Chennai 600 017', 'No. 14, Usman Road, T. Nagar'));
    expect(parsed.address).toEqual(
      expect.objectContaining({
        street: 'No. 14, Usman Road, T. Nagar',
        city: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600017',
        country: 'India',
      }),
    );
  });

  it('city, state, PIN and country each on their own line', () => {
    const parsed = parseBusinessCard(
      card('No. 5, 2nd Cross, Indiranagar', 'Bengaluru', 'Karnataka', 'PIN: 560 038', 'India'),
    );
    expect(parsed.address).toEqual(
      expect.objectContaining({
        street: 'No. 5, 2nd Cross, Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        country: 'India',
      }),
    );
  });

  it('incomplete address without a PIN keeps the street and city', () => {
    const parsed = parseBusinessCard(card(['Anil Verma', 24], '|', 'Unit 4, Sunrise Complex,', 'MI Road, Jaipur'));
    expect(parsed.address).toEqual(expect.objectContaining({ street: 'Unit 4, Sunrise Complex, MI Road', city: 'Jaipur' }));
  });

  it('does not merge two separate addresses (office and works) into one', () => {
    const parsed = parseBusinessCard(
      card('Regd. Office: 12, MG Road, Bengaluru 560001', 'Works: Plot 7, KIADB Industrial Area, Hosur 635126'),
    );
    expect(parsed.address?.lines).toHaveLength(1);
  });

  it('a fragment too weak to call an address is kept for the reviewer, not dropped', () => {
    const parsed = parseBusinessCard(card(['Anil Verma', 24], 'Sales Executive', '|', 'Peenya Industrial Area'));
    const kept = [parsed.address?.street, ...parsed.unassigned.map((u) => u.text)].join(' | ');
    expect(kept).toContain('Peenya Industrial Area');
    expect(parsed.rawText).toContain('Peenya Industrial Area');
  });
});
