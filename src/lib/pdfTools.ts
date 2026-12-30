import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import {
  clamp,
  extOf,
  formatBytes,
  hexToRgb,
  parsePageRanges,
  pageRangesToGroups,
  stripExt,
} from './files';
import { canvasToBlob, extractPdfText, openPdf, renderPdfPage } from './pdf';
import { createZip } from './archive';
import type { WatermarkLayer, WatermarkPosition } from './imageOps';
import type { OutputFile } from '../types';

export type CompressMode = 'small' | 'balanced' | 'lossless';

export const COMPRESS_PRESETS: Record<
  Exclude<CompressMode, 'lossless'>,
  { dpi: number; quality: number; label: string }
> = {
  small: { dpi: 100, quality: 0.56, label: 'Small size' },
  balanced: { dpi: 144, quality: 0.8, label: 'Balanced' },
};

function pdfOut(name: string, bytes: Uint8Array): OutputFile {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return {
    name,
    mime: 'application/pdf',
    blob: new Blob([copy.buffer], { type: 'application/pdf' }),
  };
}

async function savePdf(doc: PDFDocument): Promise<Uint8Array> {
  return doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
}

export async function pdfPageCount(file: Blob): Promise<number> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  return doc.getPageCount();
}

/* ------------------------------ Merge / pages ------------------------------ */

export interface PageRef {
  fileIndex: number;
  pageIndex: number; // zero-based
}

export async function mergePdfs(files: File[], order: PageRef[], report?: (pct: number) => void): Promise<Uint8Array> {
  if (files.length < 2 && order.length < 1) throw new Error('Add at least two PDFs to merge.');
  const out = await PDFDocument.create();
  const sources = new Map<number, PDFDocument>();
  let done = 0;
  for (const ref of order) {
    let source = sources.get(ref.fileIndex);
    if (!source) {
      const file = files[ref.fileIndex];
      if (!file) throw new Error('A source PDF is missing from the page list.');
      source = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
      sources.set(ref.fileIndex, source);
    }
    if (ref.pageIndex < 0 || ref.pageIndex >= source.getPageCount()) {
      throw new Error('The page list refers to a page that does not exist. Reload the files and try again.');
    }
    const [copied] = await out.copyPages(source, [ref.pageIndex]);
    out.addPage(copied);
    done += 1;
    report?.(Math.round((done / Math.max(1, order.length)) * 94));
  }
  if (out.getPageCount() === 0) throw new Error('There are no pages to merge.');
  out.setCreator('LocalConvert Studio');
  return savePdf(out);
}

export async function splitPdf(
  file: File,
  options: { splitMode: 'each' | 'chunks' | 'ranges'; chunkSize: number; ranges: string },
  report?: (pct: number) => void,
): Promise<OutputFile> {
  const source = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  const count = source.getPageCount();
  const base = stripExt(file.name);
  const groups: { pages: number[]; label: string }[] = [];

  if (options.splitMode === 'each') {
    for (let p = 1; p <= count; p += 1) groups.push({ pages: [p], label: `page-${p}` });
  } else if (options.splitMode === 'chunks') {
    const size = clamp(Math.round(options.chunkSize || 2), 1, count);
    for (let start = 1; start <= count; start += size) {
      const end = Math.min(count, start + size - 1);
      groups.push({
        pages: Array.from({ length: end - start + 1 }, (_, i) => start + i),
        label: `pages-${start}-${end}`,
      });
    }
  } else {
    const parsed = pageRangesToGroups(options.ranges || '1-2, 3-4', count);
    parsed.forEach((pages, i) => groups.push({ pages, label: `part-${i + 1}-p${pages[0]}-${pages[pages.length - 1]}` }));
  }

  const outputs: { name: string; data: Uint8Array }[] = [];
  for (let i = 0; i < groups.length; i += 1) {
    const group = groups[i];
    const doc = await PDFDocument.create();
    const copied = await doc.copyPages(source, group.pages.map((p) => p - 1));
    for (const page of copied) doc.addPage(page);
    doc.setCreator('LocalConvert Studio');
    const bytes = await savePdf(doc);
    outputs.push({ name: `${base}-${group.label}.pdf`, data: bytes });
    report?.(Math.round(((i + 1) / groups.length) * 92));
  }

  if (outputs.length === 1) return pdfOut(outputs[0].name, outputs[0].data);
  const zip = await createZip(outputs.map((o) => ({ path: o.name, data: o.data })));
  return { name: `${base}-split.zip`, mime: 'application/zip', blob: zip };
}

