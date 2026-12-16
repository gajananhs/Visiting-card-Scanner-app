import { format } from 'date-fns';

import type { EventOverview } from './types';

export type EventPhase = 'live' | 'upcoming' | 'ended' | 'undated';

const day = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null);

/** Where an event stands today (local date): running, still to come, or over. */
export function eventPhase(startsOn: string | null, endsOn: string | null, today: Date = new Date()): EventPhase {
  const start = day(startsOn);
  const end = day(endsOn) ?? start;
  if (!start && !end) return 'undated';
  const t = format(today, 'yyyy-MM-dd');
  if (start && t < start) return 'upcoming';
  if (end && t > end) return 'ended';
  return 'live';
}

export const PHASE_LABEL: Record<EventPhase, string> = {
  live: 'Live',
  upcoming: 'Upcoming',
  ended: 'Ended',
  undated: 'Active',
};

const DAY = 24 * 60 * 60 * 1000;

/**
 * The few events worth showing on the home screen: running ones first, then
 * those with the most recent activity. Events that ended more than a month
 * ago and have been quiet for two weeks are left to the Events tab.
 */
export function homeEvents(list: EventOverview[], today: Date = new Date(), limit = 3): EventOverview[] {
  const now = today.getTime();
  const last = (e: EventOverview) => Date.parse(e.lastActivity?.createdAt ?? e.joinedAt ?? '') || 0;
  const rank: Record<EventPhase, number> = { live: 0, upcoming: 1, undated: 1, ended: 2 };
  return list
    .filter((e) => {
      if (eventPhase(e.startsOn, e.endsOn, today) !== 'ended') return true;
      const end = Date.parse(`${day(e.endsOn) ?? day(e.startsOn)}T23:59:59`);
      return now - end < 30 * DAY || now - last(e) < 14 * DAY;
    })
    .sort(
      (a, b) =>
        rank[eventPhase(a.startsOn, a.endsOn, today)] - rank[eventPhase(b.startsOn, b.endsOn, today)] || last(b) - last(a),
    )
    .slice(0, limit);
}
