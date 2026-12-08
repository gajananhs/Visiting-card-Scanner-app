import { addDays, startOfDay } from 'date-fns';

import { daysFromNowAt } from '@/lib/dates';

export type DueGroup = 'overdue' | 'today' | 'tomorrow' | 'upcoming';

export const DUE_GROUP_TITLES: Record<DueGroup, string> = {
  overdue: 'Overdue',
  today: 'Today',
  tomorrow: 'Tomorrow',
  upcoming: 'Upcoming',
};

export function dueGroupOf(dueAt: string, now = new Date()): DueGroup {
  const due = new Date(dueAt).getTime();
  if (due < now.getTime()) return 'overdue';
  const tomorrow = addDays(startOfDay(now), 1).getTime();
  if (due < tomorrow) return 'today';
  if (due < addDays(startOfDay(now), 2).getTime()) return 'tomorrow';
  return 'upcoming';
}

/** Groups pending reminders (already sorted by due date) into Overdue / Today / Tomorrow / Upcoming. */
export function groupByDue<T extends { dueAt: string }>(items: T[], now = new Date()): { group: DueGroup; items: T[] }[] {
  const order: DueGroup[] = ['overdue', 'today', 'tomorrow', 'upcoming'];
  const buckets = new Map<DueGroup, T[]>();
  for (const item of items) {
    const g = dueGroupOf(item.dueAt, now);
    const list = buckets.get(g) ?? [];
    list.push(item);
    buckets.set(g, list);
  }
  return order.filter((g) => buckets.has(g)).map((group) => ({ group, items: buckets.get(group)! }));
}

export interface QuickDue {
  key: string;
  label: string;
  date: Date;
}

/** Quick due-date presets for the reminder editor. */
export function quickDueOptions(reminderHour: number, now = new Date()): QuickDue[] {
  const evening = new Date(now);
  evening.setHours(18, 0, 0, 0);
  const options: QuickDue[] = [];
  // "Later today" only makes sense before ~5 pm.
  if (evening.getTime() - now.getTime() > 60 * 60_000) options.push({ key: 'today', label: 'This evening', date: evening });
  else {
    const inTwoHours = new Date(now.getTime() + 2 * 60 * 60_000);
    inTwoHours.setMinutes(0, 0, 0);
    options.push({ key: 'later', label: 'In 2 hours', date: inTwoHours });
  }
  options.push({ key: 'tomorrow', label: 'Tomorrow', date: daysFromNowAt(1, reminderHour, now) });
  options.push({ key: '3days', label: 'In 3 days', date: daysFromNowAt(3, reminderHour, now) });
  options.push({ key: 'week', label: 'Next week', date: daysFromNowAt(7, reminderHour, now) });
  return options;
}

/** Snooze presets used by the reminders list and notification actions. */
export function snoozeTargets(reminderHour: number, now = new Date()) {
  return {
    hour: new Date(now.getTime() + 60 * 60_000),
    tomorrow: daysFromNowAt(1, reminderHour, now),
    nextWeek: daysFromNowAt(7, reminderHour, now),
  };
}