export async function extractPdfPages(file: File, ranges: string): Promise<OutputFile> {
  const source = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  const pages = parsePageRanges(ranges, source.getPageCount());
  if (pages.length === 0) throw new Error('Enter at least one page to extract.');
  const doc = await PDFDocument.create();
  const copied = await doc.copyPages(source, pages.map((p) => p - 1));
  copied.forEach((page) => doc.addPage(page));
  doc.setCreator('LocalConvert Studio');
  return pdfOut(`${stripExt(file.name)}-extracted.pdf`, await savePdf(doc));
}

export async function deletePdfPages(file: File, ranges: string): Promise<OutputFile> {
  const source = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  const count = source.getPageCount();
  const remove = new Set(parsePageRanges(ranges, count));
  if (remove.size === 0) throw new Error('Enter the pages you want to delete.');
  const keep = Array.from({ length: count }, (_, i) => i).filter((i) => !remove.has(i + 1));
  if (keep.length === 0) throw new Error('You cannot delete every page. Leave at least one page in the PDF.');
  const doc = await PDFDocument.create();
  const copied = await doc.copyPages(source, keep);
  copied.forEach((page) => doc.addPage(page));
  doc.setCreator('LocalConvert Studio');
  return pdfOut(`${stripExt(file.name)}-pages-removed.pdf`, await savePdf(doc));
}

export async function rotatePdf(file: File, options: { angle: number; pages: string }): Promise<OutputFile> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  const angle = ((Math.round(options.angle / 90) * 90) % 360 + 360) % 360;
  if (angle === 0) throw new Error('Choose 90, 180, or 270 degrees.');
  const targets = new Set(parsePageRanges(options.pages ?? '', doc.getPageCount()));
  doc.getPages().forEach((page, i) => {
    if (!targets.has(i + 1)) return;
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angle) % 360));
  });
  return pdfOut(`${stripExt(file.name)}-rotated.pdf`, await savePdf(doc));
}

export async function cropPdf(file: File, options: { margin: number }): Promise<OutputFile> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  const margin = clamp(Number(options.margin) || 0, 0, 40);
  if (margin <= 0) throw new Error('Set a margin above 0% to crop the pages.');
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const mx = (width * margin) / 100;
    const my = (height * margin) / 100;
    page.setCropBox(mx, my, Math.max(1, width - mx * 2), Math.max(1, height - my * 2));
  }
  return pdfOut(`${stripExt(file.name)}-cropped.pdf`, await savePdf(doc));
}

/* ------------------------------ Compress ------------------------------ */

