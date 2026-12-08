import { recognizeCard } from '@/features/ocr/engine';
import type { ReviewField } from '@/features/ocr/parser/toDraft';
import type { ContactDraft } from '@/types/models';
import { fieldConfidences, parseBusinessCard, toDraft } from '@/features/ocr/parser';
import { getSettings } from '@/stores/settingsStore';
import { useScanStore } from '@/stores/scanStore';

/**
 * Runs on-device OCR over the captured pages and loads the parsed result into
 * the scan store for review. Safe to call again after a rotate / retake.
 */
export async function recognizeCurrentScan(): Promise<void> {
  const store = useScanStore.getState();
  const pages = store.pages;
  if (!pages.length) return;
  store.setRecognizing();
  try {
    const { ocrScript, defaultCountry } = getSettings();
    const doc = await recognizeCard(
      pages.map((p) => p.uri),
      ocrScript,
    );
    const parsed = parseBusinessCard(doc, { defaultCountry });
    const current = useScanStore.getState();
    const draft = preserveConfirmed(toDraft(parsed), current.draft, current.confirmed);
    useScanStore.getState().setResult({
      ocr: doc,
      parsed,
      draft,
      confidences: fieldConfidences(parsed),
    });
    useScanStore.setState({ confirmed: current.confirmed });
  } catch (e) {
    useScanStore.getState().setError(e instanceof Error ? e.message : 'Text recognition failed.');
  }
}

/** Keeps values the user already edited or confirmed when the card is re-read (rotate, back side). */
export function preserveConfirmed(
  next: ContactDraft,
  previous: ContactDraft,
  confirmed: Partial<Record<ReviewField, true>>,
): ContactDraft {
  const out = { ...next };
  for (const field of Object.keys(confirmed) as ReviewField[]) {
    if (field === 'fullName') {
      out.fullName = previous.fullName;
      out.firstName = previous.firstName;
      out.lastName = previous.lastName;
    } else if (field === 'address') {
      out.address = previous.address;
    } else {
      (out as Record<string, unknown>)[field] = previous[field];
    }
  }
  return out;
}
