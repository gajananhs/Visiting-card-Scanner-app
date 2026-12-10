import type { ContactQuery } from '@/db/repositories/contacts';
import type { LeadRating, LeadStatus } from '@/types/models';

export type CapturedRange = 'any' | 'today' | '7d' | '30d' | '90d';
export type FollowUpFilter = 'any' | 'overdue' | 'week' | 'none';

/** Lead filters on the contact list; every field combines with the others (AND). */
export interface LeadFilters {
  statuses: LeadStatus[];
  priority: LeadRating | 'none' | null;
  company: string | null;
  followUp: FollowUpFilter;
  captured: CapturedRange;
}

export const EMPTY_LEAD_FILTERS: LeadFilters = {
  statuses: [],
  priority: null,
  company: null,
  followUp: 'any',
  captured: 'any',
};

export const CAPTURED_LABELS: Record<CapturedRange, string> = {
  any: 'Any time',
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

export const FOLLOW_UP_LABELS: Record<FollowUpFilter, string> = {
  any: 'Any',
  overdue: 'Overdue',
  week: 'Due within 7 days',
  none: 'No follow-up',
};

export function activeFilterCount(f: LeadFilters): number {
  return (
    (f.statuses.length ? 1 : 0) +
    (f.priority ? 1 : 0) +
    (f.company ? 1 : 0) +
    (f.followUp !== 'any' ? 1 : 0) +
    (f.captured !== 'any' ? 1 : 0)
  );
}

/** Turns the filter sheet's state into repository query fields. */
export function leadFiltersToQuery(f: LeadFilters, now: Date = new Date()): Partial<ContactQuery> {
  const q: Partial<ContactQuery> = {};
  if (f.statuses.length) q.statuses = f.statuses;
  if (f.priority) q.priority = f.priority;
  if (f.company) q.company = f.company;
  if (f.followUp === 'overdue') q.followUp = 'overdue';
  if (f.followUp === 'none') q.followUp = 'none';
  if (f.followUp === 'week') {
    q.followUp = 'due';
    q.followUpBefore = new Date(now.getTime() + 7 * 86_400_000).toISOString();
  }
  if (f.captured !== 'any') {
    const start = new Date(now);
    if (f.captured === 'today') start.setHours(0, 0, 0, 0);
    else start.setTime(now.getTime() - { '7d': 7, '30d': 30, '90d': 90 }[f.captured] * 86_400_000);
    q.createdAfter = start.toISOString();
  }
  return q;
}
