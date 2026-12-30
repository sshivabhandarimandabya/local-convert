import {
  docxToHtml,
  escapeHtml,
  markdownToHtml,
  sanitizeEditorHtml,
} from '../../lib/documents';
import { clamp, extOf, uid } from '../../lib/files';
import {
  getPageTextItems,
  openPdf,
  renderPdfPageDataUrl,
  type PdfTextItem,
} from '../../lib/pdf';
import { readSpreadsheet } from '../../lib/spreadsheet';
import {
  DEFAULT_TEXT_STYLE,
  FLOW_MARGIN,
  FLOW_PAGE_HEIGHT,
  PAGE_WIDTH,
  fontCss,
  type DocBlock,
  type DocModel,
  type DocPage,
  type FontId,
  type PdfEditMode,
  type FontWeight,
  type ImageBlock,
  type TextBlock,
  type TextStyle,
} from './docTypes';

/* ------------------------------ Shared helpers ------------------------------ */

export function createBlankPage(height = FLOW_PAGE_HEIGHT, width = PAGE_WIDTH): DocPage {
  return { id: uid('pg'), width, height, baseHeight: height, blocks: [], annotations: [] };
}

export function ellipsisText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
}

async function waitForFonts() {
  try {
    if (document.fonts?.ready) await document.fonts.ready;
  } catch {
    // Font loading is best-effort; measurements still work with fallbacks.
  }
}

interface FlowPiece {
  kind: 'text' | 'image';
  html?: string;
  style?: TextStyle;
  src?: string;
  width?: number;
  height?: number;
  alt?: string;
  marginTop: number;
  marginBottom: number;
}

interface FlowPageStyleDef {
  style: TextStyle;
  marginTop: number;
  marginBottom: number;
}

function flowStyle(tag: string): FlowPageStyleDef {
  const base = { ...DEFAULT_TEXT_STYLE };
  switch (tag) {
    case 'H1':
      return {
        style: { ...base, fontFamily: 'bricolage', fontSize: 33, fontWeight: 700, lineHeight: 1.12, color: '#15201d' },
        marginTop: 4,
        marginBottom: 12,
      };
    case 'H2':
      return {
        style: { ...base, fontFamily: 'bricolage', fontSize: 25, fontWeight: 700, lineHeight: 1.18, color: '#15201d' },
        marginTop: 16,
        marginBottom: 10,
      };
    case 'H3':
      return {
        style: { ...base, fontFamily: 'bricolage', fontSize: 20, fontWeight: 600, lineHeight: 1.22, color: '#15201d' },
        marginTop: 14,
        marginBottom: 8,
      };
    case 'H4':
      return {
        style: { ...base, fontFamily: 'bricolage', fontSize: 17, fontWeight: 600, lineHeight: 1.25, color: '#15201d' },
        marginTop: 10,
        marginBottom: 6,
      };
    case 'UL':
    case 'OL':
      return {
        style: { ...base, fontSize: 15, lineHeight: 1.55 },
        marginTop: 2,
        marginBottom: 12,
      };
    case 'BLOCKQUOTE':
      return {
        style: { ...base, fontFamily: 'georgia', fontSize: 15, lineHeight: 1.55, color: '#46524e' },
        marginTop: 6,
        marginBottom: 12,
      };
    case 'TABLE':
      return {
        style: { ...base, fontSize: 13, lineHeight: 1.42 },
        marginTop: 6,
        marginBottom: 14,
      };
    case 'PRE':
      return {
        style: { ...base, fontFamily: 'courier', fontSize: 12.5, lineHeight: 1.5 },
        marginTop: 6,
        marginBottom: 14,
      };
    default:
      return {
        style: { ...base, fontSize: 15, lineHeight: 1.55 },
        marginTop: 0,
        marginBottom: 10,
      };
  }
}

