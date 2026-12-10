import { EMPTY_LEAD_FILTERS, activeFilterCount, leadFiltersToQuery } from '../filters';

const now = new Date('2026-12-10T10:00:00.000Z');

describe('lead filters', () => {
  it('maps nothing when empty', () => {
    expect(leadFiltersToQuery(EMPTY_LEAD_FILTERS, now)).toEqual({});
    expect(activeFilterCount(EMPTY_LEAD_FILTERS)).toBe(0);
  });

  it('combines status, priority, company and follow-up', () => {
    const f = {
      statuses: ['qualified' as const, 'proposal_sent' as const],
      priority: 'hot' as const,
      company: 'Fake Co',
      followUp: 'week' as const,
      captured: '30d' as const,
    };
    expect(activeFilterCount(f)).toBe(5);
    expect(leadFiltersToQuery(f, now)).toEqual({
      statuses: ['qualified', 'proposal_sent'],
      priority: 'hot',
      company: 'Fake Co',
      followUp: 'due',
      followUpBefore: '2026-12-17T10:00:00.000Z',
      createdAfter: '2026-11-10T10:00:00.000Z',
    });
  });

  it('maps overdue, none and today', () => {
    expect(leadFiltersToQuery({ ...EMPTY_LEAD_FILTERS, followUp: 'overdue' }, now)).toEqual({ followUp: 'overdue' });
    expect(leadFiltersToQuery({ ...EMPTY_LEAD_FILTERS, followUp: 'none' }, now)).toEqual({ followUp: 'none' });
    const today = leadFiltersToQuery({ ...EMPTY_LEAD_FILTERS, captured: 'today' }, now).createdAfter!;
    const d = new Date(today);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getTime()).toBeLessThanOrEqual(now.getTime());
  });
});
