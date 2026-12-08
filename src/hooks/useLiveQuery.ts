import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { subscribeToChanges } from '@/db/events';
import type { TableName } from '@/db/types';

export interface LiveQuery<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
}

/**
 * Runs `fetcher` and re-runs it whenever any of `tables` change locally.
 * Keeps the previous data while refetching so lists never flash empty.
 */
export function useLiveQuery<T>(fetcher: () => Promise<T>, deps: unknown[], tables: TableName[]): LiveQuery<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const fetchRef = useRef(fetcher);
  const seq = useRef(0);

  // Show the loading state again when the query inputs change (adjusting state during render).
  const [prevDeps, setPrevDeps] = useState(deps);
  if (!sameDeps(prevDeps, deps)) {
    setPrevDeps(deps);
    setLoading(true);
  }

  // Always call the latest fetcher; runs before the effects below.
  useLayoutEffect(() => {
    fetchRef.current = fetcher;
  });

  const run = useCallback(async () => {
    const id = ++seq.current;
    try {
      const result = await fetchRef.current();
      if (id === seq.current) {
        setData(result);
        setError(null);
      }
    } catch (e) {
      if (id === seq.current) setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const tableKey = tables.join('|');
  useEffect(() => {
    const watched = new Set(tableKey.split('|'));
    return subscribeToChanges((changed) => {
      for (const t of changed) {
        if (watched.has(t)) {
          void run();
          return;
        }
      }
    });
  }, [tableKey, run]);

  return { data, loading, error, refresh: run };
}

function sameDeps(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
}
