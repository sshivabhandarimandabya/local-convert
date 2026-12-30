import JSZip from 'jszip';
import { extOf } from './files';

export type Grid = string[][];

function detectDelimiter(text: string): string {
  const sample = text.slice(0, 8000);
  const counts: Record<string, number> = { ',': 0, '\t': 0, ';': 0 };
  let inQuotes = false;
  let lines = 0;
  for (let i = 0; i < sample.length && lines < 6; i += 1) {
    const ch = sample[i];
    if (ch === '"') {
      if (inQuotes && sample[i + 1] === '"') i += 1;
      else inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '\n') lines += 1;
      else if (ch in counts) counts[ch] += 1;
    }
  }
  let best = ',';
  for (const d of ['\t', ';', ',']) {
    if (counts[d] > counts[best]) best = d;
  }
  return best;
}

export function parseDelimited(input: string, delimiter?: string): Grid {
  let text = input.replace(/^\uFEFF/, '');
  const delim = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && field === '') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === delim) {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop a single trailing blank row caused by a final newline.
  if (rows.length > 1 && rows[rows.length - 1].every((c) => c === '')) rows.pop();
  text = '';
  const width = rows.reduce((max, r) => Math.max(max, r.length), 0);
  if (width === 0) return [['']];
  return rows.map((r) => [...r, ...Array.from({ length: width - r.length }, () => '')]);
}

export function toDelimited(rows: Grid, delimiter = ','): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = cell ?? '';
          if (value.includes('"') || value.includes(delimiter) || /[\r\n]/.test(value)) {
            return `"${value.replace(/"/g, '""')}"`;
          }
          return value;
        })
        .join(delimiter),
    )
    .join('\r\n');
}

