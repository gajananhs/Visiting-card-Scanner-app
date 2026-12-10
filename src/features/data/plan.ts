import { draftFromContact } from '@/features/contacts/draft';
import { findDuplicates, isStrongMatch, mergeDrafts, phoneKey } from '@/features/duplicates';
import { displayName, normalizeForMatch } from '@/lib/strings';
import { DEFAULT_LEAD_FIELDS, type Contact, type ContactDraft } from '@/types/models';

import type { ImportRecord } from './csv';

export type DuplicateStrategy = 'skip' | 'merge' | 'keep-both';

export type PlannedAction =
  | { type: 'create'; record: ImportRecord }
  | { type: 'merge'; record: ImportRecord; targetId: string; targetName: string; merged: ContactDraft }
  | { type: 'skip'; record: ImportRecord; matchName: string; inBatch: boolean };

/**
 * Narrows the duplicate search to contacts sharing a phone, an email or a name
 * token with the draft, so a 2 000-row import against 5 000 contacts stays fast
 * on a phone instead of comparing every pair.
 */
class CandidateIndex {
  private byKey = new Map<string, Set<string>>();
  private contacts = new Map<string, Contact>();

  private keysOf(d: Pick<ContactDraft, 'phones' | 'emails' | 'fullName' | 'firstName' | 'lastName'>): string[] {
    const keys: string[] = [];
    for (const p of d.phones) {
      const digits = phoneKey(p).replace(/\D/g, '');
      if (digits.length >= 7) keys.push(`p:${digits.slice(-10)}`);
    }
    for (const e of d.emails) if (e.value.trim()) keys.push(`e:${e.value.trim().toLowerCase()}`);
    const name = normalizeForMatch(d.fullName || `${d.firstName} ${d.lastName}`);
    for (const token of name.split(' ')) if (token.length >= 2) keys.push(`n:${token}`);
    return keys;
  }

  put(contact: Contact) {
    this.remove(contact.id);
    this.contacts.set(contact.id, contact);
    for (const key of this.keysOf(contact)) {
      let set = this.byKey.get(key);
      if (!set) this.byKey.set(key, (set = new Set()));
      set.add(contact.id);
    }
  }

  remove(id: string) {
    const existing = this.contacts.get(id);
    if (!existing) return;
    for (const key of this.keysOf(existing)) this.byKey.get(key)?.delete(id);
    this.contacts.delete(id);
  }

  candidates(d: ContactDraft): Contact[] {
    const ids = new Set<string>();
    for (const key of this.keysOf(d)) this.byKey.get(key)?.forEach((id) => ids.add(id));
    return [...ids].map((id) => this.contacts.get(id)!).filter(Boolean);
  }
}

const BATCH_PREFIX = 'batch:';

function asContact(id: string, draft: ContactDraft): Contact {
  return { ...DEFAULT_LEAD_FIELDS, ...draft, id, createdAt: '', updatedAt: '', deletedAt: null };
}

/**
 * Pure planning step of an import: decides, for every record, whether to
 * create, merge into an existing contact, or skip — deduplicating both
 * against the address book and within the imported batch itself.
 */
export function planImport(records: ImportRecord[], existing: Contact[], strategy: DuplicateStrategy): PlannedAction[] {
  const index = new CandidateIndex();
  existing.filter((c) => !c.deletedAt).forEach((c) => index.put(c));
  const actions: PlannedAction[] = [];
  /** existing contact id → index of the merge action that targets it */
  const mergeTargets = new Map<string, number>();

  records.forEach((record) => {
    if (strategy === 'keep-both') {
      actions.push({ type: 'create', record });
      return;
    }
    const match = findDuplicates(record.draft, index.candidates(record.draft)).find(isStrongMatch);
    if (!match) {
      const id = `${BATCH_PREFIX}${actions.length}`;
      actions.push({ type: 'create', record });
      index.put(asContact(id, record.draft));
      return;
    }

    const inBatch = match.contact.id.startsWith(BATCH_PREFIX);
    const matchName = displayName(match.contact);
    if (strategy === 'skip') {
      actions.push({ type: 'skip', record, matchName, inBatch });
      return;
    }

    // strategy === 'merge'
    if (inBatch) {
      const target = Number(match.contact.id.slice(BATCH_PREFIX.length));
      const prev = actions[target];
      if (prev?.type === 'create') {
        const merged = mergeDrafts(prev.record.draft, record.draft);
        const tags = Array.from(new Set([...prev.record.tags, ...record.tags]));
        actions[target] = { type: 'create', record: { draft: merged, tags } };
        index.put(asContact(match.contact.id, merged));
      }
      actions.push({ type: 'skip', record, matchName, inBatch: true });
      return;
    }

    const existingIdx = mergeTargets.get(match.contact.id);
    if (existingIdx !== undefined) {
      const prev = actions[existingIdx];
      if (prev.type === 'merge') {
        const merged = mergeDrafts(prev.merged, record.draft);
        const tags = Array.from(new Set([...prev.record.tags, ...record.tags]));
        actions[existingIdx] = { ...prev, merged, record: { draft: prev.record.draft, tags } };
        index.put(asContact(match.contact.id, merged));
      }
      actions.push({ type: 'skip', record, matchName, inBatch: true });
      return;
    }
    const merged = mergeDrafts(draftFromContact(match.contact), record.draft);
    mergeTargets.set(match.contact.id, actions.length);
    actions.push({ type: 'merge', record, targetId: match.contact.id, targetName: matchName, merged });
    index.put(asContact(match.contact.id, merged));
  });

  return actions;
}

export interface PlanSummary {
  create: number;
  merge: number;
  skip: number;
}

export function summarizePlan(actions: PlannedAction[]): PlanSummary {
  return actions.reduce(
    (acc, a) => ({ ...acc, [a.type]: acc[a.type] + 1 }),
    { create: 0, merge: 0, skip: 0 } as PlanSummary,
  );
}
