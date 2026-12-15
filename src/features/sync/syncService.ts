import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';

import { getDatabase } from '@/db/client';
import { subscribeToChanges } from '@/db/events';
import { contactToRow, getContact } from '@/db/repositories/contacts';
import { getMeta, setMeta } from '@/db/repositories/meta';
import { hasForeignData, removeForeignData } from '@/features/account/ownership';
import { draftFromContact } from '@/features/contacts/draft';
import { deleteFileQuietly } from '@/services/files';
import { getCurrentUserId, useAuthStore } from '@/stores/authStore';
import { confirm } from '@/stores/dialogStore';
import { getSettings } from '@/stores/settingsStore';
import { useSyncStore } from '@/stores/syncStore';
import { supabase } from '@/services/supabase/client';
import { toast } from '@/stores/toastStore';

import { SyncEngine, pendingCount } from './engine';
import { createSupabaseFiles, createSupabaseRemote } from './supabaseRemote';

const LOCAL_WRITE_DEBOUNCE = 4_000;
const PERIODIC_INTERVAL = 5 * 60_000;

let running: Promise<void> | null = null;
let rerunRequested = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let intervalTimer: ReturnType<typeof setInterval> | null = null;
const cleanups: (() => void)[] = [];

async function refreshPending() {
  try {
    useSyncStore.getState().patch({ pending: await pendingCount(getDatabase()) });
  } catch {
    // database not ready yet
  }
}

let remindersChanged = false;

/** Rebuilds device-only derived columns after remote rows land. */
async function onRowsApplied(table: string, ids: string[]) {
  if (table === 'follow_up_reminders' && ids.length) remindersChanged = true;
  if (table !== 'contacts') return;
  const db = getDatabase();
  for (const id of ids) {
    const c = await getContact(id, db);
    if (!c) continue;
    const row = contactToRow(draftFromContact(c));
    await db.runAsync('UPDATE contacts SET search_text = ? WHERE id = ?', [row.search_text, id]);
  }
}

let ownershipCheck: Promise<boolean> | null = null;

/**
 * Never mixes accounts: if this phone still holds data from an account that
 * signed out, the new account must remove it before anything syncs. Otherwise
 * the old rows would be shown to, and uploaded into, the new account.
 */
function ensureDeviceOwnership(userId: string): Promise<boolean> {
  ownershipCheck ??= (async () => {
    if (!(await hasForeignData(userId))) return true;
    const remove = await confirm({
      title: 'Data from another account',
      message:
        'This phone still has contacts and cards from an account that signed out here. They are backed up in that account, except changes that had not synced yet. Remove them from this phone to continue with your account?',
      confirmLabel: 'Remove and continue',
      cancelLabel: 'Sign out',
      destructive: true,
    });
    if (!remove) {
      await useAuthStore
        .getState()
        .signOut()
        .catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Couldn't sign out."));
      return false;
    }
    const files = await removeForeignData(userId);
    files.forEach((uri) => deleteFileQuietly(uri));
    const { reconcileReminderNotifications } = await import('@/features/reminders/service');
    await reconcileReminderNotifications().catch(() => {});
    return true;
  })().finally(() => {
    ownershipCheck = null;
  });
  return ownershipCheck;
}

async function runOnce(): Promise<void> {
  const store = useSyncStore.getState();
  const userId = getCurrentUserId();
  if (!supabase || !userId) {
    store.patch({ state: 'disabled' });
    return;
  }
  if (!(await ensureDeviceOwnership(userId))) {
    store.patch({ state: 'disabled' });
    return;
  }
  if (!store.online) {
    store.patch({ state: 'offline' });
    return;
  }
  store.patch({ state: 'syncing', lastError: null });
  try {
    const engine = new SyncEngine({
      db: getDatabase(),
      remote: createSupabaseRemote(supabase),
      files: createSupabaseFiles(supabase),
      userId,
      onRowsApplied,
    });
    remindersChanged = false;
    const report = await engine.run();
    if (remindersChanged) {
      // Reminders created or completed on another device: schedule / cancel local notifications.
      const { reconcileReminderNotifications } = await import('@/features/reminders/service');
      await reconcileReminderNotifications().catch(() => {});
    }
    const at = new Date().toISOString();
    await setMeta('last_synced_at', at);
    store.patch({
      state: report.failed > 0 ? 'error' : 'idle',
      lastSyncedAt: at,
      lastConflicts: report.conflicts,
      lastError: report.failed > 0 ? `${report.failed} change(s) will be retried automatically.` : null,
    });
  } catch (e) {
    store.patch({ state: 'error', lastError: e instanceof Error ? e.message : String(e) });
  } finally {
    await refreshPending();
  }
}

/** Runs a sync now, or schedules exactly one follow-up run if one is in progress. */
export function requestSync(): Promise<void> {
  if (running) {
    rerunRequested = true;
    return running;
  }
  running = (async () => {
    do {
      rerunRequested = false;
      await runOnce();
    } while (rerunRequested);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Wires sync triggers: connectivity, foregrounding, local writes and a periodic timer. */
export function startSyncService(): () => void {
  stopSyncService();
  void getMeta('last_synced_at').then((v) => useSyncStore.getState().patch({ lastSyncedAt: v }));
  void refreshPending();

  cleanups.push(
    NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      const wasOnline = useSyncStore.getState().online;
      useSyncStore.getState().patch({ online });
      if (online && !wasOnline && getSettings().autoSync) void requestSync();
      if (!online && useSyncStore.getState().state !== 'disabled') useSyncStore.getState().patch({ state: 'offline' });
    }),
  );

  const appSub = AppState.addEventListener('change', (s) => {
    if (s === 'active' && getSettings().autoSync) void requestSync();
  });
  cleanups.push(() => appSub.remove());

  cleanups.push(
    subscribeToChanges((tables) => {
      if (!tables.has('sync_queue')) return;
      void refreshPending();
      if (!getSettings().autoSync) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => void requestSync(), LOCAL_WRITE_DEBOUNCE);
    }),
  );

  cleanups.push(
    useAuthStore.subscribe((s, prev) => {
      if (s.user?.id && s.user.id !== prev.user?.id) void requestSync();
      if (!s.user) useSyncStore.getState().patch({ state: 'disabled' });
    }),
  );

  intervalTimer = setInterval(() => {
    if (getSettings().autoSync) void requestSync();
  }, PERIODIC_INTERVAL);

  if (getSettings().autoSync) void requestSync();
  return stopSyncService;
}

export function stopSyncService() {
  while (cleanups.length) cleanups.pop()?.();
  if (debounceTimer) clearTimeout(debounceTimer);
  if (intervalTimer) clearInterval(intervalTimer);
  debounceTimer = null;
  intervalTimer = null;
}
