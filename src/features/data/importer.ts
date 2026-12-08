import { contactsRepo, getDatabase, notesRepo, tagsRepo } from '@/db';
import type { ContactDraft, ContactSource } from '@/types/models';

import type { ImportRecord } from './csv';
import { planImport, type DuplicateStrategy } from './plan';

export * from './plan';

export interface ImportResult {
  created: number;
  merged: number;
  skipped: number;
}

const SOURCE_LABEL: Partial<Record<ContactSource, string>> = {
  import_csv: 'Imported from a CSV file',
  import_device: 'Imported from phone contacts',
};

/** Plans and writes an import. Progress is reported as (done, total). */
export async function importRecords(
  records: ImportRecord[],
  opts: {
    strategy: DuplicateStrategy;
    source: ContactSource;
    /** Interaction-log text, e.g. "Imported from a vCard file". */
    summary?: string;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<ImportResult> {
  const db = getDatabase();
  const existing = await contactsRepo.allContacts();
  const actions = planImport(records, existing, opts.strategy);
  const total = actions.length;
  const result: ImportResult = { created: 0, merged: 0, skipped: 0 };
  const tagCache = new Map<string, string>();
  const summary = opts.summary ?? SOURCE_LABEL[opts.source] ?? 'Imported';

  const tagIds = async (names: string[]): Promise<string[]> => {
    const ids: string[] = [];
    for (const name of names) {
      const key = name.toLowerCase();
      let id = tagCache.get(key);
      if (!id) {
        id = (await tagsRepo.ensureTag(name)).id;
        tagCache.set(key, id);
      }
      ids.push(id);
    }
    return ids;
  };

  const CHUNK = 25;
  for (let start = 0; start < total; start += CHUNK) {
    const chunk = actions.slice(start, start + CHUNK);
    await db.withTransactionAsync(async () => {
      for (const action of chunk) {
        if (action.type === 'skip') {
          result.skipped++;
          continue;
        }
        if (action.type === 'create') {
          const created = await contactsRepo.createContact({ ...action.record.draft, source: opts.source });
          if (action.record.tags.length) await tagsRepo.setContactTags(created.id, await tagIds(action.record.tags));
          await notesRepo.logInteraction(created.id, 'imported', summary);
          result.created++;
        } else {
          await contactsRepo.updateContact(action.targetId, action.merged);
          if (action.record.tags.length) {
            const current = (await tagsRepo.tagsForContact(action.targetId)).map((t) => t.id);
            const next = await tagIds(action.record.tags);
            await tagsRepo.setContactTags(action.targetId, Array.from(new Set([...current, ...next])));
          }
          await notesRepo.logInteraction(action.targetId, 'imported', `${summary} — details merged`);
          result.merged++;
        }
      }
    });
    opts.onProgress?.(Math.min(start + CHUNK, total), total);
  }
  return result;
}

/** Convenience wrapper for callers that only have drafts. */
export function importDrafts(
  drafts: ContactDraft[],
  opts: { strategy: DuplicateStrategy; source: ContactSource; onProgress?: (done: number, total: number) => void },
): Promise<ImportResult> {
  return importRecords(
    drafts.map((draft) => ({ draft, tags: [] })),
    opts,
  );
}
