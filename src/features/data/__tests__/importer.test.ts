import { setDatabaseForTesting } from '@/db/client';
import { createContact, getContact, listContacts, setDealValue, setLeadStatus } from '@/db/repositories/contacts';
import type { Database } from '@/db/types';
import { emptyDraft } from '@/features/contacts/draft';
import { createMigratedTestDatabase } from '@/test-utils/sqlite';

import { guessMapping, rowsToRecords } from '../csv';
import { importRecords } from '../importer';
import { buildXlsx, readXlsx } from '../xlsx';

jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));

let db: Database & { close(): void };
beforeEach(async () => {
  db = await createMigratedTestDatabase();
  setDatabaseForTesting(db);
});
afterEach(() => {
  setDatabaseForTesting(null);
  db.close();
});

const sheet = () =>
  readXlsx(
    buildXlsx([
      {
        name: 'Leads',
        headers: ['Full name', 'Company', 'Mobile', 'Email', 'Tags', 'Priority', 'Lead status', 'Deal value', 'Currency'],
        rows: [
          ['Test Buyer', 'Demo Traders', '+91 90000 00011', 'buyer@example.test', 'Expo, VIP', 'High', 'Proposal sent', '₹1,50,000', ''],
          ['Fresh Lead', 'Other Co', '+91 90000 00012', '', '', '', 'Interested', '', ''],
          ['', '', '', '', '', '', '', '', ''],
        ],
      },
    ]),
  );

describe('spreadsheet import', () => {
  it('maps lead columns and creates contacts with status, deal and tags', async () => {
    const parsed = sheet();
    const mapping = guessMapping(parsed.headers);
    expect(mapping['Lead status']).toBe('leadStatus');
    expect(mapping['Deal value']).toBe('dealValue');
    const records = rowsToRecords(parsed, mapping, 'IN');
    expect(records).toHaveLength(2);

    const result = await importRecords(records, { strategy: 'merge', source: 'import_csv' });
    expect(result).toEqual({ created: 2, merged: 0, skipped: 0 });
    const all = await listContacts({ sort: 'name' }, db);
    const buyer = all.find((c) => c.fullName === 'Test Buyer')!;
    expect(buyer.leadStatus).toBe('proposal_sent');
    expect(buyer.leadRating).toBe('hot');
    expect(buyer.dealValue).toBe(150000);
    expect(buyer.dealCurrency).toBe('INR');
    expect(buyer.tags.map((t) => t.name).sort()).toEqual(['Expo', 'VIP']);
    expect(all.find((c) => c.fullName === 'Fresh Lead')!.leadStatus).toBe('interested');
  });

  it('never moves a merged lead backwards or overwrites its deal value', async () => {
    const existing = await createContact(
      emptyDraft({ fullName: 'Test Buyer', company: 'Demo Traders', phones: [{ kind: 'mobile', value: '+91 90000 00011', e164: '+919000000011' }] }),
      {},
      db,
    );
    await setLeadStatus(existing.id, 'converted', db);
    await setDealValue(existing.id, 99, 'USD', db);

    const parsed = sheet();
    const result = await importRecords(rowsToRecords(parsed, guessMapping(parsed.headers), 'IN'), {
      strategy: 'merge',
      source: 'import_csv',
    });
    expect(result.merged).toBe(1);
    const after = (await getContact(existing.id, db))!;
    expect(after.leadStatus).toBe('converted');
    expect(after.dealValue).toBe(99);
    expect(after.dealCurrency).toBe('USD');
    expect(after.emails.map((e) => e.value)).toContain('buyer@example.test');
  });
});
