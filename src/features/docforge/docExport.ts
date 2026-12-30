import {
  BlendMode,
  LineCapStyle,
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from 'pdf-lib';
import { escapeHtml, sanitizeEditorHtml, toPdfSafeText } from '../../lib/documents';
import { makeBlob } from '../../lib/files';
import {
  DOC_FONTS,
  PX_TO_PT,
  fontCss,
  type DocAnnotation,
  type DocBlock,
  type DocPage,
  type FontId,
  type TextBlock,
  type TextStyle,
} from './docTypes';

/* ------------------------------ Color helpers ------------------------------ */

export function hexToPdfColor(hex: string, fallback = '#1a2421'): RGB {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : /^#[0-9a-f]{3}$/i.test(hex) ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : fallback;
  return rgb(parseInt(clean.slice(1, 3), 16) / 255, parseInt(clean.slice(3, 5), 16) / 255, parseInt(clean.slice(5, 7), 16) / 255);
}

/* ------------------------------ Fonts ------------------------------ */

type FontGroup = 'sans' | 'serif' | 'mono';

interface FontFamilySet {
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  boldItalic: PDFFont;
}

interface FontSet {
  sans: FontFamilySet;
  serif: FontFamilySet;
  mono: FontFamilySet;
}

function groupForFont(id: FontId): FontGroup {
  return DOC_FONTS.find((font) => font.id === id)?.pdf ?? 'sans';
}

async function embedFonts(pdf: PDFDocument): Promise<FontSet> {
  const [regular, bold, italic, boldItalic, times, timesBold, timesItalic, timesBoldItalic, courier, courierBold, courierItalic, courierBoldItalic] =
    await Promise.all([
      pdf.embedFont(StandardFonts.Helvetica),
      pdf.embedFont(StandardFonts.HelveticaBold),
      pdf.embedFont(StandardFonts.HelveticaOblique),
      pdf.embedFont(StandardFonts.HelveticaBoldOblique),
      pdf.embedFont(StandardFonts.TimesRoman),
      pdf.embedFont(StandardFonts.TimesRomanBold),
      pdf.embedFont(StandardFonts.TimesRomanItalic),
      pdf.embedFont(StandardFonts.TimesRomanBoldItalic),
      pdf.embedFont(StandardFonts.Courier),
      pdf.embedFont(StandardFonts.CourierBold),
      pdf.embedFont(StandardFonts.CourierOblique),
      pdf.embedFont(StandardFonts.CourierBoldOblique),
    ]);
  return {
    sans: { regular, bold, italic, boldItalic },
    serif: { regular: times, bold: timesBold, italic: timesItalic, boldItalic: timesBoldItalic },
    mono: { regular: courier, bold: courierBold, italic: courierItalic, boldItalic: courierBoldItalic },
  };
}

function pickFont(fonts: FontSet, group: FontGroup, bold: boolean, italic: boolean): PDFFont {
  const set = fonts[group];
  if (bold && italic) return set.boldItalic;
  if (bold) return set.bold;
  if (italic) return set.italic;
  return set.regular;
}

/* ------------------------------ Rich HTML parser ------------------------------ */

interface RunState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  mono: boolean;
  scale: number;
  pre: boolean;
}

interface RenderRun extends RunState {
  text: string;
}

interface RenderPara {
  kind: 'text' | 'table-row';
  runs: RenderRun[];
  cells?: string[];
  headerRow?: boolean;
}

const ROOT_RUN_STATE: RunState = { bold: false, italic: false, underline: false, strike: false, mono: false, scale: 1, pre: false };

function trimRuns(runs: RenderRun[]): RenderRun[] {
  while (runs.length > 0) {
    const first = runs[0];
    first.text = first.text.replace(/^[ \t]+/, '');
    if (first.text) break;
    runs.shift();
  }
  while (runs.length > 0) {
    const last = runs[runs.length - 1];
    last.text = last.text.replace(/[ \t]+$/, '');
    if (last.text) break;
    runs.pop();
  }
  return runs;
}

