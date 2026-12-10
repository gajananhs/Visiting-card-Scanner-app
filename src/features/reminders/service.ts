import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { contactsRepo, notesRepo, remindersRepo } from '@/db';
import { displayName } from '@/lib/strings';
import { getSettings } from '@/stores/settingsStore';
import type { Recurrence } from '@/types/models';

import {
  ACTION_DONE,
  ACTION_SNOOZE,
  cancelReminderNotification,
  ensureNotificationPermission,
  scheduleReminderNotification,
  scheduledReminderIds,
} from './notifications';

/**
 * Reminder use-cases: every change to a reminder goes through here so the
 * database row and the device notification never drift apart.
 */

async function notificationBody(contactId: string | null, notes: string): Promise<string> {
  if (notes.trim()) return notes.trim();
  if (!contactId) return 'Tap to open your follow-ups.';
  const c = await contactsRepo.getContact(contactId);
  if (!c) return 'Tap to open your follow-ups.';
  const who = displayName(c);
  return c.company ? `${who} · ${c.company}` : who;
}

async function schedule(id: string): Promise<void> {
  const r = await remindersRepo.getReminder(id);
  if (!r) return;
  await cancelReminderNotification(r.notificationId);
  if (r.status !== 'pending' || !getSettings().remindersEnabled) {
    if (r.notificationId) await remindersRepo.setReminderNotificationId(id, null);
    return;
  }
  const notificationId = await scheduleReminderNotification({
    reminderId: r.id,
    contactId: r.contactId,
    title: r.title,
    body: await notificationBody(r.contactId, r.notes),
    date: new Date(r.dueAt),
  }).catch(() => null);
  await remindersRepo.setReminderNotificationId(id, notificationId);
}

export async function createFollowUp(input: {
  contactId: string | null;
  title: string;
  notes?: string;
  dueAt: Date;
  recurrence?: Recurrence;
}): Promise<{ id: string; notified: boolean }> {
  const id = await remindersRepo.createReminder({
    contactId: input.contactId,
    title: input.title,
    notes: input.notes,
    dueAt: input.dueAt.toISOString(),
    recurrence: input.recurrence,
  });
  const allowed = getSettings().remindersEnabled ? await ensureNotificationPermission() : false;
  if (allowed) await schedule(id);
  return { id, notified: allowed };
}

export async function editFollowUp(
  id: string,
  patch: { title?: string; notes?: string; dueAt?: Date; recurrence?: Recurrence },
) {
  await remindersRepo.updateReminder(id, {
    title: patch.title,
    notes: patch.notes,
    dueAt: patch.dueAt?.toISOString(),
    recurrence: patch.recurrence,
  });
  await schedule(id);
}

/**
 * Marks a follow-up done. A recurring one gets its next occurrence created and
 * scheduled; the id of that successor (or null) is returned.
 */
export async function completeFollowUp(id: string): Promise<string | null> {
  const nextId = await remindersRepo.completeReminder(id);
  await schedule(id);
  if (nextId) await schedule(nextId);
  const r = await remindersRepo.getReminder(id);
  if (r?.contactId) {
    await notesRepo.logInteraction(r.contactId, 'reminder_done', `Follow-up done: ${r.title}`).catch(() => {});
  }
  return nextId;
}

export async function reopenFollowUp(id: string) {
  await remindersRepo.reopenReminder(id);
  await schedule(id);
}

export async function snoozeFollowUp(id: string, minutes: number) {
  const base = Math.max(Date.now(), new Date((await remindersRepo.getReminder(id))?.dueAt ?? Date.now()).getTime());
  const next = new Date(Math.max(Date.now(), base) + minutes * 60_000);
  await remindersRepo.updateReminder(id, { dueAt: next.toISOString(), status: 'pending', completedAt: null });
  await schedule(id);
}

/** Moves a reminder to an absolute time (e.g. "tomorrow morning") and re-arms its notification. */
export async function snoozeFollowUpUntil(id: string, until: Date) {
  await remindersRepo.updateReminder(id, { dueAt: until.toISOString(), status: 'pending', completedAt: null });
  await schedule(id);
}

export async function removeFollowUp(id: string) {
  const r = await remindersRepo.getReminder(id);
  await cancelReminderNotification(r?.notificationId);
  await remindersRepo.deleteReminder(id);
}

/**
 * Makes scheduled notifications match the database: schedules reminders that
 * arrived through sync or were restored, cancels stale ones. Cheap enough to
 * run at startup and after each sync pull.
 */
export async function reconcileReminderNotifications(): Promise<void> {
  if (Platform.OS === 'web') return;
  const perm = await Notifications.getPermissionsAsync();
  const scheduled = await scheduledReminderIds();
  const pending = getSettings().remindersEnabled && perm.granted ? await remindersRepo.pendingFutureReminders() : [];
  const wanted = new Set(pending.map((r) => r.id));
  for (const [reminderId, notificationId] of scheduled) {
    if (!wanted.has(reminderId)) await cancelReminderNotification(notificationId);
  }
  for (const r of pending) {
    if (!scheduled.has(r.id)) await schedule(r.id);
  }
}

/** Handles taps and action buttons on reminder notifications. */
export function listenForReminderResponses(): () => void {
  if (Platform.OS === 'web') return () => {};
  const handle = async (response: Notifications.NotificationResponse) => {
    const data = response.notification.request.content.data as {
      kind?: string;
      reminderId?: string;
      contactId?: string | null;
    };
    if (data?.kind !== 'reminder' || !data.reminderId) return;
    if (response.actionIdentifier === ACTION_DONE) {
      await completeFollowUp(data.reminderId);
    } else if (response.actionIdentifier === ACTION_SNOOZE) {
      await snoozeFollowUp(data.reminderId, 60);
    } else if (data.contactId) {
      router.push({ pathname: '/contact/[id]', params: { id: data.contactId } });
    } else {
      router.push('/reminders');
    }
    await Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => {});
  };
  const sub = Notifications.addNotificationResponseReceivedListener((r) => void handle(r));
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    Notifications.clearLastNotificationResponse();
    void handle(last);
  }
  return () => sub.remove();
}
