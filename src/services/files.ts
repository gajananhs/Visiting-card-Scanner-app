import { Directory, File, Paths } from 'expo-file-system';

/**
 * App-owned files live under the document directory so they survive cache
 * eviction and remain available offline:
 *
 *   documents/cards/     scanned business-card images
 *   documents/audio/     voice notes
 *   documents/assets/    digital-card photos and logos
 *   documents/docs/      brochures, catalogues and other shared documents
 *   documents/exports/   generated CSV / XLSX / VCF files (temporary)
 */
export type FileArea = 'cards' | 'audio' | 'assets' | 'docs' | 'exports';

export function areaDir(area: FileArea): Directory {
  const dir = new Directory(Paths.document, area);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function extensionOf(uri: string, fallback: string): string {
  const match = /\.([a-z0-9]{2,5})(?:\?|#|$)/i.exec(uri);
  return (match?.[1] ?? fallback).toLowerCase();
}

/** Copies a file (e.g. from the camera cache) into app storage and returns its new URI. */
export async function persistFile(sourceUri: string, area: FileArea, name: string, fallbackExt = 'jpg'): Promise<string> {
  const source = new File(sourceUri);
  const target = new File(areaDir(area), `${name}.${extensionOf(sourceUri, fallbackExt)}`);
  if (target.exists) target.delete();
  await source.copy(target);
  return target.uri;
}

/** Writes the file synchronously, so it is complete before the caller shares or reads it. */
export function writeTextFile(area: FileArea, fileName: string, contents: string): string {
  return writeBinaryFile(area, fileName, contents);
}

export function writeBinaryFile(area: FileArea, fileName: string, contents: string | Uint8Array): string {
  const file = new File(areaDir(area), fileName);
  if (file.exists) file.delete();
  file.create();
  file.writeSync(contents);
  return file.uri;
}

export async function readTextFile(uri: string): Promise<string> {
  return new File(uri).text();
}

export async function readBytes(uri: string): Promise<Uint8Array> {
  return new File(uri).bytes();
}

export function fileExists(uri: string | null | undefined): boolean {
  if (!uri) return false;
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

export function deleteFileQuietly(uri: string | null | undefined) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // ignore — the file may already be gone
  }
}

export async function downloadTo(url: string, area: FileArea, name: string, ext: string): Promise<string> {
  const target = new File(areaDir(area), `${name}.${ext}`);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(url, target);
  return file.uri;
}

/** Removes every app-owned file (used by "Delete all data" and account deletion). */
export function wipeAllFiles() {
  for (const area of ['cards', 'audio', 'assets', 'docs', 'exports'] as FileArea[]) {
    try {
      const dir = new Directory(Paths.document, area);
      if (dir.exists) dir.delete();
    } catch {
      // ignore
    }
  }
}

/** Approximate on-device storage used by app files, in bytes. */
export function storageUsage(): number {
  let total = 0;
  for (const area of ['cards', 'audio', 'assets', 'docs'] as FileArea[]) {
    try {
      const dir = new Directory(Paths.document, area);
      if (dir.exists) total += dir.size ?? 0;
    } catch {
      // ignore
    }
  }
  return total;
}