function parseRichHtml(html: string): RenderPara[] {
  const root = document.createElement('div');
  root.innerHTML = sanitizeEditorHtml(html);
  const paras: RenderPara[] = [];
  let runs: RenderRun[] = [];

  const flush = () => {
    trimRuns(runs);
    const meaningful = runs.some((run) => run.text.trim().length > 0 || run.text.includes('\n'));
    if (meaningful) paras.push({ kind: 'text', runs });
    runs = [];
  };

  const addText = (text: string, state: RunState) => {
    if (!text) return;
    runs.push({ ...state, text });
  };

  const walk = (node: Node, state: RunState) => {
    if (node.nodeType === Node.TEXT_NODE) {
      let text = (node.textContent ?? '').replace(/\u00a0/g, ' ');
      if (!state.pre) text = text.replace(/[\t\r\n ]+/g, ' ');
      else text = text.replace(/\r/g, '');
      addText(text, state);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;
    switch (tag) {
      case 'BR':
        addText('\n', state);
        return;
      case 'STRONG':
      case 'B':
        walkChildren(el, { ...state, bold: true });
        return;
      case 'EM':
      case 'I':
        walkChildren(el, { ...state, italic: true });
        return;
      case 'U':
        walkChildren(el, { ...state, underline: true });
        return;
      case 'S':
      case 'STRIKE':
      case 'DEL':
        walkChildren(el, { ...state, strike: true });
        return;
      case 'CODE':
      case 'KBD':
      case 'SAMP':
      case 'TT':
        walkChildren(el, { ...state, mono: true });
        return;
      case 'PRE':
        flush();
        walkChildren(el, { ...state, pre: true, mono: true });
        flush();
        return;
      case 'SUP':
      case 'SUB':
        walkChildren(el, { ...state, scale: state.scale * 0.72 });
        return;
      case 'SMALL':
        walkChildren(el, { ...state, scale: state.scale * 0.85 });
        return;
      case 'H1':
      case 'H2':
      case 'H3':
      case 'H4':
      case 'H5':
      case 'H6': {
        flush();
        const scale = tag === 'H1' ? 1.55 : tag === 'H2' ? 1.34 : tag === 'H3' ? 1.16 : tag === 'H4' ? 1.06 : 1;
        walkChildren(el, { ...state, bold: true, scale: state.scale * scale, pre: false });
        flush();
        return;
      }
      case 'P':
      case 'DIV':
      case 'SECTION':
      case 'ARTICLE':
      case 'HEADER':
      case 'FOOTER':
      case 'MAIN':
      case 'FIGURE':
      case 'FIGCAPTION':
        flush();
        walkChildren(el, { ...state, pre: false });
        flush();
        return;
      case 'BLOCKQUOTE':
        flush();
        walkChildren(el, { ...state, pre: false });
        flush();
        return;
      case 'UL':
      case 'OL': {
        flush();
        const ordered = tag === 'OL';
        let index = 0;
        for (const child of Array.from(el.children)) {
          if (child.tagName !== 'LI') continue;
          index += 1;
          flush();
          addText(ordered ? `${index}. ` : '• ', { ...state, pre: false });
          walkChildren(child, { ...state, pre: false });
          flush();
        }
        return;
      }
      case 'LI':
        flush();
        walkChildren(el, { ...state, pre: false });
        flush();
        return;
      case 'TABLE': {
        flush();
        const rowEls = Array.from(el.querySelectorAll('tr'));
        rowEls.forEach((row, rowIndex) => {
          const cells = Array.from(row.children)
            .filter((cell) => cell.tagName === 'TD' || cell.tagName === 'TH')
            .map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim());
          if (cells.some(Boolean)) {
            paras.push({ kind: 'table-row', runs: [], cells, headerRow: rowIndex === 0 && rowEls.length > 1 });
          }
        });
        flush();
        return;
      }
      case 'IMG':
        return;
      case 'HR':
        flush();
        addText('\n', state);
        flush();
        return;
      default:
        walkChildren(el, state);
    }
  };

  const walkChildren = (el: Element, state: RunState) => {
    for (const child of Array.from(el.childNodes)) walk(child, state);
  };

  walkChildren(root, ROOT_RUN_STATE);
  flush();
  return paras;
}

