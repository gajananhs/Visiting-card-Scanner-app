import { useMemo } from 'react';
import { Platform } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { contactsRepo } from '@/db';
import { findDuplicates, type DuplicateMatch } from '@/features/duplicates';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import type { Contact, ContactDraft } from '@/types/models';

import { draftFromContact, normalizeDraft } from './draft';
import { validateDraft, type ContactDraftErrors } from './validation';

/** Live contact by id (null once deleted / not found, undefined while loading). */
export function useContact(id: string | undefined) {
  return useLiveQuery<Contact | null>(
    () => (id ? contactsRepo.getContact(id) : Promise.resolve(null)),
    [id],
    ['contacts'],
  );
}

/** Other contacts that look like the same person. */
export function useDuplicatesOf(contact: Contact | null | undefined): DuplicateMatch[] {
  const { data: all } = useLiveQuery(() => contactsRepo.allContacts(), [], ['contacts']);
  return useMemo(() => {
    if (!contact || !all) return [];
    return findDuplicates(draftFromContact(contact), all, contact.id);
  }, [contact, all]);
}

/** Normalises and validates a draft before saving. */
export function prepareDraft(draft: ContactDraft): { draft: ContactDraft; ok: boolean; errors: ContactDraftErrors } {
  const normalized = normalizeDraft(draft);
  const { ok } = validateDraft(normalized);
  // Report errors against the un-normalised draft so row indexes match what is on screen
  // (normalising drops blank rows).
  return { draft: normalized, ok, errors: ok ? {} : validateDraft(draft).errors };
}

/** JSON.stringify comparison is fine here: drafts are small, plain objects. */
export function isDirty(a: ContactDraft, b: ContactDraft): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

/**
 * Safe-area edges for screens presented as modals: iOS sheets sit below the
 * status bar already, Android modals are full screen.
 */
export const MODAL_EDGES: Edge[] = Platform.OS === 'ios' ? [] : ['top'];
