import { NO_FOLLOW_UP, type CurrentFollowUp, type FollowUpRecord } from './types';

const t = (iso: string | null | undefined) => {
  const v = iso ? Date.parse(iso) : Number.NaN;
  return Number.isFinite(v) ? v : 0;
};

/**
 * Newest first, by when the follow-up happened. Records with the same time
 * are ordered by when the server stored them; one still waiting to upload
 * counts as the newest of those.
 */
export function compareRecords(a: FollowUpRecord, b: FollowUpRecord): number {
  return (
    t(b.followedUpAt) - t(a.followedUpAt) ||
    (b.recordedAt ? t(b.recordedAt) : Number.MAX_SAFE_INTEGER) - (a.recordedAt ? t(a.recordedAt) : Number.MAX_SAFE_INTEGER) ||
    t(b.createdAt) - t(a.createdAt) ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  );
}

export function sortRecords(records: FollowUpRecord[]): FollowUpRecord[] {
  return [...records].sort(compareRecords);
}

/** Current status: the latest record, or pending when there is none. */
export function currentFrom(records: FollowUpRecord[]): CurrentFollowUp {
  if (!records.length) return NO_FOLLOW_UP;
  const latest = sortRecords(records)[0];
  return {
    status: latest.status,
    lastFollowUpAt: latest.followedUpAt,
    nextFollowUpAt: latest.nextFollowUpAt,
    lastActorName: latest.actorName,
    records: records.length,
  };
}

/** The status in force just before `at` (what a new record dated `at` changes from). */
export function statusBefore(records: FollowUpRecord[], at: string): string {
  const when = t(at);
  const earlier = sortRecords(records).find((r) => t(r.followedUpAt) <= when);
  return earlier?.status ?? 'pending';
}

/**
 * Server records plus this phone's records that are not uploaded yet, each
 * listed once (a record is the same everywhere once uploaded).
 */
export function mergeRecords(server: FollowUpRecord[], local: FollowUpRecord[], pendingIds: Set<string>): FollowUpRecord[] {
  const byId = new Map(server.map((r) => [r.id, r]));
  for (const r of local) {
    if (!byId.has(r.id)) byId.set(r.id, { ...r, pending: pendingIds.has(r.id) || !r.recordedAt });
  }
  return sortRecords([...byId.values()]);
}