/* ------------------------------ Text layout ------------------------------ */

interface Atom {
  text: string;
  font: PDFFont;
  size: number;
  color: RGB;
  underline: boolean;
  strike: boolean;
  space: boolean;
  width: number;
}

interface LaidLine {
  atoms: Atom[];
  width: number;
  maxSize: number;
}

interface BaseTextStyle {
  group: FontGroup;
  bold: boolean;
  size: number;
  color: RGB;
  lineHeight: number;
}

function layoutRuns(runs: RenderRun[], base: BaseTextStyle, fonts: FontSet, maxW: number): LaidLine[] {
  const lines: LaidLine[] = [];
  let cur: LaidLine = { atoms: [], width: 0, maxSize: base.size };
  let pendingSpace: Atom | null = null;

  const newLine = () => {
    lines.push(cur);
    cur = { atoms: [], width: 0, maxSize: base.size };
    pendingSpace = null;
  };

  const appendAtom = (atom: Atom) => {
    if (pendingSpace && cur.atoms.length > 0) {
      cur.atoms.push(pendingSpace);
      cur.width += pendingSpace.width;
    }
    pendingSpace = null;
    cur.atoms.push(atom);
    cur.width += atom.width;
    cur.maxSize = Math.max(cur.maxSize, atom.size);
  };

  const emitWord = (text: string, proto: Omit<Atom, 'text' | 'width' | 'space'>) => {
    const width = proto.font.widthOfTextAtSize(text, proto.size);
    const spaceWidth = pendingSpace?.width ?? 0;
    if (cur.atoms.length > 0 && cur.width + spaceWidth + width > maxW) newLine();
    if (width <= maxW || text.length <= 1) {
      appendAtom({ ...proto, text, width, space: false });
      return;
    }
    // Break a word that is wider than the column into character chunks.
    let chunk = '';
    let chunkWidth = 0;
    const flushChunk = () => {
      if (!chunk) return;
      appendAtom({ ...proto, text: chunk, width: chunkWidth, space: false });
      newLine();
      chunk = '';
      chunkWidth = 0;
    };
    for (const ch of text) {
      const chWidth = proto.font.widthOfTextAtSize(ch, proto.size);
      if (chunk && cur.atoms.length > 0 && cur.width + chunkWidth + chWidth > maxW) flushChunk();
      chunk += ch;
      chunkWidth += chWidth;
    }
    if (chunk) {
      const sw = pendingSpace?.width ?? 0;
      if (cur.atoms.length > 0 && cur.width + sw + chunkWidth > maxW) newLine();
      appendAtom({ ...proto, text: chunk, width: chunkWidth, space: false });
    }
  };

  for (const run of runs) {
    const group: FontGroup = run.mono ? 'mono' : base.group;
    const bold = base.bold || run.bold;
    const font = pickFont(fonts, group, bold, run.italic);
    const size = Math.max(2, base.size * run.scale);
    const color = base.color;
    const safe = toPdfSafeText(run.text);
    const proto = { font, size, color, underline: run.underline, strike: run.strike };
    const segments = safe.split('\n');
    segments.forEach((segment, segIndex) => {
      if (segIndex > 0) newLine();
      if (!segment) return;
      const tokens = segment.split(/( +)/).filter((token) => token.length > 0);
      for (const token of tokens) {
        if (/^ +$/.test(token)) {
          if (cur.atoms.length > 0 && pendingSpace) {
            // Keep one collapsed space for ordinary text; preformatted text keeps its width.
            const baseWidth = proto.font.widthOfTextAtSize(' ', proto.size);
            pendingSpace = {
              ...proto,
              text: ' ',
              space: true,
              width: run.pre ? baseWidth * token.length : baseWidth,
            };
          } else if (cur.atoms.length > 0) {
            const baseWidth = proto.font.widthOfTextAtSize(' ', proto.size);
            pendingSpace = {
              ...proto,
              text: ' ',
              space: true,
              width: run.pre ? baseWidth * token.length : baseWidth,
            };
          }
          continue;
        }
        emitWord(token, proto);
      }
    });
  }
  if (cur.atoms.length > 0) lines.push(cur);
  return lines;
}

