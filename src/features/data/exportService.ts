import * as Sharing from 'expo-sharing';

import { contactsRepo, eventsRepo, metaRepo, notesRepo } from '@/db';
import { writeBinaryFile } from '@/services/files';
import type { ContactListItem, NetworkingEvent, Tag } from '@/types/models';

import { exportContactsCsv } from './csv';
import { buildExportSheets, extrasByContact, type ExportData, type ExportFormat } from './exportModel';
import { exportFileName, shareTextExport } from './files';
import { exportContactsVcf } from './vcf';
import { buildXlsx } from './xlsx';

export const LAST_EXPORT_META = 'last_export';

export interface LastExport {
  kind: ExportFormat;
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

async function gather(contacts: ContactListItem[], event: NetworkingEvent | null): Promise<ExportData> {
  const ids = contacts.map((c) => c.id);
  const [{ notes, activity }, eventsByContact, events] = await Promise.all([
    notesRepo.notesAndActivityFor(ids),
    eventsRepo.eventNamesByContact(ids),
    eventsRepo.listEvents(),
  ]);
  return {
    contacts,
    notes,
    activity,
    eventsByContact,
    event,
    eventNames: new Map(events.map((e) => [e.id, e.name])),
  };
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Exports contacts (all, one event's, or a given selection) and opens the
 * share sheet. CSV and Excel include lead status, deal value, next
 * follow-up, events and meeting notes; Excel adds a notes & activity sheet
 * and, for an event, an event summary. Returns the number of contacts.
 */
export async function exportContacts(
  kind: ExportFormat,
  opts: { eventId?: string; fileBase?: string; contacts?: ContactListItem[] } = {},
): Promise<number> {
  const contacts = opts.contacts ?? (await contactsRepo.listContacts({ eventId: opts.eventId ?? null, sort: 'name' }));
  if (contacts.length === 0) throw new Error('There are no contacts to export.');
  const base = opts.fileBase ?? 'tessera-contacts';

  if (kind === 'vcf') {
    await shareTextExport(exportFileName(base, 'vcf'), exportContactsVcf(contacts), 'vcf');
  } else {
    const event = opts.eventId ? await eventsRepo.getEvent(opts.eventId) : null;
    const data = await gather(contacts, event);
    if (kind === 'csv') {
      const tags = new Map<string, Tag[]>(contacts.map((c) => [c.id, c.tags]));
      await shareTextExport(exportFileName(base, 'csv'), exportContactsCsv(contacts, tags, extrasByContact(data)), 'csv');
    } else {
      const uri = writeBinaryFile('exports', exportFileName(base, 'xlsx'), buildXlsx(buildExportSheets(data)));
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
      await Sharing.shareAsync(uri, {
        mimeType: XLSX_MIME,
        UTI: 'org.openxmlformats.spreadsheetml.sheet',
        dialogTitle: 'Export contacts (Excel)',
      });
    }
  }

  if (!opts.eventId && !opts.contacts) {
    const record: LastExport = { kind, count: contacts.length, at: new Date().toISOString() };
    await metaRepo.setMeta(LAST_EXPORT_META, JSON.stringify(record));
  }
  return contacts.length;
}
