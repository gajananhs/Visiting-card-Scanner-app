import { displayName } from '@/lib/strings';
import type { Contact, ContactInteraction, ContactNote, Tag } from '@/types/models';

import type { AiContactContext } from './types';

const MAX_NOTES = 10;
const MAX_INTERACTIONS = 15;
const MAX_NOTE_CHARS = 1200;

/**
 * Builds the minimal context sent to the assistant for one contact.
 * Phone numbers, emails, addresses and card images are deliberately left out:
 * none of the tasks need them.
 */
export function buildContactContext(
  contact: Contact,
  extras: { notes?: ContactNote[]; interactions?: ContactInteraction[]; tags?: Tag[] } = {},
): AiContactContext {
  const notes = [
    contact.notes,
    ...(extras.notes ?? []).map((n) => n.transcript || n.body),
  ]
    .map((n) => n?.trim() ?? '')
    .filter(Boolean)
    .slice(0, MAX_NOTES)
    .map((n) => (n.length > MAX_NOTE_CHARS ? `${n.slice(0, MAX_NOTE_CHARS)}…` : n));
  return {
    name: displayName(contact),
    jobTitle: contact.jobTitle,
    company: contact.company,
    metAt: contact.metAt,
    metOn: contact.metOn,
    tags: (extras.tags ?? []).map((t) => t.name),
    notes,
    interactions: (extras.interactions ?? []).slice(0, MAX_INTERACTIONS).map((i) => ({
      type: i.type,
      summary: i.summary,
      occurredAt: i.occurredAt,
    })),
  };
}