function drawLaidLines(
  page: PDFPage,
  lines: LaidLine[],
  left: number,
  top: number,
  maxW: number,
  align: TextStyle['align'],
  lineHeight: number,
): number {
  let cursorTop = top;
  for (const line of lines) {
    if (line.atoms.length === 0) {
      cursorTop -= baseLineHeight(line.maxSize, lineHeight);
      continue;
    }
    const lh = line.maxSize * lineHeight;
    const baseline = cursorTop - (lh - line.maxSize) / 2 - line.maxSize * 0.8;
    const offset = align === 'center' ? (maxW - line.width) / 2 : align === 'right' ? maxW - line.width : 0;
    let x = left + Math.max(0, offset);
    for (const atom of line.atoms) {
      if (atom.space) {
        x += atom.width;
        continue;
      }
      page.drawText(atom.text, { x, y: baseline, size: atom.size, font: atom.font, color: atom.color });
      if (atom.underline) {
        page.drawLine({
          start: { x, y: baseline - atom.size * 0.13 },
          end: { x: x + atom.width, y: baseline - atom.size * 0.13 },
          thickness: Math.max(0.5, atom.size * 0.055),
          color: atom.color,
        });
      }
      if (atom.strike) {
        page.drawLine({
          start: { x, y: baseline + atom.size * 0.28 },
          end: { x: x + atom.width, y: baseline + atom.size * 0.28 },
          thickness: Math.max(0.5, atom.size * 0.055),
          color: atom.color,
        });
      }
      x += atom.width;
    }
    cursorTop -= lh;
  }
  return cursorTop;
}

function baseLineHeight(size: number, lineHeight: number): number {
  return size * lineHeight;
}

function wrapPlainText(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const lines: string[] = [];
  const paragraphs = toPdfSafeText(text).split('\n');
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const attempt = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(attempt, size) <= maxW) {
        line = attempt;
        continue;
      }
      if (line) lines.push(line);
      if (font.widthOfTextAtSize(word, size) <= maxW) {
        line = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          if (chunk && font.widthOfTextAtSize(chunk + ch, size) > maxW) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        line = chunk;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/* ------------------------------ Drawing blocks ------------------------------ */

function drawTableRow(
  page: PDFPage,
  cells: string[],
  header: boolean,
  left: number,
  top: number,
  maxW: number,
  baseSize: number,
  fonts: FontSet,
  color: RGB,
  lineHeight: number,
): number {
  const cols = Math.max(1, cells.length);
  const colW = maxW / cols;
  const cellPad = 3;
  const font = pickFont(fonts, 'sans', header, false);
  const size = Math.max(5, baseSize * 0.9);
  const laid = cells.map((cell) =>
    linesFromPlain(cell, font, size, Math.max(12, colW - cellPad * 2)),
  );
  const maxLines = Math.max(1, ...laid.map((lines) => lines.length));
  const rowHeight = maxLines * size * 1.36 + 7;
  const x = left;
  laid.forEach((lines, colIndex) => {
    let cursorTop = top - 3.5;
    for (const line of lines) {
      const baseline = cursorTop - 0.8 * size;
      if (line) page.drawText(line, { x: x + colIndex * colW + cellPad, y: baseline, size, font, color });
      cursorTop -= size * 1.36;
    }
  });
  void lineHeight;
  page.drawLine({
    start: { x, y: top - rowHeight },
    end: { x: x + maxW, y: top - rowHeight },
    thickness: 0.6,
    color: rgb(0.8, 0.78, 0.73),
  });
  return top - rowHeight;
}

function linesFromPlain(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const lines = wrapPlainText(text, font, size, maxW);
  return lines.length > 0 ? lines : [''];
}

function drawRichTextBlock(page: PDFPage, block: TextBlock, pageHeightPt: number, fonts: FontSet): void {
  const group = groupForFont(block.style.fontFamily);
  const baseSize = Math.max(4, block.style.fontSize * PX_TO_PT);
  const baseBold = block.style.fontWeight >= 600;
  const base: BaseTextStyle = {
    group,
    bold: baseBold,
    size: baseSize,
    color: hexToPdfColor(block.style.color),
    lineHeight: block.style.lineHeight,
  };
  const maxW = Math.max(20, block.w * PX_TO_PT);
  const left = block.x * PX_TO_PT;
  let top = pageHeightPt - block.y * PX_TO_PT;
  const paras = parseRichHtml(block.html);
  let drawn = false;
  for (const para of paras) {
    if (para.kind === 'table-row') {
      if (drawn) top -= baseSize * 0.3;
      top = drawTableRow(page, para.cells ?? [], Boolean(para.headerRow), left, top, maxW, baseSize, fonts, base.color, base.lineHeight);
      drawn = true;
      continue;
    }
    const lines = layoutRuns(para.runs, base, fonts, maxW);
    if (lines.length === 0) continue;
    if (drawn) top -= baseSize * 0.35;
    top = drawLaidLines(page, lines, left, top, maxW, block.style.align, block.style.lineHeight);
    drawn = true;
  }
}

/* ------------------------------ Images ------------------------------ */

async function blobFromSrc(src: string): Promise<Blob> {
  if (src.startsWith('data:')) {
    const [header, payload] = src.split(',', 2);
    const mime = /data:([^;]+)/.exec(header)?.[1] ?? 'application/octet-stream';
    if (/;base64/i.test(header)) {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(payload)], { type: mime });
  }
  // Only in-memory blob URLs are local. Never fetch http(s) or other schemes while exporting.
  if (!src.startsWith('blob:')) throw new Error('Only embedded images can be placed in the PDF.');
  const response = await fetch(src);
  if (!response.ok) throw new Error('Image could not be read');
  return response.blob();
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Canvas encoding failed'))), mime);
  });
}

