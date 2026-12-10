import { emptyDraft } from '@/features/contacts/draft';
import { DEFAULT_LEAD_FIELDS, type Contact } from '@/types/models';

import { exportContactsCsv, guessMapping, parseCsv, rowsToRecords, safeCell } from '../csv';

const contact = (over: Partial<Contact>): Contact => ({
  ...DEFAULT_LEAD_FIELDS,
  ...emptyDraft(),
  id: 'c1',
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
  deletedAt: null,
  ...over,
});

describe('safeCell (formula injection)', () => {
  it('prefixes cells that would be evaluated as formulas', () => {
    expect(safeCell('=HYPERLINK("http://evil","x")')).toBe(`'=HYPERLINK("http://evil","x")`);
    expect(safeCell('@SUM(A1)')).toBe(`'@SUM(A1)`);
    expect(safeCell('-2+3+cmd|calc')).toBe(`'-2+3+cmd|calc`);
    expect(safeCell('+cmd|calc')).toBe(`'+cmd|calc`);
  });
  it('leaves phone numbers and normal text untouched', () => {
    expect(safeCell('+91 98765 43210')).toBe('+91 98765 43210');
    expect(safeCell('(080) 4123-4567')).toBe('(080) 4123-4567');
    expect(safeCell('Priya Sharma')).toBe('Priya Sharma');
  });
});

