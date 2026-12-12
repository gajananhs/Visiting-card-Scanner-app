import { scanFromURLAsync } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';

import { isOcrAvailable, OcrUnavailableError, recognizeText } from '@/features/ocr/engine';
import { processPicked } from '@/features/scanner/imageProcessing';
import { uuid } from '@/lib/ids';
import { persistFile } from '@/services/files';
import { getSettings } from '@/stores/settingsStore';

import { mergeScans, parseEventPoster, parseEventQr, type EventScan } from './posterParse';

export type PosterSource = 'camera' | 'library';

export type PosterScanResult =
  | { ok: true; imageUri: string; scan: EventScan; textFound: boolean }
  | { ok: false; reason: 'cancelled' | 'denied' | 'failed'; message?: string };

/**
 * Photographs or picks an event poster, reads it with the on-device OCR engine
 * (ML Kit, offline) and also decodes any QR code printed on it. Nothing leaves
 * the device. The returned image is a temporary file; keep it with `keepPoster`.
 */
export async function scanEventPoster(source: PosterSource): Promise<PosterScanResult> {
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    return {
      ok: false,
      reason: 'denied',
      message: source === 'camera' ? 'Camera access is off. Enable it in Settings.' : 'Photo access is off. Enable it in Settings.',
    };
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 1 };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = res.canceled ? null : res.assets?.[0];
  if (!asset) return { ok: false, reason: 'cancelled' };
  try {
    const processed = await processPicked({ uri: asset.uri, width: asset.width, height: asset.height });
    if (!isOcrAvailable()) throw new OcrUnavailableError();
    const ocr = await recognizeText(processed.uri, getSettings().ocrScript);
    let scan = parseEventPoster(ocr);
    for (const code of await qrCodesIn(processed.uri)) scan = mergeScans(scan, parseEventQr(code));
    return { ok: true, imageUri: processed.uri, scan, textFound: ocr.lines.length > 0 };
  } catch (e) {
    return { ok: false, reason: 'failed', message: e instanceof Error ? e.message : 'Could not read the poster.' };
  }
}

async function qrCodesIn(uri: string): Promise<string[]> {
  try {
    const found = await scanFromURLAsync(uri, ['qr']);
    return found.map((r) => r.data).filter(Boolean);
  } catch {
    return []; // Not fatal: the printed text was still read.
  }
}

/** Copies a scanned poster into permanent app storage. */
export function keepPoster(uri: string): Promise<string> {
  return persistFile(uri, 'cards', `poster-${uuid()}`, 'jpg');
}