async function embedImage(pdf: PDFDocument, src: string): Promise<PDFImage | null> {
  try {
    const blob = await blobFromSrc(src);
    if (blob.type === 'image/png') return await pdf.embedPng(new Uint8Array(await blob.arrayBuffer()));
    if (blob.type === 'image/jpeg' || blob.type === 'image/jpg') return await pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    // Other browser-supported formats (WebP, GIF, BMP, AVIF) become PNG through a canvas.
    const bitmap = await createImageBitmap(blob);
    const maxDim = 2400;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return null;
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const pngBlob = await canvasToBlob(canvas, 'image/png');
    return await pdf.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
  } catch {
    return null;
  }
}

async function drawBlocks(page: PDFPage, blocks: DocBlock[], pageHeightPt: number, fonts: FontSet, pdf: PDFDocument): Promise<void> {
  for (const block of blocks) {
    if (block.type === 'image') {
      const embedded = await embedImage(pdf, block.src);
      if (!embedded) continue;
      page.drawImage(embedded, {
        x: block.x * PX_TO_PT,
        y: pageHeightPt - (block.y + block.h) * PX_TO_PT,
        width: block.w * PX_TO_PT,
        height: block.h * PX_TO_PT,
      });
    } else {
      drawRichTextBlock(page, block, pageHeightPt, fonts);
    }
  }
}

/* ------------------------------ Annotations ------------------------------ */

function drawHighlight(page: PDFPage, annotation: Extract<DocAnnotation, { type: 'highlight' }>, sx: number, sy: number, pageHeightPt: number): void {
  page.drawRectangle({
    x: annotation.x * sx,
    y: pageHeightPt - (annotation.y + annotation.h) * sy,
    width: Math.max(1, annotation.w * sx),
    height: Math.max(1, annotation.h * sy),
    color: hexToPdfColor(annotation.color, '#ffe066'),
    opacity: Math.min(0.7, Math.max(0.08, annotation.opacity)),
    blendMode: BlendMode.Multiply,
  });
}