/** Measures a flow block using the real bundled fonts and page CSS. */
export function measureTextHeight(html: string, style: TextStyle, width: number): number {
  if (typeof document === 'undefined') return style.fontSize * style.lineHeight;
  const outer = document.createElement('div');
  outer.className = 'doc-page';
  outer.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;visibility:hidden;pointer-events:none;background:#fff;`;
  const inner = document.createElement('div');
  inner.className = 'doc-block';
  inner.style.cssText = `display:flow-root;width:${width}px;font-family:${fontCss(style.fontFamily)};font-size:${style.fontSize}px;font-weight:${style.fontWeight};line-height:${style.lineHeight};color:${style.color};text-align:${style.align};letter-spacing:normal;`;
  inner.innerHTML = html;
  outer.appendChild(inner);
  document.body.appendChild(outer);
  const minHeight = style.fontSize * style.lineHeight;
  const height = Math.max(1, Math.ceil(inner.getBoundingClientRect().height), minHeight);
  outer.remove();
  return height;
}

/**
 * Recomputes page heights from real block measurements.
 * In "annotate original" mode pages keep their original PDF proportions.
 */
export function syncPagesHeights(pages: DocPage[], pdfMode: PdfEditMode, onlyIndex?: number): void {
  pages.forEach((page, index) => {
    if (onlyIndex !== undefined && index !== onlyIndex) return;
    const base = page.baseHeight ?? page.height;
    if (pdfMode === 'annotate') {
      page.height = base;
      return;
    }
    let bottom = 0;
    for (const block of page.blocks) {
      if (block.type === 'image') {
        bottom = Math.max(bottom, block.y + block.h);
      } else {
        const h = measureTextHeight(block.html, block.style, block.w);
        bottom = Math.max(bottom, block.y + (block.html.trim() ? h : Math.max(h, block.style.fontSize * block.style.lineHeight)));
      }
    }
    for (const annotation of page.annotations) {
      if (annotation.type === 'highlight' || annotation.type === 'note') bottom = Math.max(bottom, annotation.y + annotation.h);
      else for (const point of annotation.points) bottom = Math.max(bottom, point[1]);
    }
    page.height = bottom > base + 1 ? Math.max(base, Math.ceil(bottom + 48)) : base;
  });
}

function loadImageDimensions(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth || image.width, height: image.naturalHeight || image.height });
    image.onerror = () => reject(new Error('Image failed to load'));
    image.src = src;
  });
}

/* ------------------------------ HTML -> flow pieces ------------------------------ */

