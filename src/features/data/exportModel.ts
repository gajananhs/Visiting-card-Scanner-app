import { formatEventDates, formatEventTimes } from '@/features/events/format';
import { LEAD_STATUSES, LEAD_STATUS_LABELS, countByStatus } from '@/features/leads/status';
import type {
  ContactInteraction,
  ContactListItem,
  ContactNote,
  InteractionType,
  NetworkingEvent,
  NoteKind,
} from '@/types/models';

import { EXPORT_COLUMNS, contactToExportCells, localDay, type ExportExtras } from './csv';
import type { XlsxSheet } from './xlsx';

export type ExportFormat = 'csv' | 'xlsx' | 'vcf';

export const EXPORT_FORMAT_LABELS: Record<ExportFormat, string> = {
  csv: 'CSV',
  xlsx: 'Excel (.xlsx)',
  vcf: 'vCard (.vcf)',
};

export const INTERACTION_LABELS: Record<InteractionType, string> = {
  created: 'Added',
  scanned: 'Card scanned',
  imported: 'Imported',
  call: 'Call',
  email: 'Email',
  whatsapp: 'WhatsApp',
  message: 'Message',
  meeting: 'Meeting',
  note: 'Note',
  shared: 'Shared',
  reminder_done: 'Follow-up done',
  event: 'Event',
  merged: 'Merged',
  status_changed: 'Status change',
  updated: 'Updated',
  document: 'Document',
};

const NOTE_LABELS: Record<NoteKind, string> = { text: 'Note', voice: 'Voice note', meeting: 'Meeting note' };

function duration(ms: number | null): string {
  if (!ms) return '';
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** One line per note for the "Meeting notes" column. Voice notes are listed, not transcribed. */
export function formatNoteLine(n: ContactNote): string {
  const day = localDay(n.createdAt);
  if (n.kind === 'voice') return `${day}: Voice note${n.durationMs ? ` (${duration(n.durationMs)})` : ''}${n.body ? ` — ${n.body}` : ''}`;
  return `${day}: ${n.body}`;
}

export interface ExportData {
  contacts: ContactListItem[];
  notes: ContactNote[];
  activity: ContactInteraction[];
  eventsByContact: Map<string, string[]>;
  /** Set when exporting one event's leads. */
  event?: NetworkingEvent | null;
  eventNames?: Map<string, string>;
}

/** Per-contact extras for the main sheet / CSV. */
export function extrasByContact(data: ExportData): Map<string, Omit<ExportExtras, 'tags'>> {
  const notes = new Map<string, string[]>();
  for (const n of data.notes) notes.set(n.contactId, [...(notes.get(n.contactId) ?? []), formatNoteLine(n)]);
  return new Map(
    data.contacts.map((c) => [c.id, { events: data.eventsByContact.get(c.id) ?? [], meetingNotes: notes.get(c.id) ?? [] }]),
  );
}

/** Contacts sheet, notes & activity sheet and, for an event export, a summary sheet. */
export function buildExportSheets(data: ExportData): XlsxSheet[] {
  const extras = extrasByContact(data);
  const byId = new Map(data.contacts.map((c) => [c.id, c]));
  const sheets: XlsxSheet[] = [
    {
      name: data.event ? 'Leads' : 'Contacts',
      headers: [...EXPORT_COLUMNS],
      rows: data.contacts.map((c) => contactToExportCells(c, { tags: c.tags, ...extras.get(c.id) })),
    },
  ];

  const timeline = [
    ...data.notes.map((n) => ({
      contactId: n.contactId,
      at: n.createdAt,
      kind: NOTE_LABELS[n.kind],
      text: n.kind === 'voice' ? [duration(n.durationMs), n.body].filter(Boolean).join(' — ') : n.body,
      event: n.eventId ? (data.eventNames?.get(n.eventId) ?? '') : '',
    })),
    ...data.activity.map((a) => ({
      contactId: a.contactId,
      at: a.occurredAt,
      kind: INTERACTION_LABELS[a.type] ?? a.type,
      text: a.summary,
      event: '',
    })),
  ]
    .filter((t) => byId.has(t.contactId))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

  if (timeline.length) {
    sheets.push({
      name: 'Notes & activity',
      headers: ['Contact', 'Company', 'Date', 'Time', 'Type', 'Details', 'Event'],
      rows: timeline.map((t) => {
        const c = byId.get(t.contactId)!;
        const d = new Date(t.at);
        return [
          c.fullName || [c.firstName, c.lastName].filter(Boolean).join(' ') || c.company,
          c.company,
          localDay(t.at),
          Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
          t.kind,
          t.text,
          t.event,
        ];
      }),
    });
  }

  if (data.event) {
    const e = data.event;
    const counts = countByStatus(data.contacts);
    sheets.push({
      name: 'Event',
      headers: ['Field', 'Value'],
      // Personal event notes stay private and are not exported.
      rows: [
        ['Event', e.name],
        ['Exhibition / conference', e.exhibition],
        ['Category', e.category],
        ['Location', e.location],
        ['Dates', formatEventDates(e.startsOn, e.endsOn)],
        ['Description', e.description],
        // Optional details (e.g. read from the event poster); only rows that have a value.
        ...(
          [
            ['Organizer', e.organizer],
            ['Time', formatEventTimes(e.startTime, e.endTime)],
            ['Address', e.address],
            ['City', e.city],
            ['Registration link', e.registrationUrl],
            ['Website', e.website],
          ] as [string, string][]
        ).filter(([, v]) => Boolean(v)),
        ['Leads in this export', data.contacts.length],
        ...LEAD_STATUSES.map((s) => [LEAD_STATUS_LABELS[s], counts[s]] as [string, number]),
        ['Exported', localDay(new Date().toISOString())],
      ],
    });
  }
  return sheets;
}
