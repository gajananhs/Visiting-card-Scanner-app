import { supabase } from '@/services/supabase/client';
import { useAuthStore } from '@/stores/authStore';

/**
 * Card view analytics. Views are recorded server-side by `get_public_card`
 * (one per visitor, card and UTC day; no visitor data is stored) and read back
 * only by the card owner through `card_view_stats`.
 */

export interface ViewStatRow {
  cardId: string;
  /** UTC day, YYYY-MM-DD. */
  day: string;
  views: number;
}

export const VIEW_RANGES = [
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
] as const;

export type ViewRangeDays = (typeof VIEW_RANGES)[number]['days'];

export type ViewStatsResult =
  | { status: 'ok'; rows: ViewStatRow[] }
  | { status: 'signed-out' }
  | { status: 'error'; message: string };

export async function fetchViewStats(days: number): Promise<ViewStatsResult> {
  if (!supabase || useAuthStore.getState().status !== 'signedIn') return { status: 'signed-out' };
  const { data, error } = await supabase.rpc('card_view_stats', { p_days: days });
  if (error) {
    const m = error.message.toLowerCase();
    return {
      status: 'error',
      message: m.includes('fetch') || m.includes('network') ? 'No connection. Recent views appear when you are back online.' : 'Could not load recent views.',
    };
  }
  const rows = ((data ?? []) as { card_id: string; day: string; views: number }[]).map((r) => ({
    cardId: r.card_id,
    day: String(r.day).slice(0, 10),
    views: Number(r.views) || 0,
  }));
  return { status: 'ok', rows };
}

/** YYYY-MM-DD for a UTC day offset from `today`. */
export function utcDay(today: Date, offsetDays = 0): string {
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offsetDays));
  return d.toISOString().slice(0, 10);
}

export interface ViewSummary {
  /** Views per day, oldest first, zero-filled for every day in the range. */
  daily: { day: string; views: number }[];
  /** Views in the range, all cards (or the selected card). */
  inRange: number;
  /** Views in the range per card id. */
  perCard: Record<string, number>;
  /** Busiest day in the range, if any views. */
  peak: { day: string; views: number } | null;
}

/**
 * Builds the series shown in the analytics screen. `cardId` limits it to one card.
 * Rows outside the range are ignored, so a stale cache can never inflate totals.
 */
export function summarizeViews(rows: ViewStatRow[], days: number, today: Date, cardId?: string | null): ViewSummary {
  const span = Math.max(1, Math.min(366, Math.floor(days)));
  const first = utcDay(today, -(span - 1));
  const last = utcDay(today, 0);
  const byDay = new Map<string, number>();
  const perCard: Record<string, number> = {};
  let inRange = 0;
  for (const r of rows) {
    if (r.day < first || r.day > last || r.views <= 0) continue;
    perCard[r.cardId] = (perCard[r.cardId] ?? 0) + r.views;
    if (cardId && r.cardId !== cardId) continue;
    byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.views);
    inRange += r.views;
  }
  const daily = Array.from({ length: span }, (_, i) => {
    const day = utcDay(today, i - (span - 1));
    return { day, views: byDay.get(day) ?? 0 };
  });
  const peak = daily.reduce<{ day: string; views: number } | null>((best, d) => (d.views > 0 && (!best || d.views > best.views) ? d : best), null);
  return { daily, inRange, perCard, peak };
}

/** Total of the all-time counters kept on each card. */
export function totalViews(cards: { viewCount: number }[]): number {
  return cards.reduce((n, c) => n + Math.max(0, c.viewCount || 0), 0);
}

/** "12 Dec" style label for a YYYY-MM-DD day. */
export function shortDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return day;
  return `${d} ${months[m - 1]}`;
}
