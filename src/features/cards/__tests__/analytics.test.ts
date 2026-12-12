import { fetchViewStats, shortDay, summarizeViews, totalViews, utcDay, type ViewStatRow } from '../analytics';

jest.mock('@/services/supabase/client', () => ({ supabase: null }));
jest.mock('@/stores/authStore', () => ({ useAuthStore: { getState: () => ({ status: 'signedOut' }) } }));


const today = new Date('2026-12-12T10:00:00Z');

const rows: ViewStatRow[] = [
  { cardId: 'a', day: '2026-12-12', views: 3 },
  { cardId: 'b', day: '2026-12-12', views: 1 },
  { cardId: 'a', day: '2026-12-10', views: 2 },
  { cardId: 'a', day: '2026-12-01', views: 5 }, // outside 7 days
  { cardId: 'a', day: '2027-01-01', views: 9 }, // future: ignored
];

describe('card view analytics', () => {
  it('zero-fills every day of the range, oldest first', () => {
    const s = summarizeViews(rows, 7, today);
    expect(s.daily).toHaveLength(7);
    expect(s.daily[0].day).toBe('2026-12-06');
    expect(s.daily[6]).toEqual({ day: '2026-12-12', views: 4 });
    expect(s.daily[4]).toEqual({ day: '2026-12-10', views: 2 });
    expect(s.daily[5]).toEqual({ day: '2026-12-11', views: 0 });
  });

  it('counts only views inside the range', () => {
    expect(summarizeViews(rows, 7, today).inRange).toBe(6);
    expect(summarizeViews(rows, 30, today).inRange).toBe(11);
  });

  it('filters to one card but keeps per-card totals for all', () => {
    const s = summarizeViews(rows, 7, today, 'b');
    expect(s.inRange).toBe(1);
    expect(s.perCard).toEqual({ a: 5, b: 1 });
    expect(s.peak).toEqual({ day: '2026-12-12', views: 1 });
  });

  it('has no peak without views', () => {
    expect(summarizeViews([], 30, today).peak).toBeNull();
  });

  it('sums all-time counters', () => {
    expect(totalViews([{ viewCount: 3 }, { viewCount: 0 }, { viewCount: 12 }])).toBe(15);
  });

  it('reports signed-out without touching the network', async () => {
    await expect(fetchViewStats(7)).resolves.toEqual({ status: 'signed-out' });
  });

  it('formats days', () => {
    expect(utcDay(today, -1)).toBe('2026-12-11');
    expect(shortDay('2026-12-05')).toBe('5 Dec');
  });
});
