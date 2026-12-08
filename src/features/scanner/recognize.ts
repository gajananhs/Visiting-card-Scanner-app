import { recognizeCard } from '@/features/ocr/engine';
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
    useScanStore.getState().setResult({
      ocr: doc,
      parsed,
      draft: toDraft(parsed),
      confidences: fieldConfidences(parsed),
    });
  } catch (e) {
    useScanStore.getState().setError(e instanceof Error ? e.message : 'Text recognition failed.');
  }
}
