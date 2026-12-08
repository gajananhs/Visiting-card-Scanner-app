import type { OcrDocument } from '../types';

/**
 * Builds an OCR document from card lines. Each entry is either a string
 * (normal 20px text) or [text, heightPx] to simulate larger/smaller type.
 * Lines are stacked top-to-bottom; `|` starts a new OCR block.
 */
export function card(...entries: (string | [string, number])[]): OcrDocument {
  let top = 10;
  let block = 0;
  const lines: OcrDocument['lines'] = [];
  for (const e of entries) {
    if (e === '|') {
      block++;
      top += 14;
      continue;
    }
    const [text, height] = typeof e === 'string' ? [e, 20] : e;
    lines.push({ text, blockIndex: block, frame: { left: 20, top, width: text.length * height * 0.5, height } });
    top += height + 8;
  }
  return { text: lines.map((l) => l.text).join('\n'), lines };
}
