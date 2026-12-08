import { contactsRepo, eventsRepo, imagesRepo, notesRepo, tagsRepo } from '@/db';
import { normalizeDraft } from '@/features/contacts/draft';
import { createFollowUp } from '@/features/reminders/service';
import { daysFromNowAt } from '@/lib/dates';
import { displayName } from '@/lib/strings';
import { getSettings } from '@/stores/settingsStore';
import type { ContactDraft } from '@/types/models';

import type { ScanPage } from '@/stores/scanStore';

import { persistScanImage } from './imageProcessing';

export interface SaveScanInput {
  draft: ContactDraft;
  pages: ScanPage[];
  tagIds: string[];
  eventId: string | null;
  /** Days until a follow-up reminder, or null for none. */
  followUpInDays: number | null;
  /** When set, the scan updates this existing contact instead of creating one. */
  mergeInto?: { contactId: string; merged: ContactDraft } | null;
}

export interface SaveScanResult {
  contactId: string;
  merged: boolean;
  reminderScheduled: boolean;
}

/**
 * Persists a reviewed scan. Called only after the user confirms the review
 * screen — uncertain OCR output is never written without that step.
 */
export async function saveScan(input: SaveScanInput): Promise<SaveScanResult> {
  const settings = getSettings();
  const draft = normalizeDraft(input.draft);
  let contactId: string;
  let merged = false;

  if (input.mergeInto) {
    contactId = input.mergeInto.contactId;
    merged = true;
    await contactsRepo.updateContact(contactId, normalizeDraft(input.mergeInto.merged));
    await notesRepo.logInteraction(contactId, 'scanned', 'Card scanned again — details updated');
  } else {
    const source = input.pages.length ? 'scan' : draft.source === 'manual' ? 'scan' : draft.source;
    const contact = await contactsRepo.createContact({ ...draft, source });
    contactId = contact.id;
    await notesRepo.logInteraction(
      contactId,
      'scanned',
      source === 'qr' ? 'Added from a QR code' : 'Business card scanned',
    );
  }

  if (settings.saveOriginalImages) {
    for (const page of input.pages) {
      const localUri = await persistScanImage(page.uri);
      await imagesRepo.addCardImage({ contactId, side: page.side, localUri, width: page.width, height: page.height });
    }
  }

  if (input.tagIds.length) {
    const existing = merged ? (await tagsRepo.tagsForContact(contactId)).map((t) => t.id) : [];
    await tagsRepo.setContactTags(contactId, Array.from(new Set([...existing, ...input.tagIds])));
  }

  if (input.eventId) {
    await eventsRepo.addContactToEvent(input.eventId, contactId);
  }

  let reminderScheduled = false;
  if (input.followUpInDays !== null) {
    const who = displayName(input.mergeInto?.merged ?? draft);
    const { notified } = await createFollowUp({
      contactId,
      title: `Follow up with ${who}`,
      dueAt: daysFromNowAt(input.followUpInDays, settings.reminderHour),
    });
    reminderScheduled = notified;
  }

  return { contactId, merged, reminderScheduled };
}
