import { FOLLOW_UP_STATUSES, followUpStatusMeta, isOverdue } from './status';
import type { CurrentFollowUp } from './types';

export interface FollowUpTotals {
  /** Cards (contacts) counted. */
  cards: number;
  /** Cards with at least one follow-up recorded. */
  followedUp: number;
  /** Cards whose next follow-up date has passed (and which are not closed). */
  overdue: number;
  /** Cards per current status; every known status is present (0 when none). */
  byStatus: Record<string, number>;
}

/** Totals for a set of cards from their current follow-up state. */
export function followUpTotals(current: CurrentFollowUp[], now: number = Date.now()): FollowUpTotals {
  const byStatus: Record<string, number> = Object.fromEntries(FOLLOW_UP_STATUSES.map((s) => [s, 0]));
  let followedUp = 0;
  let overdue = 0;
  for (const c of current) {
    const key = followUpStatusMeta(c.status).key;
    byStatus[key] = (byStatus[key] ?? 0) + 1;
    if (c.records > 0) followedUp += 1;
    if (isOverdue(c, now)) overdue += 1;
  }
  return { cards: current.length, followedUp, overdue, byStatus };
}

/** Share of the whole, rounded, safe for an empty set. */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}
