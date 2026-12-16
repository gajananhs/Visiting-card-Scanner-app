import { create } from 'zustand';

import { emptyDraft } from '@/features/contacts/draft';
import type { ConfidenceLevel, OcrDocument, ParsedCard } from '@/features/ocr/parser/types';
import type { ReviewField } from '@/features/ocr/parser/toDraft';
import type { CardSide, ContactDraft } from '@/types/models';

/**
 * In-memory state of the scan currently being captured and reviewed.
 * Nothing here is written to the database until the user confirms the review.
 */

export interface ScanPage {
  id: string;
  side: CardSide;
  /** Cropped / normalised JPEG used for OCR and kept with the contact. */
  uri: string;
  width: number;
  height: number;
  /** Untouched capture. */
  originalUri: string;
}

export type ScanStatus = 'idle' | 'recognizing' | 'ready' | 'error';

interface ScanState {
  pages: ScanPage[];
  status: ScanStatus;
  error: string | null;
  ocr: OcrDocument | null;
  parsed: ParsedCard | null;
  draft: ContactDraft;
  confidences: Partial<Record<ReviewField, ConfidenceLevel>>;
  /** Fields the user has edited or confirmed — no longer shown as uncertain. */
  confirmed: Partial<Record<ReviewField, true>>;
  unassigned: string[];
  /** Networking event the scan belongs to (batch / event mode). */
  eventId: string | null;
  /** True when the camera should go straight back for the next card after saving. */
  batch: boolean;
  /** Collaborative event every saved card is also shared with (its members see it). */
  sharedEvent: { id: string; name: string } | null;
  savedInSession: number;

  start: (opts?: { eventId?: string | null; batch?: boolean; sharedEvent?: { id: string; name: string } | null }) => void;
  setPages: (pages: ScanPage[]) => void;
  addPage: (page: ScanPage) => void;
  replacePage: (id: string, page: Partial<ScanPage>) => void;
  removePage: (id: string) => void;
  setRecognizing: () => void;
  setResult: (r: {
    ocr: OcrDocument;
    parsed: ParsedCard;
    draft: ContactDraft;
    confidences: Partial<Record<ReviewField, ConfidenceLevel>>;
  }) => void;
  setError: (message: string) => void;
  updateDraft: (patch: Partial<ContactDraft>, field?: ReviewField) => void;
  confirm: (field: ReviewField) => void;
  consumeUnassigned: (text: string) => void;
  markSaved: () => void;
  clearCapture: () => void;
}

const fresh = () => ({
  pages: [] as ScanPage[],
  status: 'idle' as ScanStatus,
  error: null,
  ocr: null,
  parsed: null,
  draft: emptyDraft({ source: 'scan' }),
  confidences: {},
  confirmed: {},
  unassigned: [] as string[],
});

export const useScanStore = create<ScanState>()((set) => ({
  ...fresh(),
  eventId: null,
  batch: false,
  sharedEvent: null,
  savedInSession: 0,

  start: (opts = {}) =>
    set({
      ...fresh(),
      eventId: opts.eventId ?? null,
      batch: opts.batch ?? false,
      sharedEvent: opts.sharedEvent ?? null,
      savedInSession: 0,
    }),
  setPages: (pages) => set({ pages }),
  addPage: (page) =>
    set((s) => ({
      pages: [...s.pages.filter((p) => p.side !== page.side), page].sort((a, b) =>
        a.side === b.side ? 0 : a.side === 'front' ? -1 : 1,
      ),
    })),
  replacePage: (id, page) => set((s) => ({ pages: s.pages.map((p) => (p.id === id ? { ...p, ...page } : p)) })),
  removePage: (id) => set((s) => ({ pages: s.pages.filter((p) => p.id !== id) })),
  setRecognizing: () => set({ status: 'recognizing', error: null }),
  setResult: ({ ocr, parsed, draft, confidences }) =>
    set((s) => ({
      status: 'ready',
      ocr,
      parsed,
      draft: { ...draft, metAt: s.draft.metAt, notes: s.draft.notes, leadRating: s.draft.leadRating },
      confidences,
      confirmed: {},
      unassigned: parsed.unassigned.map((u) => u.text),
    })),
  setError: (message) => set({ status: 'error', error: message }),
  updateDraft: (patch, field) =>
    set((s) => ({
      draft: { ...s.draft, ...patch },
      confirmed: field ? { ...s.confirmed, [field]: true } : s.confirmed,
    })),
  confirm: (field) => set((s) => ({ confirmed: { ...s.confirmed, [field]: true } })),
  consumeUnassigned: (text) => set((s) => ({ unassigned: s.unassigned.filter((t) => t !== text) })),
  markSaved: () => set((s) => ({ ...fresh(), savedInSession: s.savedInSession + 1 })),
  clearCapture: () => set(fresh()),
}));

/** Fields still flagged as uncertain (low confidence and not confirmed by the user). */
export function uncertainFields(
  confidences: Partial<Record<ReviewField, ConfidenceLevel>>,
  confirmed: Partial<Record<ReviewField, true>>,
): ReviewField[] {
  return (Object.keys(confidences) as ReviewField[]).filter((f) => confidences[f] === 'low' && !confirmed[f]);
}