export function columnName(index: number): string {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function xmlEscape(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function looksNumeric(value: string): boolean {
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return false;
  if (value.replace(/[-.]/g, '').length > 15) return false;
  const n = Number(value);
  return Number.isFinite(n);
}

export async function toXLSXBlob(rows: Grid, sheetName = 'Sheet1'): Promise<Blob> {
  const safeSheet = (sheetName.replace(/[\\/?*[\]:]/g, '').trim() || 'Sheet1').slice(0, 31);
  const colCount = Math.max(1, rows.reduce((m, r) => Math.max(m, r.length), 0));
  const widths = Array.from({ length: colCount }, (_, c) => {
    const longest = rows.slice(0, 200).reduce((m, r) => Math.max(m, (r[c] ?? '').length), 8);
    return Math.min(48, Math.max(9, longest + 2));
  });
  const colsXml = `<cols>${widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('')}</cols>`;

  const rowsXml = rows
    .map((row, rIdx) => {
      const cells = row
        .map((cell, cIdx) => {
          const ref = `${columnName(cIdx)}${rIdx + 1}`;
          const value = cell ?? '';
          if (value === '') return '';
          if (looksNumeric(value.trim())) {
            return `<c r="${ref}"><v>${value.trim()}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cells}</row>`;
    })
    .join('');

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:${columnName(Math.max(0, colCount - 1))}${Math.max(1, rows.length)}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
${colsXml}
<sheetData>${rowsXml}</sheetData>
</worksheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${xmlEscape(safeSheet)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="1"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rootRels);
  zip.file('xl/workbook.xml', workbookXml);
  zip.file('xl/_rels/workbook.xml.rels', workbookRels);
  zip.file('xl/styles.xml', stylesXml);
  zip.file('xl/worksheets/sheet1.xml', sheetXml);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function colIndexFromRef(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let index = 0;
  for (const ch of letters) index = index * 26 + (ch.charCodeAt(0) - 64);
  return Math.max(0, index - 1);
}

export async function fromXLSXBlob(blob: Blob): Promise<Grid> {
  const zip = await JSZip.loadAsync(blob);
  const parser = new DOMParser();
  const workbookEntry = zip.file('xl/workbook.xml');
  if (!workbookEntry) throw new Error('This XLSX file has no workbook.');
  const workbook = parser.parseFromString(await workbookEntry.async('string'), 'application/xml');
  const sheetEl = workbook.getElementsByTagName('sheet')[0];
  const relId = sheetEl?.getAttribute('r:id') ?? sheetEl?.getAttributeNS(
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    'id',
  );

  let target = '';
  const relsEntry = zip.file('xl/_rels/workbook.xml.rels');
  if (relsEntry && relId) {
    const rels = parser.parseFromString(await relsEntry.async('string'), 'application/xml');
    for (const rel of Array.from(rels.getElementsByTagName('Relationship'))) {
      if (rel.getAttribute('Id') === relId) {
        target = rel.getAttribute('Target') ?? '';
        break;
      }
    }
  }
  if (target.startsWith('/')) target = target.slice(1);
  else if (target) target = `xl/${target.replace(/^\.\//, '')}`;
  let sheetEntry = target ? zip.file(target) : null;
  if (!sheetEntry) {
    const fallback = Object.keys(zip.files).find((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
    sheetEntry = fallback ? zip.file(fallback) : null;
  }
  if (!sheetEntry) throw new Error('This XLSX file has no readable worksheet.');

  const shared: string[] = [];
  const sharedEntry = zip.file('xl/sharedStrings.xml');
  if (sharedEntry) {
    const sharedDoc = parser.parseFromString(await sharedEntry.async('string'), 'application/xml');
    for (const si of Array.from(sharedDoc.getElementsByTagName('si'))) {
      shared.push(si.textContent ?? '');
    }
  }

  const sheetDoc = parser.parseFromString(await sheetEntry.async('string'), 'application/xml');
  const rows: string[][] = [];
  let maxCols = 0;
  for (const rowEl of Array.from(sheetDoc.getElementsByTagName('row'))) {
    const cells = Array.from(rowEl.getElementsByTagName('c'));
    const row: string[] = [];
    let fallbackCol = 0;
    for (const cell of cells) {
      const ref = cell.getAttribute('r');
      const cIdx = ref ? colIndexFromRef(ref) : fallbackCol;
      fallbackCol = cIdx + 1;
      const type = cell.getAttribute('t') ?? '';
      let value = '';
      if (type === 'inlineStr') {
        value = cell.textContent ?? '';
      } else if (type === 's') {
        const idx = Number(cell.getElementsByTagName('v')[0]?.textContent ?? '');
        value = Number.isFinite(idx) ? (shared[idx] ?? '') : '';
      } else if (type === 'b') {
        value = cell.getElementsByTagName('v')[0]?.textContent === '1' ? 'TRUE' : 'FALSE';
      } else {
        value = cell.getElementsByTagName('v')[0]?.textContent ?? cell.textContent ?? '';
      }
      row[cIdx] = value;
      if (cIdx + 1 > maxCols) maxCols = cIdx + 1;
    }
    rows.push(row);
  }
  if (rows.length === 0) return [['']];
  const width = Math.max(1, maxCols);
  return rows.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ''));
}

export async function readSpreadsheet(file: File): Promise<{ rows: Grid; sheetName: string }> {
  const ext = extOf(file.name);
  if (ext === 'xlsx') {
    const rows = await fromXLSXBlob(file);
    return { rows, sheetName: 'Sheet1' };
  }
  const text = await file.text();
  const delimiter = ext === 'tsv' ? '\t' : undefined;
  return { rows: parseDelimited(text, delimiter), sheetName: 'Sheet1' };
}

export function rowsToJson(rows: Grid): string {
  if (rows.length === 0) return '[]';
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const rawHeaders = rows[0] ?? [];
  const used = new Map<string, number>();
  const headers = Array.from({ length: Math.max(1, width) }, (_, i) => {
    const base = (rawHeaders[i] ?? '').trim() || `column_${i + 1}`;
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    return count === 1 ? base : `${base}_${count}`;
  });
  const out: Record<string, string>[] = [];
  for (const row of rows.slice(1)) {
    if (row.every((cell) => (cell ?? '').trim() === '')) continue;
    const obj: Record<string, string> = {};
    headers.forEach((header, i) => {
      obj[header] = row[i] ?? '';
    });
    out.push(obj);
  }
  return JSON.stringify(out, null, 2);
}
