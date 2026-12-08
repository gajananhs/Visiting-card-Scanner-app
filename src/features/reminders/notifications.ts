import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * Local notifications for follow-up reminders. Everything is scheduled on the
 * device (no push server), so reminders work offline and without an account.
 */

export const REMINDER_CHANNEL = 'follow-ups';
export const REMINDER_CATEGORY = 'follow-up';
export const ACTION_DONE = 'done';
export const ACTION_SNOOZE = 'snooze-1h';

let configured = false;

/** Call once at startup: foreground behaviour, Android channel, action buttons. */
export async function configureNotifications(): Promise<void> {
  if (configured || Platform.OS === 'web') return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
        name: 'Follow-up reminders',
        description: 'Reminders to follow up with contacts you met',
        importance: AndroidImportance.HIGH,
        lightColor: '#0D8A72',
      });
    }
    await Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY, [
      { identifier: ACTION_DONE, buttonTitle: 'Mark done', options: { opensAppToForeground: false } },
      { identifier: ACTION_SNOOZE, buttonTitle: 'Snooze 1 hour', options: { opensAppToForeground: false } },
    ]);
  } catch {
    // Categories / channels are best effort; plain notifications still work.
  }
}

export type PermissionState = 'granted' | 'denied' | 'undetermined';

export async function getNotificationPermission(): Promise<PermissionState> {
  if (Platform.OS === 'web') return 'denied';
  const res = await Notifications.getPermissionsAsync();
  if (res.granted) return 'granted';
  return res.canAskAgain ? 'undetermined' : 'denied';
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const req = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return req.granted;
}

export interface ReminderNotificationInput {
  reminderId: string;
  contactId: string | null;
  title: string;
  body: string;
  date: Date;
}

export async function scheduleReminderNotification(input: ReminderNotificationInput): Promise<string | null> {
  if (Platform.OS === 'web' || input.date.getTime() <= Date.now()) return null;
  return Notifications.scheduleNotificationAsync({
    content: {
      title: input.title,
      body: input.body,
      sound: 'default',
      categoryIdentifier: REMINDER_CATEGORY,
      data: { kind: 'reminder', reminderId: input.reminderId, contactId: input.contactId },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: input.date,
      channelId: Platform.OS === 'android' ? REMINDER_CHANNEL : undefined,
    },
  });
}

export async function cancelReminderNotification(notificationId: string | null | undefined): Promise<void> {
  if (!notificationId || Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Already fired or removed.
  }
}

export async function scheduledReminderIds(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (Platform.OS === 'web') return out;
  const all = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of all) {
    const data = n.content.data as { kind?: string; reminderId?: string } | undefined;
    if (data?.kind === 'reminder' && data.reminderId) out.set(data.reminderId, n.identifier);
  }
  return out;
}