async function piecesFromHtml(html: string): Promise<FlowPiece[]> {
  const pieces: FlowPiece[] = [];
  const doc = new DOMParser().parseFromString(`<body>${sanitizeEditorHtml(html)}</body>`, 'text/html');

  const textPiece = (content: string, def: FlowPageStyleDef, mt = def.marginTop, mb = def.marginBottom): FlowPiece => ({
    kind: 'text',
    html: content,
    style: { ...def.style },
    marginTop: mt,
    marginBottom: mb,
  });

  const addImage = async (img: Element) => {
    const rawSrc = img.getAttribute('src') ?? '';
    if (!rawSrc.startsWith('data:') && !rawSrc.startsWith('blob:')) {
      pieces.push(
        textPiece(
          `<p><em>Remote image skipped for privacy: ${escapeHtml(rawSrc.slice(0, 120))}</em></p>`,
          flowStyle('P'),
          6,
          8,
        ),
      );
      return;
    }
    try {
      const dims = await loadImageDimensions(rawSrc);
      const maxW = PAGE_WIDTH - FLOW_MARGIN * 2;
      let width = Math.min(maxW, Math.max(160, dims.width));
      let height = Math.round((width * dims.height) / Math.max(1, dims.width));
      if (height > 1100) {
        height = 1100;
        width = Math.round((height * dims.width) / Math.max(1, dims.height));
      }
      pieces.push({
        kind: 'image',
        src: rawSrc,
        width,
        height,
        alt: img.getAttribute('alt') ?? '',
        marginTop: 8,
        marginBottom: 12,
      });
    } catch {
      pieces.push(textPiece('<p><em>An embedded image could not be loaded.</em></p>', flowStyle('P'), 6, 8));
    }
  };

  const handleElement = async (el: HTMLElement) => {
    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return;
    if (tag === 'IMG') {
      await addImage(el);
      return;
    }
    if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
      const text = (el.textContent ?? '').trim();
      const imgs = Array.from(el.querySelectorAll('img'));
      if (imgs.length && !text) {
        for (const img of imgs) await addImage(img);
        return;
      }
      const def = flowStyle(tag);
      pieces.push(textPiece(sanitizeEditorHtml(el.innerHTML), def));
      return;
    }
    if (tag === 'P') {
      const text = (el.textContent ?? '').trim();
      const imgs = Array.from(el.querySelectorAll('img'));
      if (imgs.length && !text) {
        for (const img of imgs) await addImage(img);
        return;
      }
      const def = flowStyle('P');
      pieces.push(textPiece(sanitizeEditorHtml(el.innerHTML), def));
      return;
    }
    if (tag === 'UL' || tag === 'OL' || tag === 'TABLE' || tag === 'PRE' || tag === 'BLOCKQUOTE') {
      const def = flowStyle(tag);
      pieces.push(textPiece(sanitizeEditorHtml(el.outerHTML), def));
      return;
    }
    if (tag === 'HR') {
      pieces.push(textPiece('<p style="border-top:1px solid #d8d2c4;height:1px;margin:8px 0;"></p>', flowStyle('P'), 8, 10));
      return;
    }
    if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'MAIN' || tag === 'HEADER' || tag === 'FOOTER' || tag === 'FIGURE' || tag === 'FIGCAPTION' || tag === 'BODY') {
      const blockChildren = Array.from(el.children).some((child) =>
        ['P', 'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'TABLE', 'PRE', 'BLOCKQUOTE', 'DIV', 'SECTION', 'ARTICLE', 'IMG', 'FIGURE', 'HR'].includes(child.tagName),
      );
      if (blockChildren || tag === 'BODY') {
        for (const child of Array.from(el.childNodes)) {
          if (child.nodeType === Node.TEXT_NODE) {
            const text = (child.textContent ?? '').trim();
            if (text) pieces.push(textPiece(`<p>${escapeHtml(text)}</p>`, flowStyle('P')));
          } else if (child.nodeType === Node.ELEMENT_NODE) {
            await handleElement(child as HTMLElement);
          }
        }
        return;
      }
      if ((el.textContent ?? '').trim()) {
        pieces.push(textPiece(sanitizeEditorHtml(el.innerHTML), flowStyle('P')));
      }
      return;
    }
    if ((el.textContent ?? '').trim()) {
      pieces.push(textPiece(sanitizeEditorHtml(el.innerHTML), flowStyle('P')));
    }
  };

  for (const child of Array.from(doc.body.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = (child.textContent ?? '').trim();
      if (text) pieces.push(textPiece(`<p>${escapeHtml(text)}</p>`, flowStyle('P')));
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      await handleElement(child as HTMLElement);
    }
  }
  return pieces;
}