describe('exportContactsCsv', () => {
  it('writes a BOM, the header row and quoted values', () => {
    const csv = exportContactsCsv([
      contact({
        fullName: 'Priya Sharma',
        firstName: 'Priya',
        lastName: 'Sharma',
        company: 'Acme, Inc.',
        phones: [
          { kind: 'work', value: '080 4123 4567' },
          { kind: 'mobile', value: '+91 98765 43210' },
        ],
        emails: [{ kind: 'work', value: 'priya@acme.in' }],
        notes: 'Line one\nLine "two"',
        leadRating: 'hot',
      }),
    ]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const parsed = parseCsv(csv);
    expect(parsed.headers[0]).toBe('Full name');
    const row = parsed.rows[0];
    const col = (name: string) => row[parsed.headers.indexOf(name)];
    expect(col('Company')).toBe('Acme, Inc.');
    expect(col('Mobile')).toBe('+91 98765 43210'); // mobile sorted first
    expect(col('Phone 2')).toBe('080 4123 4567');
    expect(col('Notes')).toBe('Line one\nLine "two"');
    expect(col('Priority')).toBe('High');
    expect(col('Lead status')).toBe('New');
    expect(col('Created')).toBe('2026-03-01');
  });

  it('includes lead, follow-up, event and meeting-note columns', () => {
    const csv = exportContactsCsv(
      [
        {
          ...contact({ fullName: 'Lead Person', leadRating: 'warm' }),
          leadStatus: 'proposal_sent',
          dealValue: 150000,
          dealCurrency: 'INR',
          nextFollowUpAt: '2026-12-20T09:00:00',
        },
      ],
      new Map(),
      new Map([['c1', { events: ['Expo A', 'Expo B'], meetingNotes: ['2026-12-01: Wants a demo'] }]]),
    );
    const parsed = parseCsv(csv);
    const col = (name: string) => parsed.rows[0][parsed.headers.indexOf(name)];
    expect(col('Priority')).toBe('Medium');
    expect(col('Lead status')).toBe('Proposal sent');
    expect(col('Deal value')).toBe('150000');
    expect(col('Currency')).toBe('INR');
    expect(col('Next follow-up')).toBe('2026-12-20');
    expect(col('Events')).toBe('Expo A, Expo B');
    expect(col('Meeting notes')).toBe('2026-12-01: Wants a demo');
  });

  it('re-imports its own priority column', () => {
    const m = guessMapping(['Full name', 'Priority', 'Lead status']);
    expect(m['Priority']).toBe('leadRating');
    expect(m['Lead status']).not.toBe('leadRating');
  });

  it('neutralises formulas in exported cells', () => {
    const csv = exportContactsCsv([contact({ fullName: '=1+1', company: 'Ok' })]);
    expect(parseCsv(csv).rows[0][0]).toBe(`'=1+1`);
  });
});

describe('guessMapping', () => {
  it('maps a Google Contacts export', () => {
    const m = guessMapping([
      'First Name',
      'Middle Name',
      'Last Name',
      'Organization Name',
      'Organization Title',
      'E-mail 1 - Label',
      'E-mail 1 - Value',
      'Phone 1 - Label',
      'Phone 1 - Value',
      'Labels',
    ]);
    expect(m['First Name']).toBe('firstName');
    expect(m['Organization Name']).toBe('company');
    expect(m['Organization Title']).toBe('jobTitle');
    expect(m['E-mail 1 - Value']).toBe('email.other');
    expect(m['Phone 1 - Value']).toBe('phone.other');
    expect(m['Phone 1 - Label']).toBeNull();
    expect(m.Labels).toBe('tags');
  });

  it('treats Outlook "Title" as a prefix when "Job Title" exists', () => {
    const m = guessMapping(['Title', 'First Name', 'Last Name', 'Job Title', 'Company', 'Mobile Phone', 'Business Phone', 'E-mail Address', 'Business Postal Code']);
    expect(m.Title).toBe('prefix');
    expect(m['Job Title']).toBe('jobTitle');
    expect(m['Mobile Phone']).toBe('phone.mobile');
    expect(m['Business Phone']).toBe('phone.work');
    expect(m['E-mail Address']).toBe('email.other');
    expect(m['Business Postal Code']).toBe('postalCode');
  });

  it('maps a LinkedIn connections export', () => {
    const m = guessMapping(['First Name', 'Last Name', 'URL', 'Email Address', 'Company', 'Position', 'Connected On']);
    expect(m.URL).toBe('linkedin');
    expect(m.Position).toBe('jobTitle');
    expect(m['Connected On']).toBeNull();
  });

  it('maps Indian card-scanner style headers', () => {
    const m = guessMapping(['Name', 'Designation', 'Company Name', 'Mobile No', 'Pincode', 'City', 'State']);
    expect(m).toMatchObject({
      Name: 'fullName',
      Designation: 'jobTitle',
      'Company Name': 'company',
      'Mobile No': 'phone.mobile',
      Pincode: 'postalCode',
    });
  });
});

describe('rowsToRecords', () => {
  it('normalises Indian numbers to E.164 and reads paired labels', () => {
    const csv = [
      'First Name,Last Name,Organization Name,Phone 1 - Label,Phone 1 - Value,E-mail 1 - Value,Labels',
      'Rahul,Verma,Infosys,Mobile,098450 12345 ::: 080-2852 0261,rahul@infosys.com,Clients ::: * myContacts',
    ].join('\n');
    const parsed = parseCsv(csv);
    const [rec] = rowsToRecords(parsed, guessMapping(parsed.headers), 'IN');
    expect(rec.draft.fullName).toBe('Rahul Verma');
    expect(rec.draft.company).toBe('Infosys');
    expect(rec.draft.phones).toEqual([
      { kind: 'mobile', value: '098450 12345', e164: '+919845012345' },
      { kind: 'mobile', value: '080-2852 0261', e164: '+918028520261' },
    ]);
    expect(rec.draft.emails[0].value).toBe('rahul@infosys.com');
    expect(rec.tags).toEqual(['Clients']);
    expect(rec.draft.source).toBe('import_csv');
  });

  it('round-trips our own export', () => {
    const csv = exportContactsCsv([
      contact({
        fullName: 'Anjali Rao',
        firstName: 'Anjali',
        lastName: 'Rao',
        company: 'Apollo',
        phones: [{ kind: 'mobile', value: '+91 90000 11111' }],
        address: { street: '12 MG Road', city: 'Pune', state: 'Maharashtra', postalCode: '411001', country: 'India' },
        metAt: 'TiE Summit',
        leadRating: 'warm',
      }),
    ]);
    const parsed = parseCsv(csv);
    const [rec] = rowsToRecords(parsed, guessMapping(parsed.headers), 'IN');
    expect(rec.draft).toMatchObject({
      fullName: 'Anjali Rao',
      company: 'Apollo',
      metAt: 'TiE Summit',
      leadRating: 'warm',
      address: { street: '12 MG Road', city: 'Pune', state: 'Maharashtra', postalCode: '411001', country: 'India' },
    });
    expect(rec.draft.phones[0].e164).toBe('+919000011111');
  });

  it('skips rows without any usable data', () => {
    const parsed = parseCsv('Name,Phone\n,\nAsha,');
    expect(rowsToRecords(parsed, guessMapping(parsed.headers), 'IN')).toHaveLength(1);
  });
});
