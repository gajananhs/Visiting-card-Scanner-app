import { useScanStore } from '@/stores/scanStore';
import { getSettings } from '@/stores/settingsStore';

/**
 * Starts a fresh scan session. When event mode is on (Settings → active event),
 * scans are linked to that event and the camera returns after each save.
 */
export function startScanSession(opts: { eventId?: string | null; batch?: boolean } = {}) {
  const activeEventId = opts.eventId !== undefined ? opts.eventId : getSettings().activeEventId;
  useScanStore.getState().start({ eventId: activeEventId, batch: opts.batch ?? Boolean(activeEventId) });
}