async function buildFlowPages(pieces: FlowPiece[]): Promise<DocPage[]> {
  await waitForFonts();
  const contentW = PAGE_WIDTH - FLOW_MARGIN * 2;
  const maxY = FLOW_PAGE_HEIGHT - FLOW_MARGIN;
  const pages: DocPage[] = [];
  let page = createBlankPage();
  let y = FLOW_MARGIN;
  let maxBottom = 0;

  const finishPage = () => {
    if (page.blocks.length === 0 && pages.length > 0) return;
    page.height = Math.max(FLOW_PAGE_HEIGHT, Math.min(4000, Math.ceil(maxBottom + 56)));
    page.baseHeight = page.height;
  };

  for (const piece of pieces) {
    const html = piece.kind === 'text' ? sanitizeEditorHtml(piece.html ?? '') : '';
    const style = piece.style ?? { ...DEFAULT_TEXT_STYLE };
    const height = piece.kind === 'text' ? measureTextHeight(html, style, contentW) : Math.max(20, piece.height ?? 200);
    const mt = y === FLOW_MARGIN ? 0 : piece.marginTop;
    if (y > FLOW_MARGIN && y + mt + height > maxY) {
      finishPage();
      pages.push(page);
      page = createBlankPage();
      y = FLOW_MARGIN;
      maxBottom = 0;
    }
    const top = y + (y === FLOW_MARGIN ? 0 : mt);
    if (piece.kind === 'text') {
      const block: TextBlock = {
        id: uid('bl'),
        type: 'text',
        html,
        x: FLOW_MARGIN,
        y: top,
        w: contentW,
        style,
      };
      page.blocks.push(block);
    } else {
      const width = Math.min(contentW, Math.max(80, piece.width ?? 400));
      const x = Math.round((PAGE_WIDTH - width) / 2);
      const block: ImageBlock = {
        id: uid('bl'),
        type: 'image',
        src: piece.src ?? '',
        alt: piece.alt,
        x,
        y: top,
        w: width,
        h: height,
      };
      page.blocks.push(block);
    }
    const bottom = top + height;
    maxBottom = Math.max(maxBottom, bottom);
    y = bottom + piece.marginBottom;
  }
  finishPage();
  if (page.blocks.length > 0 || pages.length === 0) pages.push(page);
  return pages;
}

/* ------------------------------ PDF -> editable blocks ------------------------------ */

const PDF_FONT_MIN = 6;

function familyForPdfFont(fontName: string, isHeading: boolean): FontId {
  if (/courier|mono|consol|typewriter/i.test(fontName)) return 'courier';
  if (isHeading) return 'bricolage';
  if (/times|serif|georgia|garamond|roman|palatino|cambria|book/i.test(fontName) && !/sans/i.test(fontName)) return 'georgia';
  return 'manrope';
}

function isBoldFont(fontName: string): boolean {
  return /bold|black|heavy|demi|semibold|-bd|,bold/i.test(fontName);
}

interface RawPdfPiece {
  x: number;
  right: number;
  baseline: number;
  fs: number;
  text: string;
  fontName: string;
}

interface RawPdfLine {
  center: number;
  baseline: number;
  fs: number;
  items: RawPdfPiece[];
  minX: number;
  maxRight: number;
}

interface BuiltLine {
  text: string;
  x: number;
  right: number;
  top: number;
  bottom: number;
  baseline: number;
  fs: number;
  fontName: string;
}

