import { countByLead, filterByLead, formatEventDates } from '../format';

const iso = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).toISOString();

describe('formatEventDates', () => {
  it('formats single days and ranges compactly', () => {
    expect(formatEventDates(iso(2026, 3, 12), null)).toBe('12 Mar 2026');
    expect(formatEventDates(iso(2026, 3, 12), iso(2026, 3, 12))).toBe('12 Mar 2026');
    expect(formatEventDates(iso(2026, 3, 12), iso(2026, 3, 14))).toBe('12–14 Mar 2026');
    expect(formatEventDates(iso(2026, 2, 28), iso(2026, 3, 2))).toBe('28 Feb – 2 Mar 2026');
    expect(formatEventDates(iso(2025, 12, 30), iso(2026, 1, 2))).toBe('30 Dec 2025 – 2 Jan 2026');
    expect(formatEventDates(null, null)).toBe('');
  });
});

describe('lead filters', () => {
  const items = [{ leadRating: 'hot' as const }, { leadRating: 'cold' as const }, { leadRating: null }, { leadRating: 'hot' as const }];
  it('counts and filters', () => {
    expect(countByLead(items)).toEqual({ all: 4, hot: 2, warm: 0, cold: 1, unrated: 1 });
    expect(filterByLead(items, 'hot')).toHaveLength(2);
    expect(filterByLead(items, 'unrated')).toHaveLength(1);
    expect(filterByLead(items, 'all')).toHaveLength(4);
  });
});
