import { router } from 'expo-router';

import { haptics } from '@/lib/haptics';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { getSettings } from '@/stores/settingsStore';
import { toast, useToastStore } from '@/stores/toastStore';
import type { FollowUpReminder } from '@/types/models';

import { snoozeTargets } from './grouping';
import { completeFollowUp, removeFollowUp, reopenFollowUp, snoozeFollowUp, snoozeFollowUpUntil } from './service';

/** Completes a follow-up with haptic feedback and an Undo toast. */
export async function completeWithUndo(reminder: Pick<FollowUpReminder, 'id' | 'title'>) {
  haptics.success();
  const nextId = await completeFollowUp(reminder.id);
  useToastStore.getState().show({
    message: nextId ? 'Done · next one scheduled' : 'Follow-up done',
    tone: 'success',
    actionLabel: 'Undo',
    onAction: () => {
      // Undo also removes the next occurrence that completing created.
      void reopenFollowUp(reminder.id).then(() => (nextId ? removeFollowUp(nextId) : undefined));
    },
  });
}

/** Long-press menu for a reminder row (shared by the reminders list and contact profile). */
export async function showReminderActions(reminder: FollowUpReminder) {
  const done = reminder.status === 'done';
  const choice = await actionSheet({
    title: reminder.title,
    options: done
      ? [
          { label: 'Mark as not done', value: 'reopen' },
          { label: 'Edit', value: 'edit' },
          { label: 'Delete', value: 'delete', destructive: true },
        ]
      : [
          { label: 'Snooze 1 hour', value: 'hour' },
          { label: 'Tomorrow morning', value: 'tomorrow' },
          { label: 'Next week', value: 'week' },
          { label: 'Edit', value: 'edit' },
          { label: 'Delete', value: 'delete', destructive: true },
        ],
  });
  if (!choice) return;
  const targets = snoozeTargets(getSettings().reminderHour);
  try {
    switch (choice) {
      case 'hour':
        await snoozeFollowUp(reminder.id, 60);
        toast.info('Snoozed for 1 hour');
        break;
      case 'tomorrow':
        await snoozeFollowUpUntil(reminder.id, targets.tomorrow);
        toast.info('Moved to tomorrow morning');
        break;
      case 'week':
        await snoozeFollowUpUntil(reminder.id, targets.nextWeek);
        toast.info('Moved to next week');
        break;
      case 'reopen':
        await reopenFollowUp(reminder.id);
        break;
      case 'edit':
        router.push({ pathname: '/reminders/edit', params: { id: reminder.id } });
        break;
      case 'delete':
        if (await confirm({ title: 'Delete this follow-up?', message: reminder.title, confirmLabel: 'Delete', destructive: true })) {
          await removeFollowUp(reminder.id);
          toast.show('Follow-up deleted');
        }
        break;
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Something went wrong');
  }
}
