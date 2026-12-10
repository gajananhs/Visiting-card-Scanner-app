import type { Recurrence } from '@/types/models';

export const RECURRENCES: readonly Recurrence[] = ['none', 'daily', 'weekly', 'monthly'];

export const RECURRENCE_LABELS: Record<Recurrence, string> = {
  none: 'Does not repeat',
  daily: 'Every day',
  weekly: 'Every week',
  monthly: 'Every month',
};

function step(d: Date, r: Exclude<Recurrence, 'none'>): Date {
  const n = new Date(d);
  if (r === 'daily') n.setDate(n.getDate() + 1);
  else if (r === 'weekly') n.setDate(n.getDate() + 7);
  else {
    // Keep the day of month, clamped to short months: Jan 31 → Feb 28/29.
    const day = d.getDate();
    n.setDate(1);
    n.setMonth(n.getMonth() + 1);
    const last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    n.setDate(Math.min(day, last));
  }
  return n;
}

/**
 * Next due time of a recurring reminder after it is completed: the first
 * occurrence strictly after `now`, keeping the original time of day. Returns
 * null for one-off reminders.
 */
export function nextOccurrence(dueAt: Date, recurrence: Recurrence, now: Date = new Date()): Date | null {
  if (recurrence === 'none' || Number.isNaN(dueAt.getTime())) return null;
  let next = step(dueAt, recurrence);
  // Monthly steps are computed from the original day each time, so a 31st stays a 31st.
  let k = 1;
  while (next.getTime() <= now.getTime() && k < 5000) {
    k += 1;
    next = recurrence === 'monthly' ? addMonthsKeepingDay(dueAt, k) : step(next, recurrence);
  }
  return next;
}

function addMonthsKeepingDay(d: Date, months: number): Date {
  const n = new Date(d);
  const day = d.getDate();
  n.setDate(1);
  n.setMonth(n.getMonth() + months);
  const last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
  n.setDate(Math.min(day, last));
  return n;
}
