import {
  addDays,
  differenceInCalendarDays,
  format,
  formatDistanceToNowStrict,
  isThisYear,
  isToday,
  isTomorrow,
  isYesterday,
  parseISO,
  setHours,
  setMinutes,
  startOfDay,
} from 'date-fns';

export const nowIso = (): string => new Date().toISOString();

export function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = typeof value === 'string' ? parseISO(value) : value;
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Today", "Yesterday", "12 Mar" or "12 Mar 2024". */
export function formatDay(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return '';
  if (isToday(d)) return 'Today';
  if (isYesterday(d)) return 'Yesterday';
  if (isTomorrow(d)) return 'Tomorrow';
  return format(d, isThisYear(d) ? 'd MMM' : 'd MMM yyyy');
}

export function formatDateTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return '';
  return `${formatDay(d)}, ${format(d, 'h:mm a')}`;
}

export function formatTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  return d ? format(d, 'h:mm a') : '';
}

export function relativeTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return '';
  const diff = Math.abs(Date.now() - d.getTime());
  if (diff < 45_000) return 'just now';
  return `${formatDistanceToNowStrict(d)} ${d.getTime() > Date.now() ? 'from now' : 'ago'}`;
}

/** Due-date label for reminders: "Overdue · 2d", "Today 4:00 PM", "Tomorrow", "In 5 days". */
export function dueLabel(value: string | Date | null | undefined, now = new Date()): { label: string; overdue: boolean } {
  const d = toDate(value);
  if (!d) return { label: '', overdue: false };
  const days = differenceInCalendarDays(d, now);
  if (d.getTime() < now.getTime()) {
    const late = Math.max(0, -days);
    return { label: late === 0 ? `Overdue · ${format(d, 'h:mm a')}` : `Overdue · ${late}d`, overdue: true };
  }
  if (days === 0) return { label: `Today · ${format(d, 'h:mm a')}`, overdue: false };
  if (days === 1) return { label: `Tomorrow · ${format(d, 'h:mm a')}`, overdue: false };
  if (days < 7) return { label: `${format(d, 'EEEE')} · ${format(d, 'h:mm a')}`, overdue: false };
  return { label: format(d, 'd MMM, h:mm a'), overdue: false };
}

/** A date `days` from today at `hour`:00 local time. */
export function daysFromNowAt(days: number, hour: number, now = new Date()): Date {
  return setMinutes(setHours(addDays(startOfDay(now), days), hour), 0);
}

export function greetingFor(date = new Date()): string {
  const h = date.getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
