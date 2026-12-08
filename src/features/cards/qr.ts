import { create, type QRCodeErrorCorrectionLevel } from 'qrcode';

/**
 * Pure QR helpers: encode text to a module matrix and turn it into a single
 * SVG path (one `M…h…v…h…z` sub-path per horizontal run of dark modules).
 * A single path renders far faster in react-native-svg than hundreds of
 * <Rect> elements, which matters for dense vCard codes.
 */

export type QrEcc = QRCodeErrorCorrectionLevel;

export interface QrMatrix {
  size: number;
  isDark: (row: number, col: number) => boolean;
}

export function encodeQr(text: string, ecc: QrEcc = 'M'): QrMatrix {
  const qr = create(text, { errorCorrectionLevel: ecc });
  const { size, data } = qr.modules;
  return { size, isDark: (row, col) => data[row * size + col] === 1 };
}

export interface PathOptions {
  /** Quiet-zone width in modules (the spec asks for 4; 2 is fine on a white card). */
  quiet?: number;
  /** Side length (in modules) of a centred square left empty for a badge. */
  clearCenter?: number;
}

export interface QrPath {
  /** Path in module units; scale it with the SVG viewBox. */
  d: string;
  /** Total side length including the quiet zone, in modules. */
  viewBox: number;
  /** Rectangle (module units, quiet zone included) reserved for the badge, if any. */
  badge: { x: number; size: number } | null;
}

export function matrixToPath(matrix: QrMatrix, opts: PathOptions = {}): QrPath {
  const quiet = opts.quiet ?? 2;
  const { size } = matrix;
  let clearStart = -1;
  let clearEnd = -1;
  if (opts.clearCenter && opts.clearCenter > 0) {
    // Keep the cleared square odd-sized and centred on the symbol.
    const c = Math.min(size - 2, opts.clearCenter % 2 === 0 ? opts.clearCenter + 1 : opts.clearCenter);
    clearStart = Math.floor((size - c) / 2);
    clearEnd = clearStart + c;
  }
  const cleared = (r: number, c: number) => r >= clearStart && r < clearEnd && c >= clearStart && c < clearEnd;

  const parts: string[] = [];
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!matrix.isDark(r, c) || cleared(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < size && matrix.isDark(r, c) && !cleared(r, c)) c++;
      parts.push(`M${start + quiet} ${r + quiet}h${c - start}v1h${start - c}z`);
    }
  }
  return {
    d: parts.join(''),
    viewBox: size + quiet * 2,
    badge: clearStart >= 0 ? { x: clearStart + quiet, size: clearEnd - clearStart } : null,
  };
}
