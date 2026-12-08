export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Common business-card aspect ratios (long side / short side). */
export const CARD_ASPECT = {
  /** ISO/IEC 7810 ID-1 (85.6 × 54 mm), most of Europe and Asia. */
  iso: 1.586,
  /** 3.5 × 2 in, common in India and the US. */
  standard: 1.75,
} as const;

/** The on-screen scanning frame, centred in the preview. */
export function frameRect(preview: Size, orientation: 'landscape' | 'portrait', aspect = 1.66): Rect {
  const margin = 0.08;
  if (orientation === 'landscape') {
    const width = preview.width * (1 - margin * 2);
    const height = width / aspect;
    return { x: (preview.width - width) / 2, y: (preview.height - height) / 2 - preview.height * 0.04, width, height };
  }
  const height = Math.min(preview.height * 0.62, (preview.width * (1 - margin * 2)) * aspect);
  const width = height / aspect;
  return { x: (preview.width - width) / 2, y: (preview.height - height) / 2 - preview.height * 0.04, width, height };
}

/**
 * Maps the on-screen frame to pixel coordinates in the captured photo.
 *
 * The preview fills the screen with "cover" scaling, so the photo is scaled
 * by `max(previewW/photoW, previewH/photoH)` and centred; we invert that
 * transform and add a small margin so card edges are never clipped.
 */
export function cropRectForPhoto(preview: Size, photo: Size, frame: Rect, marginRatio = 0.04): Rect {
  const scale = Math.max(preview.width / photo.width, preview.height / photo.height);
  const shownW = photo.width * scale;
  const shownH = photo.height * scale;
  const offsetX = (shownW - preview.width) / 2;
  const offsetY = (shownH - preview.height) / 2;

  const mx = frame.width * marginRatio;
  const my = frame.height * marginRatio;
  let x = (frame.x - mx + offsetX) / scale;
  let y = (frame.y - my + offsetY) / scale;
  let width = (frame.width + mx * 2) / scale;
  let height = (frame.height + my * 2) / scale;

  x = Math.max(0, Math.min(x, photo.width - 1));
  y = Math.max(0, Math.min(y, photo.height - 1));
  width = Math.max(1, Math.min(width, photo.width - x));
  height = Math.max(1, Math.min(height, photo.height - y));
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

/** Target size for OCR: long edge capped (ML Kit needs ~16px glyphs; larger only costs time). */
export function ocrTargetSize(size: Size, maxLongEdge = 2048): Size | null {
  const long = Math.max(size.width, size.height);
  if (long <= maxLongEdge) return null;
  const k = maxLongEdge / long;
  return { width: Math.round(size.width * k), height: Math.round(size.height * k) };
}
