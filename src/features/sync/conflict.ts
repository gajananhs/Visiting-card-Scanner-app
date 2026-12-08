/**
 * Conflict policy: last-write-wins on the client `updated_at` timestamp, with
 * ties going to the server copy (it is the shared source of truth). Soft
 * deletes are ordinary writes, so a later edit can resurrect a row and a later
 * delete wins over an earlier edit.
 */
export type Resolution = 'keepLocal' | 'takeRemote';

export function resolveConflict(localUpdatedAt: string, remoteUpdatedAt: string): Resolution {
  const local = Date.parse(localUpdatedAt);
  const remote = Date.parse(remoteUpdatedAt);
  if (Number.isNaN(local)) return 'takeRemote';
  if (Number.isNaN(remote)) return 'keepLocal';
  return local > remote ? 'keepLocal' : 'takeRemote';
}

/** Exponential backoff for failed uploads: 10s, 20s, 40s … capped at 30 minutes. */
export function backoffMs(attempts: number): number {
  const base = 10_000 * 2 ** Math.max(0, attempts - 1);
  return Math.min(base, 30 * 60_000);
}