function blocksFromPdfItems(
  items: PdfTextItem[],
  ratio: number,
  viewportHeight: number,
  baseHeight: number,
): { blocks: DocBlock[]; pageHeight: number } {
  const pieces: RawPdfPiece[] = [];
  for (const item of items) {
    const text = item.str.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const t = item.transform;
    let fs = Math.hypot(t[0], t[1]) * ratio;
    if (!Number.isFinite(fs) || fs <= 0) fs = Math.abs(t[3] || item.height || 12) * ratio;
    fs = clamp(fs, PDF_FONT_MIN, 88);
    const x = t[4] * ratio;
    if (x < -80 || x > PAGE_WIDTH + 40) continue;
    const baseline = (viewportHeight - t[5]) * ratio;
    if (baseline < -40 || baseline > baseHeight + 80) continue;
    const rawWidth = Number.isFinite(item.width) ? item.width * ratio : 0;
    const right = x + Math.max(rawWidth, text.length * fs * 0.42);
    pieces.push({ x, right, baseline, fs, text, fontName: item.fontName ?? '' });
  }
  if (pieces.length === 0) return { blocks: [], pageHeight: baseHeight };

  const sorted = [...pieces].sort((a, b) => {
    const ca = a.baseline - a.fs * 0.3;
    const cb = b.baseline - b.fs * 0.3;
    return Math.abs(ca - cb) > 0.01 ? ca - cb : a.x - b.x;
  });

  const rawLines: RawPdfLine[] = [];
  for (const piece of sorted) {
    const center = piece.baseline - piece.fs * 0.3;
    let found: RawPdfLine | null = null;
    for (let i = rawLines.length - 1; i >= Math.max(0, rawLines.length - 5); i -= 1) {
      const line = rawLines[i];
      const tolerance = Math.max(2.4, Math.min(piece.fs, line.fs) * 0.36);
      if (Math.abs(line.center - center) <= tolerance) {
        found = line;
        break;
      }
      if (center - line.center > 10) break;
    }
    if (found) {
      found.items.push(piece);
      found.fs = Math.max(found.fs, piece.fs);
      found.minX = Math.min(found.minX, piece.x);
      found.maxRight = Math.max(found.maxRight, piece.right);
    } else {
      rawLines.push({
        center,
        baseline: piece.baseline,
        fs: piece.fs,
        items: [piece],
        minX: piece.x,
        maxRight: piece.right,
      });
    }
  }

  const lines: BuiltLine[] = rawLines.map((line) => {
    const itemsSorted = [...line.items].sort((a, b) => a.x - b.x);
    let text = '';
    let prevRight: number | null = null;
    for (const item of itemsSorted) {
      if (!text) {
        text = item.text;
      } else {
        const gap = item.x - (prevRight ?? item.x);
        if (gap > item.fs * 0.16 && !text.endsWith(' ') && !item.text.startsWith(' ')) text += ' ';
        text += item.text;
      }
      prevRight = item.right;
    }
    text = text.replace(/\s+/g, ' ').trim();
    const dominant = itemsSorted.reduce((best, item) => (item.text.length > best.text.length ? item : best), itemsSorted[0]);
    const fs = dominant.fs;
    const baseline = dominant.baseline;
    const top = baseline - fs * 0.82;
    const bottom = baseline + fs * 0.24;
    const minX = line.minX;
    const maxRight = line.maxRight;
    return { text, x: minX, right: maxRight, top, bottom, baseline, fs, fontName: dominant.fontName };
  });

  lines.sort((a, b) => a.top - b.top || a.x - b.x);
  const nonzeroSizes = pieces.map((p) => p.fs).sort((a, b) => a - b);
  const medianFs = nonzeroSizes[Math.floor(nonzeroSizes.length / 2)] || 12;

  interface Accumulator {
    x: number;
    maxRight: number;
    fs: number;
    fontName: string;
    family: FontId;
    weight: FontWeight;
    top: number;
    lastBottom: number;
    texts: string[];
  }
  const blocks: DocBlock[] = [];
  let current: Accumulator | null = null;

  const flush = () => {
    if (!current) return;
    const isHeading = current.fs >= medianFs * 1.3;
    const x = clamp(Math.round(current.x), 14, PAGE_WIDTH - 80);
    const width = clamp(Math.round(current.maxRight - current.x + 16), 48, PAGE_WIDTH - x - 10);
    const style: TextStyle = {
      fontFamily: current.family,
      fontSize: Math.round(current.fs * 2) / 2,
      color: isHeading ? '#15201d' : '#1e2926',
      align: 'left',
      fontWeight: current.weight,
      lineHeight: isHeading ? 1.16 : 1.36,
    };
    blocks.push({
      id: uid('bl'),
      type: 'text',
      html: current.texts.map((line) => escapeHtml(line)).join('<br>'),
      x,
      y: Math.round(current.top * 10) / 10,
      w: width,
      style,
    });
    current = null;
  };

  for (const line of lines) {
    if (!line.text) continue;
    const isHeading = line.fs >= medianFs * 1.3;
    const bold = isBoldFont(line.fontName) || isHeading;
    const weight: FontWeight = bold ? 700 : 400;
    const family = familyForPdfFont(line.fontName, isHeading);
    if (current) {
      const gap = line.top - current.lastBottom;
      const sameSize = Math.abs(line.fs - current.fs) <= Math.max(1.6, current.fs * 0.14);
      const sameLeft = Math.abs(line.x - current.x) <= Math.max(18, current.fs * 1.6);
      const sameStyle = current.family === family && current.weight === weight;
      const overlap = line.x < current.maxRight + 28 && line.right > current.x - 16;
      const maxGap = Math.max(current.fs, line.fs) * 0.72;
      if (sameSize && sameLeft && sameStyle && overlap && gap >= -current.fs * 0.4 && gap <= maxGap) {
        current.texts.push(line.text);
        current.maxRight = Math.max(current.maxRight, line.right);
        current.lastBottom = Math.max(current.lastBottom, line.bottom);
        continue;
      }
      flush();
    }
    current = {
      x: line.x,
      maxRight: line.right,
      fs: line.fs,
      fontName: line.fontName,
      family,
      weight,
      top: line.top,
      lastBottom: line.bottom,
      texts: [line.text],
    };
  }
  flush();

  let pageHeight = baseHeight;
  for (const block of blocks) {
    if (block.type === 'text') {
      const lines = block.html.split('<br>').length;
      const estimated = block.y + lines * block.style.fontSize * block.style.lineHeight + 12;
      pageHeight = Math.max(pageHeight, Math.min(2600, Math.ceil(estimated)));
    }
  }
  return { blocks, pageHeight };
}

