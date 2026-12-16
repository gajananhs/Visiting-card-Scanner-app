import { contactsRepo, followUpsRepo } from '@/db';
import { LEAD_STATUS_LABELS } from '@/features/leads/status';
import { createFollowUp } from '@/features/reminders/service';
import { requestSync } from '@/features/sync/syncService';
import type { LeadStatus } from '@/types/models';

import { followUpStatusMeta, type FollowUpStatus } from './status';
import type { FollowUpRecord } from './types';

export interface FollowUpInput {
  status: FollowUpStatus;
  notes: string;
  followedUpAt: Date;
  nextFollowUpAt: Date | null;
  /** Also set a personal reminder (notification) for the next follow-up. */
  remind: boolean;
}

export interface RecordResult {
  id: string;
  previousStatus: string;
  /** A reminder was created and a notification scheduled. */
  reminderId: string | null;
  notified: boolean;
  leadStatusChanged: boolean;
}

const reminderNotes = (input: FollowUpInput) =>
  [`Last follow-up: ${followUpStatusMeta(input.status).label}`, input.notes.trim()].filter(Boolean).join('\n').slice(0, 2000);

/**
 * Records a follow-up on one of the user's own contacts. Optionally moves the
 * lead pipeline forward (only when the user ticked it) and sets a reminder for
 * the next follow-up. Everything is saved locally first and synced later.
 */
export async function recordContactFollowUp(
  contactId: string,
  contactName: string,
  input: FollowUpInput & { updateLeadTo?: LeadStatus | null },
): Promise<RecordResult> {
  const res = await followUpsRepo.recordContactFollowUp(contactId, input);
  let leadStatusChanged = false;
  if (input.updateLeadTo) {
    leadStatusChanged = await contactsRepo.setLeadStatus(
      contactId,
      input.updateLeadTo,
      undefined,
      `Status changed to ${LEAD_STATUS_LABELS[input.updateLeadTo]} after a follow-up (${followUpStatusMeta(input.status).label})`,
    );
  }
  let reminderId: string | null = null;
  let notified = false;
  if (input.remind && input.nextFollowUpAt) {
    const r = await createFollowUp({
      contactId,
      title: `Follow up with ${contactName || 'contact'}`,
      notes: reminderNotes(input),
      dueAt: input.nextFollowUpAt,
    });
    reminderId = r.id;
    notified = r.notified;
  }
  void requestSync().catch(() => undefined);
  return { ...res, reminderId, notified, leadStatusChanged };
}

/**
 * Records a follow-up on a card shared with an event. Any active member may;
 * the server re-checks membership and stamps the author when it uploads (now,
 * or when the phone is back online). The reminder is personal to this user.
 */
export async function recordTeamFollowUp(
  eventId: string,
  sharedContactId: string,
  known: FollowUpRecord[],
  context: { contactName: string; eventName: string },
  input: FollowUpInput,
): Promise<RecordResult> {
  const res = await followUpsRepo.recordSharedFollowUp(eventId, sharedContactId, input, known);
  let reminderId: string | null = null;
  let notified = false;
  if (input.remind && input.nextFollowUpAt) {
    const r = await createFollowUp({
      contactId: null,
      title: `Follow up with ${context.contactName || 'contact'}${context.eventName ? ` (${context.eventName})` : ''}`,
      notes: reminderNotes(input),
      dueAt: input.nextFollowUpAt,
    });
    reminderId = r.id;
    notified = r.notified;
  }
  void requestSync().catch(() => undefined);
  return { ...res, reminderId, notified, leadStatusChanged: false };
}
