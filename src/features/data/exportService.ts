import { contactsRepo, metaRepo } from '@/db';
import type { ContactListItem, Tag } from '@/types/models';

import { exportContactsCsv } from './csv';
import { exportFileName, shareTextExport } from './files';
import { exportContactsVcf } from './vcf';

export const LAST_EXPORT_META = 'last_export';

export interface LastExport {
  kind: 'csv' | 'vcf';
  count: number;
  at: string;
}

export async function getLastExport(): Promise<LastExport | null> {
  const raw = await metaRepo.getMeta(LAST_EXPORT_META);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LastExport;
  } catch {
    return null;
  }
}

/**
 * Exports contacts (all, or one event's) as CSV or VCF and opens the share
 * sheet. Returns the number of contacts exported.
 */
export async function exportContacts(
  kind: 'csv' | 'vcf',
  opts: { eventId?: string; fileBase?: string; contacts?: ContactListItem[] } = {},
): Promise<number> {
  const contacts = opts.contacts ?? (await contactsRepo.listContacts({ eventId: opts.eventId ?? null, sort: 'name' }));
  if (contacts.length === 0) throw new Error('There are no contacts to export.');
  const tags = new Map<string, Tag[]>(contacts.map((c) => [c.id, c.tags]));
  const contents = kind === 'csv' ? exportContactsCsv(contacts, tags) : exportContactsVcf(contacts);
  await shareTextExport(exportFileName(opts.fileBase ?? 'tessera-contacts', kind), contents, kind);
  if (!opts.eventId && !opts.contacts) {
    const record: LastExport = { kind, count: contacts.length, at: new Date().toISOString() };
    await metaRepo.setMeta(LAST_EXPORT_META, JSON.stringify(record));
  }
  return contacts.length;
}