async function loadPdfDoc(file: File, onProgress?: (pct: number) => void): Promise<DocModel> {
  const pdfBytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await openPdf(file);
  try {
    const pages: DocPage[] = [];
    let totalBlocks = 0;
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
      onProgress?.(Math.round(((pageNo - 1) / pdf.numPages) * 86));
      const page = await pdf.getPage(pageNo);
      const viewport = page.getViewport({ scale: 1 });
      const ratio = PAGE_WIDTH / viewport.width;
      const cssHeight = Math.max(160, Math.round(viewport.height * ratio));
      const items = await getPageTextItems(page);
      page.cleanup();
      const { blocks } = blocksFromPdfItems(items, ratio, viewport.height, cssHeight);
      const rendered = await renderPdfPageDataUrl(pdf, pageNo, 880, 'image/jpeg', 0.84);
      totalBlocks += blocks.length;
      pages.push({
        id: uid('pg'),
        width: PAGE_WIDTH,
        height: cssHeight,
        baseHeight: cssHeight,
        blocks,
        annotations: [],
        sourceImage: rendered.dataUrl,
      });
    }
    onProgress?.(96);
    return {
      sourceKind: 'pdf',
      sourceName: file.name,
      pages,
      pdfBytes,
      pdfMode: totalBlocks >= 3 ? 'edit' : 'annotate',
    };
  } finally {
    await pdf.loadingTask.destroy().catch(() => undefined);
  }
}

/* ------------------------------ DOCX / text / image ------------------------------ */

async function flowDocFromHtml(
  sourceKind: DocModel['sourceKind'],
  sourceName: string,
  html: string,
  onProgress?: (pct: number) => void,
): Promise<DocModel> {
  onProgress?.(18);
  const pieces = await piecesFromHtml(html);
  onProgress?.(44);
  if (pieces.length === 0) {
    pieces.push({ kind: 'text', html: '<br>', style: { ...DEFAULT_TEXT_STYLE }, marginTop: 0, marginBottom: 10 });
  }
  const pages = await buildFlowPages(pieces);
  onProgress?.(92);
  return { sourceKind, sourceName, pages };
}

async function loadDocxDoc(file: File, onProgress?: (pct: number) => void): Promise<DocModel> {
  onProgress?.(8);
  const html = await docxToHtml(file);
  return flowDocFromHtml('docx', file.name, html, onProgress);
}

async function loadTextDoc(file: File, ext: string, onProgress?: (pct: number) => void): Promise<DocModel> {
  onProgress?.(10);
  const raw = await file.text();
  if (ext === 'md' || ext === 'markdown') {
    const html = markdownToHtml(raw);
    return flowDocFromHtml('markdown', file.name, html, onProgress);
  }
  if (ext === 'html' || ext === 'htm') {
    const parsed = new DOMParser().parseFromString(raw, 'text/html');
    const bodyHtml = sanitizeEditorHtml(parsed.body.innerHTML || raw);
    return flowDocFromHtml('html', file.name, bodyHtml, onProgress);
  }
  const pieces: FlowPiece[] = [];
  const def = flowStyle('P');
  const paragraphs = raw.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const para of paragraphs) {
    const trimmed = para.replace(/^\n+|\n+$/g, '');
    if (!trimmed.trim()) continue;
    pieces.push({
      kind: 'text',
      html: `<p>${escapeHtml(trimmed).replace(/\n/g, '<br>')}</p>`,
      style: { ...def.style },
      marginTop: 0,
      marginBottom: 10,
    });
  }
  if (pieces.length === 0) {
    pieces.push({ kind: 'text', html: '<br>', style: { ...def.style }, marginTop: 0, marginBottom: 10 });
  }
  const pages = await buildFlowPages(pieces);
  onProgress?.(92);
  return { sourceKind: 'text', sourceName: file.name, pages };
}

