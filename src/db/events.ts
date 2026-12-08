import type { TableName } from './types';

type Listener = (tables: ReadonlySet<TableName>) => void;

const listeners = new Set<Listener>();
let pending = new Set<TableName>();
let scheduled = false;

/**
 * Notifies live queries that tables changed. Notifications are coalesced into
 * a single microtask so a multi-table write triggers one refetch.
 */
export function emitChange(...tables: TableName[]) {
  tables.forEach((t) => pending.add(t));
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    const batch = pending;
    pending = new Set();
    scheduled = false;
    listeners.forEach((l) => l(batch));
  });
}

export function subscribeToChanges(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