function drawStroke(page: PDFPage, annotation: Extract<DocAnnotation, { type: 'draw' }>, sx: number, sy: number, pageHeightPt: number): void {
  const color = hexToPdfColor(annotation.color, '#d34f3f');
  const thickness = Math.max(0.6, annotation.width * ((sx + sy) / 2));
  const points = annotation.points;
  if (points.length === 0) return;
  if (points.length === 1) {
    page.drawCircle({ x: points[0][0] * sx, y: pageHeightPt - points[0][1] * sy, size: thickness / 2, color });
    return;
  }
  for (let i = 1; i < points.length; i += 1) {
    page.drawLine({
      start: { x: points[i - 1][0] * sx, y: pageHeightPt - points[i - 1][1] * sy },
      end: { x: points[i][0] * sx, y: pageHeightPt - points[i][1] * sy },
      thickness,
      color,
      opacity: 0.94,
      lineCap: LineCapStyle.Round,
    });
  }
}

function drawNote(page: PDFPage, annotation: Extract<DocAnnotation, { type: 'note' }>, sx: number, sy: number, pageHeightPt: number, font: PDFFont): void {
  const w = Math.max(24, annotation.w * sx);
  const h = Math.max(18, annotation.h * sy);
  const x = annotation.x * sx;
  const top = pageHeightPt - annotation.y * sy;
  const color = hexToPdfColor(annotation.color, '#f6dc84');
  page.drawRectangle({
    x,
    y: top - h,
    width: w,
    height: h,
    color,
    opacity: 0.98,
    borderColor: rgb(0.25, 0.22, 0.12),
    borderWidth: 0.5,
    borderOpacity: 0.3,
  });
  // Folded corner for a sticky-note feel.
  page.drawRectangle({
    x: x + w - 8,
    y: top - 8,
    width: 8,
    height: 8,
    color: rgb(0, 0, 0),
    opacity: 0.08,
  });
  const size = 8.4;
  const pad = 4.5;
  const textLines = wrapPlainText(annotation.text || 'Note', font, size, Math.max(10, w - pad * 2));
  const lineH = size * 1.32;
  const maxLines = Math.max(1, Math.floor((h - pad * 2) / lineH));
  const ink = rgb(0.18, 0.15, 0.06);
  textLines.slice(0, maxLines).forEach((line, index) => {
    page.drawText(line, { x: x + pad, y: top - pad - size * 0.86 - index * lineH, size, font, color: ink });
  });
}

/* ------------------------------ PDF export ------------------------------ */

export interface PdfExportOptions {
  pages: DocPage[];
  title: string;
  pdfBytes?: Uint8Array;
  annotateOriginal?: boolean;
}

async function exportAnnotatedOriginal(options: PdfExportOptions): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(options.pdfBytes ?? new Uint8Array(), { updateMetadata: false });
  const helvetica = await pdf.embedFont(StandardFonts.Helvetica);
  const pdfPages = pdf.getPages();
  const count = Math.min(pdfPages.length, options.pages.length);
  for (let i = 0; i < count; i += 1) {
    const page = pdfPages[i];
    const data = options.pages[i];
    const ptW = page.getWidth();
    const ptH = page.getHeight();
    const sx = ptW / Math.max(1, data.width);
    const sy = ptH / Math.max(1, data.height);
    drawAnnotations(page, data.annotations, sx, sy, ptH, helvetica);
  }
  return pdf.save();
}

function drawAnnotations(
  page: PDFPage,
  annotations: DocAnnotation[],
  sx: number,
  sy: number,
  pageHeightPt: number,
  font: PDFFont,
): void {
  for (const annotation of annotations) {
    if (annotation.type === 'highlight') drawHighlight(page, annotation, sx, sy, pageHeightPt);
  }
  for (const annotation of annotations) {
    if (annotation.type === 'draw') drawStroke(page, annotation, sx, sy, pageHeightPt);
  }
  for (const annotation of annotations) {
    if (annotation.type === 'note') drawNote(page, annotation, sx, sy, pageHeightPt, font);
  }
}