async function loadImageDoc(file: File, onProgress?: (pct: number) => void): Promise<DocModel> {
  onProgress?.(20);
  let width = 720;
  let height = 960;
  try {
    const bitmap = await createImageBitmap(file);
    width = bitmap.width;
    height = bitmap.height;
    bitmap.close();
  } catch {
    throw new Error('This image could not be decoded. Try PNG, JPG, WebP, GIF, BMP, or AVIF.');
  }
  const pageHeight = Math.max(180, Math.round((PAGE_WIDTH * height) / Math.max(1, width)));
  const src = URL.createObjectURL(file);
  const page: DocPage = {
    id: uid('pg'),
    width: PAGE_WIDTH,
    height: pageHeight,
    baseHeight: pageHeight,
    blocks: [
      {
        id: uid('bl'),
        type: 'image',
        src,
        alt: file.name,
        x: 0,
        y: 0,
        w: PAGE_WIDTH,
        h: pageHeight,
      },
    ],
    annotations: [],
  };
  onProgress?.(90);
  return { sourceKind: 'image', sourceName: file.name, pages: [page] };
}

/* ------------------------------ Public loader ------------------------------ */

export async function loadDocForgeFile(file: File, onProgress?: (pct: number) => void): Promise<DocModel> {
  const ext = extOf(file.name);
  if (ext === 'pdf') return loadPdfDoc(file, onProgress);
  if (ext === 'docx') return loadDocxDoc(file, onProgress);
  if (ext === 'csv' || ext === 'tsv' || ext === 'xlsx') {
    onProgress?.(25);
    const { rows, sheetName } = await readSpreadsheet(file);
    onProgress?.(92);
    return {
      sourceKind: 'spreadsheet',
      sourceName: file.name,
      pages: [],
      spreadsheet: { rows, sheetName },
    };
  }
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'].includes(ext)) {
    return loadImageDoc(file, onProgress);
  }
  if (ext === 'md' || ext === 'markdown' || ext === 'html' || ext === 'htm' || ext === 'txt') {
    return loadTextDoc(file, ext, onProgress);
  }
  throw new Error('DocForge opens PDF, DOCX, CSV, TSV, XLSX, Markdown, HTML, TXT, and images. Convert other types in Universal Morph first.');
}

/** Builds a small sample document without touching the network. */
export async function loadSampleDocument(): Promise<DocModel> {
  const sampleMarkdown = `# Studio notes

A short working document for trying **DocForge**. Everything you change here stays in this tab.

## What you can do

- Select any text block and edit it directly.
- Drag the handle above a block to move it on the page.
- Change the font, size, weight, and alignment in the inspector.
- Pick **Highlight**, **Note**, or **Draw** to mark up the page.
- Add another text block, image, or blank page from the toolbar.

> Tip: Switch between **Rebuild text** and **Annotate original** on PDFs. The first rebuilds editable text; the second keeps the original page and adds your marks on top.

## A small table

| Stage | What happens | Where it runs |
| --- | --- | --- |
| Load | Text and layout become editable blocks | This browser tab |
| Edit | You move, restyle, and annotate | This browser tab |
| Export | A fresh PDF or HTML file is built | This browser tab |

When you are ready, choose **Export PDF** in the top right.`;
  const html = markdownToHtml(sampleMarkdown);
  return flowDocFromHtml('markdown', 'DocForge-sample.md', html);
}

