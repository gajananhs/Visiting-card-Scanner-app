import { parseBusinessCard } from '../index';
import { fieldConfidences, toDraft } from '../toDraft';
import { card } from '../__fixtures__/card';

describe('parseBusinessCard — Indian corporate card', () => {
  const parsed = parseBusinessCard(
    card(
      ['ACME TECHNOLOGIES PVT. LTD.', 28],
      '|',
      ['Rajesh Kumar', 26],
      ['Senior Manager - Sales', 18],
      '|',
      'M: +91 98450 12345 | O: 080-2345 6789',
      'rajesh.kumar@acmetech.in',
      'www.acmetech.in',
      '|',
      'No. 42, 3rd Floor, Brigade Road,',
      'Bengaluru - 560 001, Karnataka',
      'GSTIN: 29ABCDE1234F1Z5',
    ),
  );

  it('finds the person, title, department and company', () => {
    expect(parsed.fullName?.value).toBe('Rajesh Kumar');
    expect(parsed.firstName).toBe('Rajesh');
    expect(parsed.lastName).toBe('Kumar');
    expect(parsed.jobTitle?.value).toBe('Senior Manager');
    expect(parsed.department?.value).toBe('Sales');
    expect(parsed.company?.value).toBe('ACME TECHNOLOGIES PVT. LTD.');
  });

  it('classifies mobile and landline numbers in E.164', () => {
    expect(parsed.phones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'mobile', e164: '+919845012345' }),
        expect.objectContaining({ kind: 'office', e164: '+918023456789' }),
      ]),
    );
    expect(parsed.phones).toHaveLength(2);
  });

  it('extracts e-mail, website and GSTIN', () => {
    expect(parsed.emails.map((e) => e.value)).toEqual(['rajesh.kumar@acmetech.in']);
    expect(parsed.emails[0].kind).toBe('work');
    expect(parsed.websites.map((w) => w.value)).toEqual(['www.acmetech.in']);
    expect(parsed.customFields).toEqual([expect.objectContaining({ label: 'GSTIN', value: '29ABCDE1234F1Z5' })]);
  });

  it('splits the Indian address into components', () => {
    expect(parsed.address).toEqual(
      expect.objectContaining({
        street: 'No. 42, 3rd Floor, Brigade Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'India',
      }),
    );
    expect(parsed.address!.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('reports high confidence where the evidence is strong', () => {
    const levels = fieldConfidences(parsed);
    expect(levels.fullName).toBe('high');
    expect(levels.phones).toBe('high');
    expect(levels.emails).toBe('high');
  });

  it('produces an editable draft marked as a scan', () => {
    const draft = toDraft(parsed);
    expect(draft.source).toBe('scan');
    expect(draft.fullName).toBe('Rajesh Kumar');
    expect(draft.address.city).toBe('Bengaluru');
    expect(draft.rawOcrText).toContain('Brigade Road');
  });
});

describe('parseBusinessCard — doctor with honorific and degrees', () => {
  const parsed = parseBusinessCard(
    card(
      ['Dr. Priya Sharma', 28],
      'MBBS, MD (Paediatrics)',
      'Consultant Paediatrician',
      '|',
      ['Sunrise Hospital', 22],
      'Plot 12, Sector 18, Noida, Uttar Pradesh 201301',
      'Mob. 9810012345',
      'priya@sunrisehospital.com',
    ),
  );

  it('keeps the prefix separate from the name', () => {
    expect(parsed.prefix).toBe('Dr.');
    expect(parsed.fullName?.value).toBe('Priya Sharma');
  });

  it('does not mistake degrees for the designation', () => {
    expect(parsed.jobTitle?.value).toBe('Consultant Paediatrician');
    expect(parsed.customFields).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: 'Qualifications', value: 'MBBS, MD (Paediatrics)' })]),
    );
  });

  it('finds company, phone and address', () => {
    expect(parsed.company?.value).toBe('Sunrise Hospital');
    expect(parsed.phones[0]).toEqual(expect.objectContaining({ kind: 'mobile', e164: '+919810012345' }));
    expect(parsed.address).toEqual(
      expect.objectContaining({ city: 'Noida', state: 'Uttar Pradesh', postalCode: '201301', country: 'India' }),
    );
    expect(parsed.address?.street).toBe('Plot 12, Sector 18');
  });
});

