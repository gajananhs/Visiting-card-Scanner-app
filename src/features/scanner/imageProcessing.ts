import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { uuid } from '@/lib/ids';
import { persistFile } from '@/services/files';

import { cropRectForPhoto, ocrTargetSize, type Rect, type Size } from './geometry';

export interface ProcessedImage {
  /** Cropped, resized JPEG used for OCR and display. */
  uri: string;
  width: number;
  height: number;
  /** Untouched capture (kept when "Save original images" is on). */
  originalUri: string;
}

/**
 * Crops a camera capture to the scanning frame, normalises its size and
 * compresses it. The original file is left untouched.
 */
export async function processCapture(
  photo: { uri: string; width: number; height: number },
  crop?: { preview: Size; frame: Rect },
): Promise<ProcessedImage> {
  const ctx = ImageManipulator.manipulate(photo.uri);
  let size: Size = { width: photo.width, height: photo.height };
  if (crop) {
    const r = cropRectForPhoto(crop.preview, size, crop.frame);
    ctx.crop({ originX: r.x, originY: r.y, width: r.width, height: r.height });
    size = { width: r.width, height: r.height };
  }
  const target = ocrTargetSize(size);
  if (target) {
    ctx.resize({ width: target.width });
    size = target;
  }
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.86 });
  return { uri: saved.uri, width: saved.width, height: saved.height, originalUri: photo.uri };
}

export async function rotateImage(uri: string, degrees: 90 | -90 | 180): Promise<{ uri: string; width: number; height: number }> {
  const ref = await ImageManipulator.manipulate(uri).rotate(degrees).renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** Normalises an image picked from the gallery. */
export async function processPicked(asset: { uri: string; width: number; height: number }): Promise<ProcessedImage> {
  return processCapture(asset);
}

/**
 * Normalises an image whose size is unknown (e.g. the native document scanner,
 * which already cropped and perspective-corrected it).
 */
export async function processUri(uri: string): Promise<ProcessedImage> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const size = { width: probe.width, height: probe.height };
  const target = ocrTargetSize(size);
  const ctx = ImageManipulator.manipulate(uri);
  if (target) ctx.resize({ width: target.width });
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.88 });
  return { uri: saved.uri, width: saved.width, height: saved.height, originalUri: uri };
}

/** Moves a processed scan into permanent app storage. */
export async function persistScanImage(uri: string): Promise<string> {
  return persistFile(uri, 'cards', `card-${uuid()}`, 'jpg');
}
