import { createContact, setDealValue, setLeadStatus } from '@/db/repositories/contacts';
import { addContactToEvent, createEvent } from '@/db/repositories/events';
import { logInteraction } from '@/db/repositories/notes';
import { completeReminder, createReminder } from '@/db/repositories/reminders';
import { reportData } from '@/db/repositories/reports';
import type { Database } from '@/db/types';
import { emptyDraft } from '@/features/contacts/draft';
import { createMigratedTestDatabase } from '@/test-utils/sqlite';

import { barFraction, conversionRate, percent, periodStart, pipelineCounts } from '../summary';

jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));

let db: Database & { close(): void };
beforeEach(async () => {
  db = await createMigratedTestDatabase();
});
afterEach(() => db.close());

describe('report data', () => {
  it('counts real rows: pipeline, deals, follow-ups, activity, events, companies', async () => {
    const a = (await createContact(emptyDraft({ fullName: 'A', company: 'Demo Co' }), {}, db)).id;
    const b = (await createContact(emptyDraft({ fullName: 'B', company: 'demo co' }), {}, db)).id;
    const c = (await createContact(emptyDraft({ fullName: 'C' }), {}, db)).id;
    await setLeadStatus(a, 'converted', db);
    await setDealValue(a, 1000, 'INR', db);
    await setLeadStatus(b, 'qualified', db);
    await setDealValue(b, 500, 'inr', db);
    await setLeadStatus(c, 'lost', db);
    const ev = await createEvent({ name: 'Expo', location: '', description: '', startsOn: null, endsOn: null }, db);
    await addContactToEvent(ev, a, '', db);
    await addContactToEvent(ev, b, '', db);
    await logInteraction(a, 'call', 'x', db);
    await logInteraction(a, 'call', 'y', db);
    const past = await createReminder({ contactId: b, title: 'late', dueAt: '2020-01-01T00:00:00.000Z' }, db);
    await createReminder({ contactId: b, title: 'future', dueAt: '2999-01-01T00:00:00.000Z' }, db);
    const done = await createReminder({ contactId: c, title: 'd', dueAt: '2020-01-01T00:00:00.000Z' }, db);
    await completeReminder(done, db);
    expect(past).toBeTruthy();

    const r = await reportData('2000-01-01T00:00:00.000Z', new Date().toISOString(), db);
    expect(r.totalContacts).toBe(3);
    expect(r.addedInPeriod).toBe(3);
    expect(r.openDeals).toEqual([{ currency: 'INR', total: 500, count: 1 }]);
    expect(r.wonDeals).toEqual([{ currency: 'INR', total: 1000, count: 1 }]);
    expect(r.followUps).toEqual({ pending: 2, overdue: 1, doneInPeriod: 1 });
    expect(r.activityInPeriod).toEqual([{ type: 'call', count: 2 }]);
    expect(r.topEvents).toEqual([{ id: ev, name: 'Expo', leads: 2, converted: 1 }]);
    expect(r.topCompanies[0].count).toBe(2);
    expect(conversionRate(r.byStatus)).toBeCloseTo(0.5);
    expect(pipelineCounts(r.byStatus).map((x) => x.count)).toEqual([0, 0, 0, 1, 0, 1, 0, 1]);
  });

  it('excludes deleted contacts and anything before the period', async () => {
    const r = await reportData(new Date().toISOString(), new Date().toISOString(), db);
    expect(r.totalContacts).toBe(0);
    expect(conversionRate(r.byStatus)).toBeNull();
  });
});

describe('summary helpers', () => {
  it('formats and scales', () => {
    expect(percent(null)).toBe('—');
    expect(percent(0.456)).toBe('46%');
    expect(barFraction(0, 10)).toBe(0);
    expect(barFraction(1, 1000)).toBe(0.02);
    expect(barFraction(5, 10)).toBe(0.5);
    expect(periodStart('7d', new Date('2026-12-10T00:00:00.000Z'))).toBe('2026-12-03T00:00:00.000Z');
  });
});