describe('parseBusinessCard — all-caps SME card with two mobiles', () => {
  const parsed = parseBusinessCard(
    card(
      ['SHREE GANESH ENTERPRISES', 30],
      'Manufacturers of Industrial Valves',
      '|',
      ['SURESH PATEL', 22],
      'Proprietor',
      'Cell: 98250 11111 / 98250 22222',
      '|',
      'Shop No. 5, GIDC Estate, Vatva,',
      'Ahmedabad - 382445 (Gujarat)',
      'Email: sureshpatel@gmail.com',
    ),
  );

  it('title-cases an all-caps name but keeps the company as printed', () => {
    expect(parsed.fullName?.value).toBe('Suresh Patel');
    expect(parsed.company?.value).toBe('SHREE GANESH ENTERPRISES');
    expect(parsed.jobTitle?.value).toBe('Proprietor');
  });

  it('extracts both mobile numbers', () => {
    expect(parsed.phones.map((p) => p.e164).sort()).toEqual(['+919825011111', '+919825022222']);
    expect(parsed.phones.every((p) => p.kind === 'mobile')).toBe(true);
  });

  it('marks free-mail addresses as personal', () => {
    expect(parsed.emails[0]).toEqual(expect.objectContaining({ value: 'sureshpatel@gmail.com', kind: 'personal' }));
  });

  it('parses the address with state in brackets', () => {
    expect(parsed.address).toEqual(
      expect.objectContaining({ city: 'Ahmedabad', state: 'Gujarat', postalCode: '382445', country: 'India' }),
    );
    expect(parsed.address?.street).toBe('Shop No. 5, GIDC Estate, Vatva');
  });

  it('leaves the tagline for the user to assign', () => {
    expect(parsed.unassigned.map((u) => u.text)).toContain('Manufacturers of Industrial Valves');
  });
});

describe('parseBusinessCard — US card', () => {
  const parsed = parseBusinessCard(
    card(
      ['Emily Chen', 26],
      'Product Designer',
      ['Northwind Labs', 20],
      'emily@northwindlabs.io',
      '+1 (415) 555-0132',
      '548 Market St, Suite 300',
      'San Francisco, CA 94104',
      'linkedin.com/in/emilychen',
    ),
  );

  it('handles international numbers, addresses and social links', () => {
    expect(parsed.fullName?.value).toBe('Emily Chen');
    expect(parsed.jobTitle?.value).toBe('Product Designer');
    expect(parsed.company?.value).toBe('Northwind Labs');
    expect(parsed.phones[0].e164).toBe('+14155550132');
    expect(parsed.socials).toEqual([expect.objectContaining({ kind: 'linkedin' })]);
    expect(parsed.address).toEqual(
      expect.objectContaining({
        street: '548 Market St, Suite 300',
        city: 'San Francisco',
        state: 'CA',
        postalCode: '94104',
        country: 'United States',
      }),
    );
  });
});

describe('parseBusinessCard — initials, landline and fax', () => {
  const parsed = parseBusinessCard(
    card(
      ['Larsen Infra Solutions LLP', 26],
      ['K. Srinivasa Rao', 22],
      'General Manager (Projects)',
      'Tel: +91 40 2345 6789   Fax: +91 40 2345 6790',
      'srinivas.rao@larseninfra.co.in',
      'Plot No. 7, HITEC City, Madhapur, Hyderabad, Telangana 500081',
    ),
  );

  it('recognises South-Indian style names with initials', () => {
    expect(parsed.fullName?.value).toBe('K. Srinivasa Rao');
    expect(parsed.lastName).toBe('Rao');
  });

  it('splits the department out of the designation', () => {
    expect(parsed.jobTitle?.value).toBe('General Manager');
    expect(parsed.department?.value).toBe('Projects');
  });

  it('labels office and fax numbers', () => {
    expect(parsed.phones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'office', e164: '+914023456789' }),
        expect.objectContaining({ kind: 'fax', e164: '+914023456790' }),
      ]),
    );
  });

  it('parses a single-line address', () => {
    expect(parsed.address).toEqual(
      expect.objectContaining({ city: 'Hyderabad', state: 'Telangana', postalCode: '500081' }),
    );
    expect(parsed.company?.value).toBe('Larsen Infra Solutions LLP');
  });
});