export async function buildDocPdf(options: PdfExportOptions): Promise<Blob> {
  if (options.annotateOriginal && options.pdfBytes) {
    const bytes = await exportAnnotatedOriginal(options);
    return makeBlob(bytes, 'application/pdf');
  }

  const doc = await PDFDocument.create();
  doc.setTitle(options.title || 'DocForge document');
  doc.setCreator('LocalConvert Studio · DocForge');
  doc.setProducer('LocalConvert Studio');
  doc.setCreationDate(new Date());
  doc.setModificationDate(new Date());
  const fonts = await embedFonts(doc);
  const helvetica = fonts.sans.regular;

  for (const pageData of options.pages) {
    const w = Math.max(120, pageData.width * PX_TO_PT);
    const h = Math.max(120, pageData.height * PX_TO_PT);
    const page = doc.addPage([w, h]);
    // Highlights sit under the rebuilt content so text stays crisp on top.
    for (const annotation of pageData.annotations) {
      if (annotation.type === 'highlight') drawHighlight(page, annotation, PX_TO_PT, PX_TO_PT, h);
    }
    await drawBlocks(page, pageData.blocks, h, fonts, doc);
    for (const annotation of pageData.annotations) {
      if (annotation.type === 'draw') drawStroke(page, annotation, PX_TO_PT, PX_TO_PT, h);
      if (annotation.type === 'note') drawNote(page, annotation, PX_TO_PT, PX_TO_PT, h, helvetica);
    }
  }
  const bytes = await doc.save({ useObjectStreams: true });
  return makeBlob(bytes, 'application/pdf');
}

/* ------------------------------ HTML export ------------------------------ */

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('File could not be read'));
    reader.readAsDataURL(blob);
  });
}

function annotationsToHtml(annotations: DocAnnotation[], width: number, height: number): string {
  const parts: string[] = [];
  for (const annotation of annotations) {
    if (annotation.type === 'highlight') {
      parts.push(
        `<div class="df-hl" style="left:${annotation.x}px;top:${annotation.y}px;width:${annotation.w}px;height:${annotation.h}px;background:${annotation.color};opacity:${annotation.opacity};"></div>`,
      );
    }
  }
  for (const annotation of annotations) {
    if (annotation.type === 'note') {
      parts.push(
        `<div class="df-note" style="left:${annotation.x}px;top:${annotation.y}px;width:${annotation.w}px;height:${annotation.h}px;background:${annotation.color};">${escapeHtml(annotation.text || 'Note').replace(/\n/g, '<br>')}</div>`,
      );
    }
  }
  const strokes = annotations.filter((a): a is Extract<DocAnnotation, { type: 'draw' }> => a.type === 'draw' && a.points.length > 0);
  if (strokes.length > 0) {
    const polylines = strokes
      .map((stroke) => {
        const points = stroke.points.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
        const dot = stroke.points.length === 1 ? `<circle cx="${stroke.points[0][0]}" cy="${stroke.points[0][1]}" r="${stroke.width / 2}" fill="${stroke.color}" />` : '';
        return `<polyline points="${points}" fill="none" stroke="${stroke.color}" stroke-width="${stroke.width}" stroke-linecap="round" stroke-linejoin="round" opacity="0.94" />${dot}`;
      })
      .join('');
    parts.push(`<svg class="df-draw" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${polylines}</svg>`);
  }
  return parts.join('');
}

export interface HtmlExportOptions {
  pages: DocPage[];
  title: string;
  annotateOriginal?: boolean;
}

