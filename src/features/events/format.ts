import { format, isSameDay, isSameMonth, isSameYear } from 'date-fns';

import { toDate } from '@/lib/dates';
import type { LeadRating } from '@/types/models';

/** "12 Mar 2026", "12–14 Mar 2026", "28 Feb – 2 Mar 2026". */
export function formatEventDates(startsOn: string | null, endsOn: string | null): string {
  const start = toDate(startsOn);
  const end = toDate(endsOn);
  if (!start && !end) return '';
  if (start && !end) return format(start, 'd MMM yyyy');
  if (!start && end) return `Until ${format(end, 'd MMM yyyy')}`;
  const s = start!;
  const e = end!;
  if (isSameDay(s, e)) return format(s, 'd MMM yyyy');
  if (isSameMonth(s, e)) return `${format(s, 'd')}–${format(e, 'd MMM yyyy')}`;
  if (isSameYear(s, e)) return `${format(s, 'd MMM')} – ${format(e, 'd MMM yyyy')}`;
  return `${format(s, 'd MMM yyyy')} – ${format(e, 'd MMM yyyy')}`;
}

/** Stores a calendar date as local noon so it never shifts a day across time zones. */
export function dateOnlyIso(d: Date | null): string | null {
  if (!d) return null;
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  return x.toISOString();
}

export type LeadFilter = 'all' | LeadRating | 'unrated';

export function countByLead(items: { leadRating: LeadRating | null }[]): Record<LeadFilter, number> {
  const out: Record<LeadFilter, number> = { all: items.length, hot: 0, warm: 0, cold: 0, unrated: 0 };
  for (const i of items) out[i.leadRating ?? 'unrated']++;
  return out;
}

export function filterByLead<T extends { leadRating: LeadRating | null }>(items: T[], filter: LeadFilter): T[] {
  if (filter === 'all') return items;
  if (filter === 'unrated') return items.filter((i) => !i.leadRating);
  return items.filter((i) => i.leadRating === filter);
}

/** `HH:MM` → "10:00 am"; '' stays ''. */
export function formatTime(hhmm: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return '';
  const h = Number(m[1]);
  const suffix = h < 12 ? 'am' : 'pm';
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${suffix}`;
}

/** "10:00 am – 6:00 pm", "From 10:00 am", or ''. */
export function formatEventTimes(start: string, end: string): string {
  const s = formatTime(start);
  const e = formatTime(end);
  if (s && e) return `${s} – ${e}`;
  if (s) return `From ${s}`;
  if (e) return `Until ${e}`;
  return '';
}
