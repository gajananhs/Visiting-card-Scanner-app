import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { getDatabase } from '@/db/client';
import { emitChange } from '@/db/events';
import { SYNCED_TABLES } from '@/db/types';
import { wipeAllFiles } from '@/services/files';
import { supabase } from '@/services/supabase/client';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';

/**
 * Removes everything Tessera stored on this device: database rows, the sync
 * queue, card images, voice notes, exports and scheduled reminders.
 */
export async function wipeLocalData(): Promise<void> {
  const db = getDatabase();
  await db.withTransactionAsync(async () => {
    for (const table of [...SYNCED_TABLES].reverse()) {
      await db.runAsync(`DELETE FROM ${table}`);
    }
    await db.runAsync('DELETE FROM sync_queue');
    await db.runAsync('DELETE FROM app_meta');
  });
  wipeAllFiles();
  if (Platform.OS !== 'web') await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  emitChange(...SYNCED_TABLES, 'sync_queue');
}

/**
 * Permanently deletes the signed-in account. The `delete-account` Edge
 * Function removes the user's rows, storage objects and auth user with the
 * service role (which never ships in the app), then local data is wiped.
 */
export async function deleteAccount(): Promise<void> {
  if (!supabase) throw new Error('Cloud sync is not configured for this build.');
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) throw new Error("Your account couldn't be deleted right now. Check your connection and try again.");
  await useAuthStore.getState().signOutDeletedAccount();
  await wipeLocalData();
  useSettingsStore.getState().reset();
}
