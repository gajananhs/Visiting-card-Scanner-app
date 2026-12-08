import { dueGroupOf, groupByDue, quickDueOptions } from '../grouping';

const now = new Date(2026, 5, 10, 14, 30); // 10 Jun 2026, 2:30 pm local

describe('dueGroupOf', () => {
  it('classifies relative to now', () => {
    expect(dueGroupOf(new Date(2026, 5, 10, 9).toISOString(), now)).toBe('overdue');
    expect(dueGroupOf(new Date(2026, 5, 10, 18).toISOString(), now)).toBe('today');
    expect(dueGroupOf(new Date(2026, 5, 11, 10).toISOString(), now)).toBe('tomorrow');
    expect(dueGroupOf(new Date(2026, 5, 20, 10).toISOString(), now)).toBe('upcoming');
  });
});

describe('groupByDue', () => {
  it('keeps order and drops empty groups', () => {
    const items = [
      { id: '1', dueAt: new Date(2026, 5, 9, 10).toISOString() },
      { id: '2', dueAt: new Date(2026, 5, 15, 10).toISOString() },
      { id: '3', dueAt: new Date(2026, 5, 16, 10).toISOString() },
    ];
    const groups = groupByDue(items, now);
    expect(groups.map((g) => g.group)).toEqual(['overdue', 'upcoming']);
    expect(groups[1].items.map((i) => i.id)).toEqual(['2', '3']);
  });
});

describe('quickDueOptions', () => {
  it('offers this evening in the afternoon and uses the reminder hour', () => {
    const opts = quickDueOptions(10, now);
    expect(opts[0]).toMatchObject({ key: 'today' });
    expect(opts[0].date.getHours()).toBe(18);
    const tomorrow = opts.find((o) => o.key === 'tomorrow')!;
    expect(tomorrow.date.getDate()).toBe(11);
    expect(tomorrow.date.getHours()).toBe(10);
  });

  it('falls back to "in 2 hours" late in the day', () => {
    const late = new Date(2026, 5, 10, 17, 40);
    expect(quickDueOptions(10, late)[0].key).toBe('later');
  });
});
