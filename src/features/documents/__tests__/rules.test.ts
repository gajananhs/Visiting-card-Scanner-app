import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_BYTES,
  documentKind,
  formatBytes,
  resolveMimeType,
  titleFromFileName,
  validateDocument,
} from '../rules';

describe('document rules', () => {
  it('resolves MIME types from the picker or the extension', () => {
    expect(resolveMimeType('a.pdf', 'application/pdf')).toBe('application/pdf');
    expect(resolveMimeType('Brochure.PDF', 'application/octet-stream')).toBe('application/pdf');
    expect(resolveMimeType('photo.jpg', 'image/jpg')).toBe('image/jpeg');
    expect(resolveMimeType('deck.pptx', null)).toMatch(/presentationml/);
    expect(resolveMimeType('script.sh', 'text/x-sh')).toBeNull();
    expect(resolveMimeType('page.html', 'text/html')).toBeNull();
  });

  it('validates type, size and empty files', () => {
    expect(validateDocument({ name: 'a.pdf', mimeType: 'application/pdf', size: 1000 })).toBeNull();
    expect(validateDocument({ name: 'a.exe', mimeType: 'application/x-msdownload', size: 10 })).toMatch(/not supported/);
    expect(validateDocument({ name: 'big.pdf', mimeType: 'application/pdf', size: MAX_DOCUMENT_BYTES + 1 })).toMatch(/25 MB/);
    expect(validateDocument({ name: 'empty.pdf', mimeType: 'application/pdf', size: 0 })).toMatch(/empty/);
  });

  it('accepts exactly what the storage bucket accepts', () => {
    const sql = readFileSync(join(__dirname, '../../../../supabase/migrations/20261210000000_leads_events_documents.sql'), 'utf8');
    const bucket = /'documents', 'documents', false, (\d+),\s*array\[([\s\S]*?)\]/.exec(sql)!;
    expect(Number(bucket[1])).toBe(MAX_DOCUMENT_BYTES);
    const types = [...bucket[2].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect(types).toEqual([...DOCUMENT_MIME_TYPES].sort());
  });

  it('labels kinds, sizes and titles', () => {
    expect(documentKind('application/pdf')).toBe('pdf');
    expect(documentKind('application/vnd.ms-excel')).toBe('sheet');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3.5 * 1024 * 1024)).toBe('3.5 MB');
    expect(titleFromFileName('Product_catalogue-2026.pdf')).toBe('Product catalogue 2026');
  });
});
