/**
 * What the document library accepts. Kept in step with the private
 * `documents` storage bucket (25 MB, the MIME types below), so a file that is
 * accepted here can always be uploaded.
 */

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

const BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
};

export const DOCUMENT_MIME_TYPES: readonly string[] = [...new Set(Object.values(BY_EXTENSION))];

export const SUGGESTED_DOCUMENT_CATEGORIES = ['Brochure', 'Price list', 'Catalogue', 'Presentation', 'Proposal', 'Company profile'];

export type DocumentKind = 'pdf' | 'image' | 'slides' | 'doc' | 'sheet' | 'file';

function extensionOf(name: string): string {
  return /\.([A-Za-z0-9]{1,8})$/.exec(name)?.[1]?.toLowerCase() ?? '';
}

/**
 * The MIME type to store for a picked file. Pickers sometimes report
 * `application/octet-stream` or nothing, so the extension decides then.
 * Returns null for files the library does not accept.
 */
export function resolveMimeType(fileName: string, reported: string | null | undefined): string | null {
  const r = (reported ?? '').toLowerCase().trim();
  if (DOCUMENT_MIME_TYPES.includes(r)) return r;
  if (r === 'image/jpg') return 'image/jpeg';
  return BY_EXTENSION[extensionOf(fileName)] ?? null;
}

export function documentKind(mimeType: string): DocumentKind {
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.startsWith('image/')) return 'image';
  if (/presentation|powerpoint/.test(mimeType)) return 'slides';
  if (/spreadsheet|excel/.test(mimeType)) return 'sheet';
  if (/word/.test(mimeType)) return 'doc';
  return 'file';
}

export const KIND_LABELS: Record<DocumentKind, string> = {
  pdf: 'PDF',
  image: 'Image',
  slides: 'Presentation',
  doc: 'Document',
  sheet: 'Spreadsheet',
  file: 'File',
};

/** Checks a picked file. Returns an error message, or null when it is fine. */
export function validateDocument(file: { name: string; mimeType?: string | null; size?: number | null }): string | null {
  if (!resolveMimeType(file.name, file.mimeType)) {
    return 'This file type is not supported. Use PDF, JPG, PNG, WebP, Word, Excel or PowerPoint.';
  }
  if (file.size !== null && file.size !== undefined && file.size > MAX_DOCUMENT_BYTES) {
    return `This file is ${formatBytes(file.size)}. The limit is 25 MB.`;
  }
  if (file.size === 0) return 'This file is empty.';
  return null;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** File name without its extension, tidied, as a default title. */
export function titleFromFileName(name: string): string {
  return name
    .replace(/\.[A-Za-z0-9]{1,8}$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}
