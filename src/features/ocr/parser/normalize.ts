import type { Line, OcrDocument } from './types';

const NON_LATIN = /[ऀ-ॿঀ-৿਀-੿઀-૿଀-୿஀-௿ఀ-౿ಀ-೿ഀ-ൿ一-鿿぀-ヿ가-힯؀-ۿ]/;

/** Normalises typography that OCR commonly produces. */
export function cleanText(text: string): string {
  return text
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/[  -​ ]/g, ' ')
    .replace(/\s*[|¦]\s*/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim();
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Flattens OCR output into reading-order lines with geometry features. Lines
 * from the same block stay together; blocks are ordered top-to-bottom, then
 * left-to-right.
 */
export function toLines(doc: OcrDocument): Line[] {
  const raw = doc.lines
    .map((l, i) => ({ ...l, text: cleanText(l.text), order: i }))
    .filter((l) => l.text.length > 0 && /[\p{L}\p{N}@]/u.test(l.text));

  const hasGeometry = raw.length > 0 && raw.every((l) => l.frame && l.frame.height > 0);
  const sorted = hasGeometry
    ? [...raw].sort((a, b) => {
        const ay = a.frame!.top;
        const by = b.frame!.top;
        const tolerance = Math.min(a.frame!.height, b.frame!.height) * 0.5;
        if (Math.abs(ay - by) > tolerance) return ay - by;
        return a.frame!.left - b.frame!.left;
      })
    : raw;

  const heights = sorted.map((l) => l.frame?.height ?? 0).filter((h) => h > 0);
  const med = median(heights) || 1;
  const tops = sorted.map((l) => l.frame?.top ?? 0);
  const minTop = Math.min(...tops, 0);
  const maxBottom = Math.max(...sorted.map((l) => (l.frame ? l.frame.top + l.frame.height : 0)), 1);

  return sorted.map((l, index) => ({
    index,
    text: l.text,
    frame: l.frame,
    blockIndex: l.blockIndex,
    relSize: l.frame?.height ? l.frame.height / med : 1,
    relTop: l.frame ? (l.frame.top - minTop) / Math.max(1, maxBottom - minTop) : index / Math.max(1, sorted.length - 1),
    script: NON_LATIN.test(l.text) && !/[A-Za-z]{3,}/.test(l.text) ? 'other' : 'latin',
  }));
}

/** Splits a line on visual separators used to pack several items on one line. */
export function segmentsOf(text: string): string[] {
  return text
    .split(/\s+\|\s+|\s*[•·▪●■◆]\s*|\s{3,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Inside digit-heavy tokens, fixes letters OCR confuses with digits
 * (O→0, I/l→1, S→5, B→8, Z→2). Text tokens are left untouched.
 */
export function fixDigitConfusions(text: string): string {
  return text.replace(/[+(]?[0-9OoIlSBZ][0-9OoIlSBZ()\s.\-]{6,}[0-9OoIlSBZ]/g, (token) => {
    const digits = (token.match(/\d/g) ?? []).length;
    const letters = (token.match(/[OoIlSBZ]/g) ?? []).length;
    if (digits < 6 || letters > 2) return token;
    return token.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');
  });
}

/** Escapes a string for use inside a RegExp. */
export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Word-boundary-ish, case-insensitive phrase test that tolerates punctuation. */
export function containsPhrase(haystack: string, phrase: string): boolean {
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(phrase)}(?=$|[^\\p{L}\\p{N}])`, 'iu');
  return re.test(haystack);
}
