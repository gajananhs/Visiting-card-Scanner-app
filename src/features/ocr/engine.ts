import { NativeModules } from 'react-native';

import type { OcrScript } from '@/stores/settingsStore';

import type { OcrDocument } from './parser/types';

/**
 * On-device OCR through Google ML Kit Text Recognition v2
 * (`@react-native-ml-kit/text-recognition`).
 *
 * - Runs fully offline: the Android dependency bundles the recognition models
 *   in the APK and iOS links the GoogleMLKit pods, so no network is needed.
 * - Requires a development / production build; it is not available in Expo Go.
 * - Latin is the default; Devanagari (Hindi, Marathi, Nepali…), Chinese,
 *   Japanese and Korean recognisers also read Latin text on the same card.
 */

export class OcrUnavailableError extends Error {
  constructor() {
    super(
      'On-device text recognition is not available in this build. Install a development build ' +
        '(`npx expo run:android` / `eas build --profile development`) — Expo Go does not include ML Kit.',
    );
    this.name = 'OcrUnavailableError';
  }
}

const SCRIPT_NAMES: Record<OcrScript, string> = {
  latin: 'Latin',
  devanagari: 'Devanagari',
  chinese: 'Chinese',
  japanese: 'Japanese',
  korean: 'Korean',
};

export function isOcrAvailable(): boolean {
  return Boolean(NativeModules.TextRecognition);
}

interface MlKitFrame {
  width: number;
  height: number;
  top: number;
  left: number;
}
interface MlKitLine {
  text: string;
  frame?: MlKitFrame;
}
interface MlKitBlock {
  text: string;
  frame?: MlKitFrame;
  lines: MlKitLine[];
}
interface MlKitResult {
  text: string;
  blocks: MlKitBlock[];
}

export function mapMlKitResult(result: MlKitResult): OcrDocument {
  const lines: OcrDocument['lines'] = [];
  result.blocks.forEach((block, blockIndex) => {
    block.lines.forEach((line) => {
      lines.push({
        text: line.text,
        blockIndex,
        frame: line.frame
          ? { left: line.frame.left, top: line.frame.top, width: line.frame.width, height: line.frame.height }
          : undefined,
      });
    });
  });
  return { text: result.text, lines };
}

/** Recognises text in a local image (`file://` URI). */
export async function recognizeText(imageUri: string, script: OcrScript = 'latin'): Promise<OcrDocument> {
  if (!isOcrAvailable()) throw new OcrUnavailableError();
  const { default: TextRecognition } = await import('@react-native-ml-kit/text-recognition');
  const result = (await TextRecognition.recognize(imageUri, SCRIPT_NAMES[script] as never)) as MlKitResult;
  return mapMlKitResult(result);
}

/** Runs OCR on several images (front + back) and merges them, front first. */
export async function recognizeCard(imageUris: string[], script: OcrScript): Promise<OcrDocument> {
  const docs: OcrDocument[] = [];
  for (const uri of imageUris) docs.push(await recognizeText(uri, script));
  let blockOffset = 0;
  let topOffset = 0;
  const lines: OcrDocument['lines'] = [];
  for (const doc of docs) {
    const maxBlock = Math.max(-1, ...doc.lines.map((l) => l.blockIndex));
    const maxBottom = Math.max(0, ...doc.lines.map((l) => (l.frame ? l.frame.top + l.frame.height : 0)));
    for (const l of doc.lines) {
      lines.push({
        ...l,
        blockIndex: l.blockIndex + blockOffset,
        frame: l.frame ? { ...l.frame, top: l.frame.top + topOffset } : undefined,
      });
    }
    blockOffset += maxBlock + 1;
    topOffset += maxBottom + 40;
  }
  return { text: docs.map((d) => d.text).join('\n'), lines };
}