async function rasterizeCompress(file: File, mode: Exclude<CompressMode, 'lossless'>, report?: (pct: number) => void): Promise<Uint8Array> {
  const preset = COMPRESS_PRESETS[mode];
  const pdf = await openPdf(file);
  try {
    const out = await PDFDocument.create();
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const canvas = await renderPdfPage(pdf, i, preset.dpi / 72);
      const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', preset.quality);
      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      const image = await out.embedJpg(jpgBytes);
      const pageW = (canvas.width * 72) / preset.dpi;
      const pageH = (canvas.height * 72) / preset.dpi;
      const page = out.addPage([pageW, pageH]);
      page.drawImage(image, { x: 0, y: 0, width: pageW, height: pageH });
      canvas.width = 0;
      canvas.height = 0;
      report?.(Math.round((i / pdf.numPages) * 94));
    }
    out.setCreator('LocalConvert Studio');
    return await savePdf(out);
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function compressPdf(file: File, mode: CompressMode, report?: (pct: number) => void): Promise<Uint8Array> {
  if (mode === 'lossless') {
    report?.(30);
    const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
    report?.(60);
    return savePdf(doc);
  }
  return rasterizeCompress(file, mode, report);
}

/**
 * Estimate the output size without touching the whole document:
 * raster modes sample up to two pages; lossless mode rebuilds the file exactly.
 */
export async function estimateCompressedSize(
  file: File,
  mode: CompressMode,
): Promise<{ bytes: number; exact: boolean }> {
  if (mode === 'lossless') {
    const bytes = await compressPdf(file, 'lossless');
    return { bytes: bytes.byteLength, exact: true };
  }
  const preset = COMPRESS_PRESETS[mode];
  const pdf = await openPdf(file);
  try {
    const count = pdf.numPages;
    const sample = count <= 2 ? Array.from({ length: count }, (_, i) => i + 1) : [1, count];
    let total = 0;
    for (const pageNumber of sample) {
      const canvas = await renderPdfPage(pdf, pageNumber, preset.dpi / 72);
      const blob = await canvasToBlob(canvas, 'image/jpeg', preset.quality);
      total += blob.size;
      canvas.width = 0;
      canvas.height = 0;
    }
    const avg = total / sample.length;
    const estimated = Math.round(avg * count * 0.97 + 14000 + count * 900);
    return { bytes: estimated, exact: false };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/* ------------------------------ Convert ------------------------------ */

export async function pdfToImages(
  file: File,
  options: { format: 'png' | 'jpeg'; dpi: number; quality: number; pages: string },
  report?: (pct: number) => void,
): Promise<OutputFile> {
  const pdf = await openPdf(file);
  const base = stripExt(file.name);
  try {
    const targets = parsePageRanges(options.pages ?? '', pdf.numPages);
    const dpi = clamp(Number(options.dpi) || 150, 36, 400);
    const mime = options.format === 'png' ? 'image/png' : 'image/jpeg';
    const ext = options.format === 'png' ? 'png' : 'jpg';
    const files: { name: string; data: Uint8Array }[] = [];
    for (let i = 0; i < targets.length; i += 1) {
      const pageNo = targets[i];
      const canvas = await renderPdfPage(pdf, pageNo, dpi / 72);
      const blob = await canvasToBlob(canvas, mime, options.format === 'jpeg' ? options.quality : undefined);
      files.push({
        name: `${base}-page-${String(pageNo).padStart(2, '0')}.${ext}`,
        data: new Uint8Array(await blob.arrayBuffer()),
      });
      canvas.width = 0;
      canvas.height = 0;
      report?.(Math.round(((i + 1) / targets.length) * 92));
    }
    if (files.length === 1) {
      const only = files[0];
      const copy = new Uint8Array(only.data.byteLength);
      copy.set(only.data);
      return { name: only.name, mime, blob: new Blob([copy.buffer], { type: mime }) };
    }
    const zip = await createZip(files.map((f) => ({ path: f.name, data: f.data })));
    return { name: `${base}-${options.format === 'png' ? 'png' : 'jpg'}-pages.zip`, mime: 'application/zip', blob: zip };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function pdfToText(file: File, options: { format: 'txt' | 'json' }): Promise<OutputFile> {
  const pages = await extractPdfText(file);
  const base = stripExt(file.name);
  if (options.format === 'json') {
    const json = JSON.stringify(pages.map((text, i) => ({ page: i + 1, text })), null, 2);
    return { name: `${base}.json`, mime: 'application/json', blob: new Blob([json], { type: 'application/json' }) };
  }
  const text = pages.map((t, i) => `--- Page ${i + 1} ---\n\n${t}`).join('\n\n');
  return { name: `${base}.txt`, mime: 'text/plain', blob: new Blob([text], { type: 'text/plain' }) };
}

export async function normalizeImageForPdf(
  blob: Blob,
  nameHint = 'image',
): Promise<{ bytes: Uint8Array<ArrayBuffer>; kind: 'png' | 'jpg'; width: number; height: number }> {
  let mime = blob.type;
  if (!mime) {
    const ext = extOf(nameHint);
    mime = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : '';
  }
  if (mime === 'image/jpeg' || mime === 'image/png') {
    const buf = new Uint8Array(await blob.arrayBuffer());
    const bitmap = await createImageBitmap(blob).catch(() => null);
    const width = bitmap?.width ?? 0;
    const height = bitmap?.height ?? 0;
    bitmap?.close();
    return { bytes: buf, kind: mime === 'image/png' ? 'png' : 'jpg', width, height };
  }
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot decode the image.');
  ctx.drawImage(bitmap, 0, 0);
  const width = bitmap.width;
  const height = bitmap.height;
  bitmap.close();
  const png = await canvasToBlob(canvas, 'image/png');
  const bytes = new Uint8Array(await png.arrayBuffer());
  canvas.width = 0;
  canvas.height = 0;
  return { bytes, kind: 'png', width, height };
}

export async function imagesToPdf(
  files: File[],
  order: number[],
  options: { pageSize: 'fit' | 'a4' | 'letter'; orientation: 'auto' | 'portrait' | 'landscape'; margin: number },
  report?: (pct: number) => void,
): Promise<Uint8Array> {
  if (order.length === 0) throw new Error('Add at least one image.');
  const pdf = await PDFDocument.create();
  const margin = clamp(Number(options.margin) || 0, 0, 160);
  const ordered = order.length ? order : files.map((_, i) => i);
  for (let i = 0; i < ordered.length; i += 1) {
    const file = files[ordered[i]];
    if (!file) continue;
    const normalized = await normalizeImageForPdf(file, file.name);
    const image: PDFImage =
      normalized.kind === 'png'
        ? await pdf.embedPng(normalized.bytes)
        : await pdf.embedJpg(normalized.bytes);
    const imgW = image.width;
    const imgH = image.height;
    if (options.pageSize === 'fit') {
      const w = Math.min(14400, imgW * 0.75);
      const h = Math.min(14400, imgH * 0.75);
      const page = pdf.addPage([w, h]);
      page.drawImage(image, { x: 0, y: 0, width: w, height: h });
    } else {
      const baseW = options.pageSize === 'a4' ? 595.28 : 612;
      const baseH = options.pageSize === 'a4' ? 841.89 : 792;
      const landscape =
        options.orientation === 'landscape' ||
        (options.orientation === 'auto' && imgW > imgH);
      const pageW = landscape ? baseH : baseW;
      const pageH = landscape ? baseW : baseH;
      const page = pdf.addPage([pageW, pageH]);
      const availW = Math.max(1, pageW - margin * 2);
      const availH = Math.max(1, pageH - margin * 2);
      const scale = Math.min(availW / imgW, availH / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      page.drawImage(image, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
    report?.(Math.round(((i + 1) / ordered.length) * 94));
  }
  pdf.setCreator('LocalConvert Studio');
  return savePdf(pdf);
}

/* ------------------------------ Page numbers & metadata ------------------------------ */

export async function addPageNumbers(
  file: File,
  options: { position: string; start: number; format: 'n' | 'n-of-total' | 'page-n'; size: number; skipFirst: boolean },
): Promise<OutputFile> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const total = doc.getPageCount();
  const size = clamp(Number(options.size) || 10, 7, 24);
  const start = Math.round(Number(options.start) || 1);
  const pages = doc.getPages();
  pages.forEach((page, i) => {
    if (options.skipFirst && i === 0) return;
    const n = start + i;
    const label =
      options.format === 'n-of-total'
        ? `${n} / ${start + total - 1}`
        : options.format === 'page-n'
          ? `Page ${n}`
          : String(n);
    const { width, height } = page.getSize();
    const textWidth = font.widthOfTextAtSize(label, size);
    const margin = Math.max(22, Math.min(width, height) * 0.04);
    let x = (width - textWidth) / 2;
    let y = margin;
    switch (options.position) {
      case 'bottom-left':
        x = margin;
        y = margin;
        break;
      case 'bottom-right':
        x = width - margin - textWidth;
        y = margin;
        break;
      case 'top-left':
        x = margin;
        y = height - margin - size;
        break;
      case 'top-center':
        x = (width - textWidth) / 2;
        y = height - margin - size;
        break;
      case 'top-right':
        x = width - margin - textWidth;
        y = height - margin - size;
        break;
      default:
        x = (width - textWidth) / 2;
        y = margin;
    }
    page.drawText(label, { x, y, size, font, color: rgb(0.18, 0.23, 0.22), opacity: 0.86 });
  });
  return pdfOut(`${stripExt(file.name)}-numbered.pdf`, await savePdf(doc));
}

export async function setPdfMetadata(
  file: File,
  options: { title: string; author: string; subject: string; keywords: string },
): Promise<OutputFile> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  if (options.title.trim()) doc.setTitle(options.title.trim());
  if (options.author.trim()) doc.setAuthor(options.author.trim());
  if (options.subject.trim()) doc.setSubject(options.subject.trim());
  const keywords = options.keywords
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  if (keywords.length) doc.setKeywords(keywords);
  doc.setModificationDate(new Date());
  return pdfOut(`${stripExt(file.name)}-metadata.pdf`, await savePdf(doc));
}

/* ------------------------------ Watermark ------------------------------ */

function pdfColor(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  return rgb(r / 255, g / 255, b / 255);
}

interface PdfMark {
  kind: 'text' | 'image';
  text: string;
  color: string;
  opacity: number;
  rotation: number;
  scale: number;
  position: WatermarkPosition;
  fontFamily?: 'sans' | 'display' | 'serif';
  image?: PDFImage;
  imageRatio?: number;
}

async function paintPdfWatermark(doc: PDFDocument, page: PDFPage, mark: PdfMark) {
  const { width: pw, height: ph } = page.getSize();
  const opacity = clamp(mark.opacity, 0, 1);
  const rad = (-mark.rotation * Math.PI) / 180; // PDF angles run counter-clockwise.
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  let boxW = 1;
  let boxH = 1;
  let font: PDFFont | null = null;
  let fontSize = 12;
  if (mark.kind === 'text') {
    const text = mark.text.trim();
    if (!text) throw new Error('Enter watermark text or switch to an image watermark.');
    font =
      mark.fontFamily === 'serif'
        ? await doc.embedFont(StandardFonts.TimesRomanBold)
        : await doc.embedFont(StandardFonts.HelveticaBold);
    fontSize = Math.max(8, (Math.min(pw, ph) * mark.scale) / 100);
    boxW = font.widthOfTextAtSize(text, fontSize);
    boxH = fontSize * 0.72;
  } else if (mark.image && mark.imageRatio) {
    boxW = (pw * mark.scale) / 100;
    boxH = boxW / mark.imageRatio;
  } else {
    return;
  }

  const color = pdfColor(mark.color);
  const margin = Math.max(14, Math.min(pw, ph) * 0.04);

  const paintTextCentered = (cx: number, cy: number) => {
    if (!font) return;
    const th = boxH;
    const originX = cx - ((boxW / 2) * cos - (th * 0.36) * sin);
    const originY = cy - ((boxW / 2) * sin + (th * 0.36) * cos);
    page.drawText(mark.text.trim(), {
      x: originX,
      y: originY,
      size: fontSize,
      font,
      color,
      opacity,
      rotate: degrees(-mark.rotation),
    });
  };
  const paintImageCentered = (cx: number, cy: number) => {
    if (!mark.image) return;
    const originX = cx - ((boxW / 2) * cos - (boxH / 2) * sin);
    const originY = cy - ((boxW / 2) * sin + (boxH / 2) * cos);
    page.drawImage(mark.image, {
      x: originX,
      y: originY,
      width: boxW,
      height: boxH,
      opacity,
      rotate: degrees(-mark.rotation),
    });
  };
  const paint = (cx: number, cy: number) => (mark.kind === 'text' ? paintTextCentered(cx, cy) : paintImageCentered(cx, cy));

  if (mark.position === 'tile') {
    const gapX = Math.max(boxW * 0.75, 56);
    const gapY = Math.max(boxH * 1.7, 56);
    const stepX = boxW + gapX;
    const stepY = boxH + gapY;
    const cols = Math.ceil(pw / stepX) + 2;
    const rows = Math.ceil(ph / stepY) + 2;
    for (let row = -1; row < rows; row += 1) {
      for (let col = -1; col < cols; col += 1) {
        const offset = row % 2 === 0 ? 0 : stepX / 2;
        paint(col * stepX + stepX / 2 + offset, row * stepY + stepY / 2);
      }
    }
  } else if (mark.position === 'top-left') {
    paint(margin + boxW / 2, ph - margin - boxH / 2);
  } else if (mark.position === 'top-right') {
    paint(pw - margin - boxW / 2, ph - margin - boxH / 2);
  } else if (mark.position === 'bottom-left') {
    paint(margin + boxW / 2, margin + boxH / 2);
  } else if (mark.position === 'bottom-right') {
    paint(pw - margin - boxW / 2, margin + boxH / 2);
  } else {
    paint(pw / 2, ph / 2);
  }
}

export async function watermarkPdf(
  file: File,
  layer: WatermarkLayer,
): Promise<OutputFile> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  let image: PDFImage | undefined;
  let imageRatio: number | undefined;
  if (layer.kind === 'image') {
    if (!layer.image) throw new Error('Add a watermark image before applying it.');
    const wmBlob = new Blob([layer.image.bytes], { type: layer.image.mime || 'image/png' });
    const normalized = await normalizeImageForPdf(wmBlob, layer.image.name);
    image = normalized.kind === 'png' ? await doc.embedPng(normalized.bytes) : await doc.embedJpg(normalized.bytes);
    imageRatio = image.width / Math.max(1, image.height);
  }
  const mark: PdfMark = {
    kind: layer.kind,
    text: layer.text,
    color: layer.color,
    opacity: layer.opacity,
    rotation: layer.rotation,
    scale: layer.scale,
    position: layer.position,
    fontFamily: layer.fontFamily,
    image,
    imageRatio,
  };
  for (const page of doc.getPages()) {
    await paintPdfWatermark(doc, page, mark);
  }
  return pdfOut(`${stripExt(file.name)}-watermarked.pdf`, await savePdf(doc));
}

/* ------------------------------ Sign ------------------------------ */

export async function signPdf(
  file: File,
  signaturePng: Uint8Array,
  options: { placement: 'last' | 'first' | 'all'; position: 'bottom-right' | 'bottom-left' | 'top-right' | 'center'; widthPercent: number },
): Promise<OutputFile> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  const image = await doc.embedPng(signaturePng);
  const pages = doc.getPages();
  const total = pages.length;
  const targetPages = options.placement === 'all' ? pages : options.placement === 'first' ? [pages[0]] : [pages[total - 1]];
  const widthPct = clamp(Number(options.widthPercent) || 24, 8, 60);
  for (const page of targetPages) {
    const { width: pw, height: ph } = page.getSize();
    const markW = (pw * widthPct) / 100;
    const markH = (markW * image.height) / Math.max(1, image.width);
    const margin = Math.min(40, pw * 0.06);
    let x = pw - margin - markW;
    let y = margin;
    if (options.position === 'bottom-left') {
      x = margin;
      y = margin;
    } else if (options.position === 'top-right') {
      x = pw - margin - markW;
      y = ph - margin - markH;
    } else if (options.position === 'center') {
      x = (pw - markW) / 2;
      y = (ph - markH) / 2;
    }
    page.drawImage(image, { x, y, width: markW, height: markH });
  }
  return pdfOut(`${stripExt(file.name)}-signed.pdf`, await savePdf(doc));
}

/* ------------------------------ Summary helpers ------------------------------ */

export function pdfSummary(pages: number, bytes: number): string {
  return `${pages} ${pages === 1 ? 'page' : 'pages'} · ${formatBytes(bytes)}`;
}

export function pageCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'page' : 'pages'}`;
}
