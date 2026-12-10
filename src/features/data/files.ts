import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

import { readBytes, readTextFile, writeTextFile } from '@/services/files';

import { parseCsv, type ParsedCsv } from './csv';
import { readXlsx } from './xlsx';

/** Writes an export to app storage and opens the system share sheet. */
export async function shareTextExport(
  fileName: string,
  contents: string,
  kind: 'csv' | 'vcf',
): Promise<void> {
  const uri = writeTextFile('exports', fileName, contents);
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(uri, {
    mimeType: kind === 'csv' ? 'text/csv' : 'text/vcard',
    UTI: kind === 'csv' ? 'public.comma-separated-values-text' : 'public.vcard',
    dialogTitle: kind === 'csv' ? 'Export contacts (CSV)' : 'Export contacts (vCard)',
  });
}

export function exportFileName(base: string, ext: 'csv' | 'vcf' | 'xlsx', date = new Date()): string {
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const safe = base
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 40);
  return `${safe || 'tessera'}-${stamp}.${ext}`;
}

/** Lets the user pick a CSV or VCF file and returns its text, or null if cancelled. */
export async function pickTextFile(kind: 'csv' | 'vcf'): Promise<{ name: string; text: string } | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type:
      kind === 'csv'
        ? ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'text/plain', 'application/csv']
        : ['text/vcard', 'text/x-vcard', 'text/directory', 'text/plain'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets[0]) return null;
  const asset = res.assets[0];
  const text = await readTextFile(asset.uri);
  return { name: asset.name, text };
}

const SPREADSHEET_TYPES = [
  'text/csv',
  'text/comma-separated-values',
  'application/csv',
  'text/plain',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

/** True when the bytes start like a zip archive (every .xlsx file does). */
export function looksLikeXlsx(name: string, head: Uint8Array): boolean {
  return /\.xlsx$/i.test(name) || (head[0] === 0x50 && head[1] === 0x4b);
}

/**
 * Lets the user pick a CSV or Excel (.xlsx) file and returns its table, or
 * null if cancelled. The old binary .xls format is not supported.
 */
export async function pickSpreadsheet(): Promise<{ name: string; table: ParsedCsv } | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: SPREADSHEET_TYPES, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets[0]) return null;
  const asset = res.assets[0];
  if (/\.xls$/i.test(asset.name)) {
    throw new Error('Old Excel files (.xls) are not supported. In Excel, use Save As → .xlsx or CSV, then import again.');
  }
  const bytes = await readBytes(asset.uri);
  if (looksLikeXlsx(asset.name, bytes.subarray(0, 2))) return { name: asset.name, table: readXlsx(bytes) };
  return { name: asset.name, table: parseCsv(await readTextFile(asset.uri)) };
}
