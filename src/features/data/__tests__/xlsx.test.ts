import { strToU8, unzipSync, zipSync } from 'fflate';

import { looksLikeXlsx } from '../files';
import { buildXlsx, columnIndex, columnName, readXlsx } from '../xlsx';

describe('xlsx columns', () => {
  it('converts between indexes and letters', () => {
    expect([0, 25, 26, 51, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AZ', 'ZZ', 'AAA']);
    expect(['A', 'Z', 'AA', 'AZ', 'ZZ', 'AAA', 'C12'].map(columnIndex)).toEqual([0, 25, 26, 51, 701, 702, 2]);
  });
});

describe('xlsx round trip', () => {
  it('keeps text, numbers, unicode, blanks and line breaks', () => {
    const bytes = buildXlsx([
      {
        name: 'Leads',
        headers: ['Name', 'Deal', 'Notes', 'Formula-like'],
        rows: [
          ['Asha Rao', 150000, 'Line 1\nLine 2', '=HYPERLINK("x")'],
          ['राहुल शर्मा', null, '  padded  ', '<b>&amp;</b>'],
          ['', 2.5, '', ''],
        ],
      },
    ]);
    expect(bytes[0]).toBe(0x50); // PK zip header
    const { headers, rows } = readXlsx(bytes);
    expect(headers).toEqual(['Name', 'Deal', 'Notes', 'Formula-like']);
    expect(rows).toEqual([
      ['Asha Rao', '150000', 'Line 1\nLine 2', '=HYPERLINK("x")'],
      ['राहुल शर्मा', '', 'padded', '<b>&amp;</b>'],
      ['', '2.5', '', ''],
    ]);
  });

  it('stores strings as text, never as formulas', () => {
    const bytes = buildXlsx([{ name: 'S', headers: ['A'], rows: [['=1+1']] }]);
    const xml = new TextDecoder().decode(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
    expect(xml).not.toContain('<f>');
    expect(xml).toContain('t="inlineStr"');
  });

  it('sanitises sheet names and keeps them unique', () => {
    const bytes = buildXlsx([
      { name: 'a/b:c', headers: ['x'], rows: [] },
      { name: 'A B C', headers: ['x'], rows: [] },
    ]);
    const wb = new TextDecoder().decode(unzipSync(bytes)['xl/workbook.xml']);
    expect(wb).toContain('name="a b c"');
    expect(wb).toContain('name="A B C (2)"');
  });
});

describe('readXlsx with files from other apps', () => {
  const wrap = (sheet: string, sst?: string) =>
    zipSync({
      'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="One" sheetId="1" r:id="rId7"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': strToU8(
        '<Relationships><Relationship Id="rId7" Type="worksheet" Target="worksheets/data.xml"/></Relationships>',
      ),
      'xl/worksheets/data.xml': strToU8(sheet),
      ...(sst ? { 'xl/sharedStrings.xml': strToU8(sst) } : {}),
    });

  it('reads shared strings, rich text, sparse cells and booleans', () => {
    const bytes = wrap(
      '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
        '<row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3" t="b"><v>1</v></c><c r="C3"><v>42</v></c></row>' +
        '</sheetData></worksheet>',
      '<sst><si><t>Name</t></si><si><r><t>Pho</t></r><r><t xml:space="preserve">ne</t></r></si><si><t>Dev &amp; Co</t></si></sst>',
    );
    expect(readXlsx(bytes)).toEqual({ headers: ['Name', '', 'Phone'], rows: [['Dev & Co', 'TRUE', '42']] });
  });

  it('rejects files that are not spreadsheets', () => {
    expect(() => readXlsx(strToU8('just text'))).toThrow(/not a valid Excel/);
    expect(() => readXlsx(zipSync({ 'a.txt': strToU8('x') }))).toThrow(/not a valid Excel/);
  });

  it('returns nothing for an empty sheet', () => {
    expect(readXlsx(wrap('<worksheet><sheetData/></worksheet>'))).toEqual({ headers: [], rows: [] });
  });
});

describe('looksLikeXlsx', () => {
  it('detects by extension or zip signature', () => {
    expect(looksLikeXlsx('leads.XLSX', new Uint8Array([0x22, 0x41]))).toBe(true);
    expect(looksLikeXlsx('export', new Uint8Array([0x50, 0x4b]))).toBe(true);
    expect(looksLikeXlsx('leads.csv', new Uint8Array([0xef, 0xbb]))).toBe(false);
  });
});