export async function buildDocHtml(options: HtmlExportOptions): Promise<Blob> {
  const imageCache = new Map<string, string>();
  const toDataUrl = async (src: string): Promise<string> => {
    if (src.startsWith('data:')) return src;
    const cached = imageCache.get(src);
    if (cached) return cached;
    try {
      const data = await blobToDataUrl(await blobFromSrc(src));
      imageCache.set(src, data);
      return data;
    } catch {
      return '';
    }
  };

  const sections: string[] = [];
  for (const page of options.pages) {
    const pieces: string[] = [];
    if (options.annotateOriginal) {
      if (page.sourceImage) pieces.push(`<img class="df-bg" src="${page.sourceImage}" alt="" draggable="false">`);
    } else {
      for (const block of page.blocks) {
        if (block.type === 'image') {
          const src = await toDataUrl(block.src);
          if (!src) continue;
          pieces.push(
            `<img class="df-img" src="${src}" alt="${escapeHtml(block.alt ?? '')}" style="left:${block.x}px;top:${block.y}px;width:${block.w}px;height:${block.h}px;">`,
          );
        } else {
          const style = block.style;
          pieces.push(
            `<div class="df-text" style="left:${block.x}px;top:${block.y}px;width:${block.w}px;font-family:${fontCss(style.fontFamily)};font-size:${style.fontSize}px;font-weight:${style.fontWeight};line-height:${style.lineHeight};color:${style.color};text-align:${style.align};">${sanitizeEditorHtml(block.html)}</div>`,
          );
        }
      }
    }
    pieces.push(annotationsToHtml(page.annotations, page.width, page.height));
    sections.push(
      `<section class="df-page" style="width:${page.width}px;height:${page.height}px;">${pieces.join('')}</section>`,
    );
  }

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.title)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 28px 12px 48px; background: #e9e6dd; font-family: 'Manrope', 'Segoe UI', Arial, sans-serif; }
  .df-page { position: relative; overflow: hidden; margin: 0 auto 24px; background: #fffdf9; box-shadow: 0 10px 34px rgba(25, 30, 24, 0.16); }
  .df-bg, .df-img { position: absolute; display: block; object-fit: fill; }
  .df-bg { inset: 0; width: 100%; height: 100%; }
  .df-text { position: absolute; white-space: normal; overflow-wrap: break-word; }
  .df-text p { margin: 0 0 0.62em; }
  .df-text > :last-child { margin-bottom: 0; }
  .df-text h1, .df-text h2, .df-text h3, .df-text h4 { margin: 0.2em 0 0.45em; line-height: 1.18; }
  .df-text h1 { font-size: 1.8em; } .df-text h2 { font-size: 1.45em; } .df-text h3 { font-size: 1.2em; } .df-text h4 { font-size: 1.06em; }
  .df-text ul, .df-text ol { margin: 0.2em 0 0.7em; padding-left: 1.4em; }
  .df-text li { margin: 0.22em 0; }
  .df-text a { color: #1b5da8; }
  .df-text blockquote { margin: 0.45em 0 0.7em; padding: 2px 0 2px 14px; border-left: 3px solid #d5cdbb; color: #46524e; font-family: Georgia, 'Times New Roman', serif; }
  .df-text pre { margin: 0.4em 0 0.8em; padding: 11px 13px; border-radius: 8px; background: #f3efe5; white-space: pre-wrap; overflow-wrap: anywhere; font-family: 'Courier New', Courier, monospace; font-size: 0.88em; }
  .df-text code { font-family: 'Courier New', Courier, monospace; font-size: 0.9em; }
  .df-text table { width: 100%; margin: 0.4em 0 0.8em; border-collapse: collapse; font-size: 0.88em; }
  .df-text th, .df-text td { border: 1px solid #d8d2c3; padding: 5px 7px; text-align: left; vertical-align: top; }
  .df-text th { background: #f3efe5; font-weight: 700; }
  .df-text img { max-width: 100%; height: auto; }
  .df-hl { position: absolute; border-radius: 2px; mix-blend-mode: multiply; pointer-events: none; }
  .df-note { position: absolute; overflow: hidden; padding: 8px 10px; border: 1px solid rgba(45, 38, 20, 0.22); border-radius: 3px; color: #2b2410; font-size: 12px; line-height: 1.42; white-space: pre-wrap; overflow-wrap: anywhere; box-shadow: 0 3px 10px rgba(30, 25, 10, 0.2); }
  .df-draw { position: absolute; left: 0; top: 0; pointer-events: none; overflow: visible; }
  @media print {
    @page { margin: 0; }
    body { padding: 0; background: #fff; }
    .df-page { margin: 0; box-shadow: none; break-after: page; page-break-after: always; }
  }
</style>
</head>
<body>
${sections.join('\n')}
</body>
</html>`;
  return makeBlob(html, 'text/html');
}

/** Width estimate used only for tests and sanity checks. */
export function pageSizePt(page: Pick<DocPage, 'width' | 'height'>): { width: number; height: number } {
  return { width: page.width * PX_TO_PT, height: page.height * PX_TO_PT };
}