describe('parseBusinessCard — OCR damage', () => {
  const parsed = parseBusinessCard(
    card(
      ['Anita Desai', 24],
      'Marketing Head',
      'BlueOrbit Media',
      'anita.desai @ blueorbit.in',
      '+91 99OO1 23456',
      'Andheri West, Mumbai 400 053',
    ),
  );

  it('repairs spaced e-mail addresses and letter/digit confusions', () => {
    expect(parsed.emails.map((e) => e.value)).toEqual(['anita.desai@blueorbit.in']);
    expect(parsed.phones[0].e164).toBe('+919900123456');
  });

  it('still finds the rest of the card', () => {
    expect(parsed.fullName?.value).toBe('Anita Desai');
    expect(parsed.jobTitle?.value).toBe('Marketing Head');
    expect(parsed.company?.value).toBe('BlueOrbit Media');
    expect(parsed.address).toEqual(expect.objectContaining({ city: 'Mumbai', postalCode: '400053' }));
  });
});

describe('parseBusinessCard — bilingual card', () => {
  const parsed = parseBusinessCard(
    card(
      ['राजेश वर्मा', 24],
      ['Rajesh Verma', 24],
      'Branch Manager',
      'State Bank of India',
      'MG Road Branch, Pune 411001',
      '+91 20 2612 3456',
    ),
  );

  it('prefers the Latin-script name and keeps the Devanagari line for the user', () => {
    expect(parsed.fullName?.value).toBe('Rajesh Verma');
    expect(parsed.unassigned.map((u) => u.text)).toContain('राजेश वर्मा');
    expect(parsed.company?.value).toBe('State Bank of India');
    expect(parsed.jobTitle?.value).toBe('Branch Manager');
  });
});

describe('parseBusinessCard — company from domain, address without PIN', () => {
  const parsed = parseBusinessCard(
    card(['Zenith Exports', 26], ['Vikram Singh', 20], 'Director', 'info@zenithexports.com', '+91-141-2345678', 'Jaipur, Rajasthan'),
  );

  it('matches the company to the e-mail domain', () => {
    expect(parsed.company?.value).toBe('Zenith Exports');
    expect(parsed.fullName?.value).toBe('Vikram Singh');
    expect(parsed.jobTitle?.value).toBe('Director');
    expect(parsed.address).toEqual(expect.objectContaining({ city: 'Jaipur', state: 'Rajasthan', country: 'India' }));
    expect(parsed.phones[0].kind).toBe('office');
  });
});

describe('parseBusinessCard — minimal and edge cases', () => {
  it('handles a name and a bare mobile number', () => {
    const parsed = parseBusinessCard(card(['Arjun Mehta', 24], '98765 43210'));
    expect(parsed.fullName?.value).toBe('Arjun Mehta');
    expect(parsed.phones).toEqual([expect.objectContaining({ kind: 'mobile', e164: '+919876543210' })]);
    expect(parsed.address).toBeNull();
  });

  it('returns an empty result for empty input without throwing', () => {
    const parsed = parseBusinessCard({ text: '', lines: [] });
    expect(parsed.fullName).toBeNull();
    expect(parsed.phones).toEqual([]);
    expect(parsed.unassigned).toEqual([]);
  });

  it('derives a low-confidence name from the e-mail when no name line exists', () => {
    const parsed = parseBusinessCard(card('neha.gupta@brightpath.in', '+91 98111 22334'));
    expect(parsed.fullName).toEqual(expect.objectContaining({ value: 'Neha Gupta' }));
    expect(parsed.fullName!.confidence).toBeLessThan(0.5);
  });

  it('does not treat a tagline as the name when the e-mail points elsewhere', () => {
    const parsed = parseBusinessCard(
      card(['Nova Analytics', 28], 'Turning Data Into Decisions', ['Meera Iyer', 22], 'Data Scientist', 'meera.iyer@novaanalytics.ai'),
    );
    expect(parsed.fullName?.value).toBe('Meera Iyer');
    expect(parsed.company?.value).toBe('Nova Analytics');
  });

  it('reads WhatsApp and toll-free labels', () => {
    const parsed = parseBusinessCard(card(['Kiran Rao', 24], 'WhatsApp: 98450 99887', 'Toll Free: 1800 425 1234'));
    expect(parsed.phones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'whatsapp', e164: '+919845099887' }),
        expect.objectContaining({ kind: 'tollfree' }),
      ]),
    );
  });
});
