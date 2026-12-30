import {
  Aperture,
  Braces,
  Crop,
  FileImage,
  FileMinus,
  FileOutput,
  FileType2,
  Files,
  Frame,
  Grid2X2,
  Hash,
  ImageDown,
  Images,
  Info,
  LayoutGrid,
  Minimize2,
  PenLine,
  Regex,
  RotateCw,
  Scissors,
  Shrink,
  SlidersHorizontal,
  Stamp,
  Trash2,
} from 'lucide-react';
import type { OutputFile } from '../types';
import { baseName, extOf, fileBytes, makeBlob, stripExt } from './files';
import { extensionForMime, transformImage } from './imageEngine';
import type {
  ImageFormat,
  ImageTransform,
  ImageWatermarkSource,
  WatermarkLayer,
  WatermarkPosition,
} from './imageOps';
import { createZip } from './archive';
import {
  addPageNumbers,
  compressPdf,
  cropPdf,
  deletePdfPages,
  extractPdfPages,
  imagesToPdf,
  mergePdfs,
  pdfToImages,
  pdfToText,
  rotatePdf,
  setPdfMetadata,
  signPdf,
  splitPdf,
  watermarkPdf,
  type PageRef,
} from './pdfTools';
import { canvasToBlob } from './pdf';
import type { ToolDef, ToolOptions } from './toolTypes';
import { useJobStore } from '../store/useJobStore';

export * from './toolTypes';

/* ------------------------------ Watermark helpers ------------------------------ */

function watermarkKind(options: ToolOptions): 'text' | 'image' {
  return options.watermarkKind === 'image' ? 'image' : 'text';
}

/** The opacity slider stores whole percentages (5–95); renderers expect a 0–1 fraction. */
function watermarkOpacity(value: unknown, fallback = 0.42): number {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n)) return fallback;
  const fraction = n > 1 ? n / 100 : n;
  return Math.min(1, Math.max(0, fraction));
}

export function watermarkSourceFromOptions(options: ToolOptions): ImageWatermarkSource {
  const kind = watermarkKind(options);
  const file = options._watermarkImage instanceof File ? (options._watermarkImage as File) : null;
  return {
    kind,
    text: String(options.text ?? 'CONFIDENTIAL'),
    color: String(options.color ?? '#c0392b'),
    opacity: watermarkOpacity(options.opacity),
    rotation: Number(options.rotation ?? -24),
    scale: Number(options.scale ?? 7),
    position: (options.position as WatermarkPosition) ?? 'center',
    fontFamily: (options.fontFamily as 'sans' | 'display' | 'serif') ?? 'display',
    image: kind === 'image' && file ? { name: file.name, mime: file.type || 'image/png', blob: file } : undefined,
  };
}

export async function watermarkLayerFromOptions(options: ToolOptions): Promise<WatermarkLayer> {
  const src = watermarkSourceFromOptions(options);
  if (src.kind === 'image' && !src.image) throw new Error('Add a watermark image before applying it.');
  if (src.kind === 'text' && !src.text.trim()) throw new Error('Enter watermark text or switch to an image watermark.');
  const layer: WatermarkLayer = {
    kind: src.kind,
    text: src.text,
    color: src.color,
    opacity: src.opacity,
    rotation: src.rotation,
    scale: src.scale,
    position: src.position,
    fontFamily: src.fontFamily,
  };
  if (src.kind === 'image' && src.image) {
    layer.image = {
      name: src.image.name,
      mime: src.image.mime,
      bytes: await src.image.blob.arrayBuffer(),
    };
  }
  return layer;
}

/* ------------------------------ Image transforms ------------------------------ */

export function buildImageTransform(toolId: string, options: ToolOptions): ImageTransform {
  const format = (options.format as ImageFormat) ?? 'auto';
  const quality = Number(options.quality ?? 86) / 100;
  switch (toolId) {
    case 'resize-images': {
      const mode = options.mode === 'dimensions' ? 'dimensions' : 'percent';
      return {
        format,
        quality,
        resize: {
          mode,
          percent: Number(options.percent ?? 50),
          width: Number(options.width ?? 1280),
          height: Number(options.height ?? 720),
          lockAspect: options.lockAspect !== false,
        },
      };
    }
    case 'compress-images':
      return { format: options.format === 'jpeg' ? 'jpeg' : 'webp', quality };
    case 'convert-images':
      return {
        format: (options.format as ImageFormat) ?? 'webp',
        quality: options.format === 'png' ? undefined : quality,
      };
    case 'crop-image':
      return {
        format,
        quality,
        cropAspect: {
          aspect: String(options.aspect ?? '1:1'),
          anchor: (options.anchor as [number, number]) ?? [0.5, 0.5],
        },
      };
    case 'rotate-flip-images':
      return {
        format,
        quality,
        rotate: Number(options.rotate ?? 0),
        flipH: Boolean(options.flipH),
        flipV: Boolean(options.flipV),
      };
    case 'image-filters':
      return {
        format,
        quality,
        filter: {
          preset: options.preset ?? 'vivid',
          intensity: Number(options.intensity ?? 80),
        },
      };
    case 'image-border':
      return {
        format,
        quality,
        border: {
          padding: Number(options.padding ?? 24),
          color: String(options.color ?? '#f4efe4'),
          radius: Number(options.radius ?? 24),
        },
      };
    case 'pixelate-image':
      return { format, quality, pixelate: Number(options.blockSize ?? 16) };
    case 'watermark':
      return { format: 'auto', quality: 0.92 };
    default:
      return { format, quality };
  }
}

export const LIVE_PREVIEW_TOOLS = new Set([
  'resize-images',
  'compress-images',
  'convert-images',
  'crop-image',
  'rotate-flip-images',
  'image-filters',
  'image-border',
  'pixelate-image',
  'watermark',
]);

export function hasLiveImagePreview(tool: ToolDef, file: File | null): boolean {
  if (!file || !LIVE_PREVIEW_TOOLS.has(tool.id)) return false;
  if (tool.id === 'watermark') return extOf(file.name) !== 'pdf';
  return tool.engine === 'image';
}

/** Stable string for preview effects; never serializes File or signature buffers. */
export function optionsCacheKey(toolId: string, options: ToolOptions): string {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(options)) {
    if (key === '_watermarkImage' && value instanceof File) {
      safe[key] = `${value.name}:${value.size}:${value.lastModified}`;
    } else if (key.startsWith('_')) {
      continue;
    } else {
      safe[key] = value;
    }
  }
  return `${toolId}:${JSON.stringify(safe)}`;
}

function imageOutputName(inputName: string, toolId: string, options: ToolOptions, mime: string): string {
  const base = stripExt(inputName);
  const ext = extensionForMime(mime, extOf(inputName) || 'png');
  let suffix = '';
  switch (toolId) {
    case 'resize-images':
      suffix = options.mode === 'dimensions' ? `${options.width}x${options.height}` : `${Math.round(Number(options.percent ?? 50))}pct`;
      break;
    case 'compress-images':
      suffix = 'compressed';
      break;
    case 'crop-image':
      suffix = 'cropped';
      break;
    case 'rotate-flip-images':
      suffix = 'rotated';
      break;
    case 'image-filters':
      suffix = String(options.preset ?? 'filtered');
      break;
    case 'image-border':
      suffix = 'framed';
      break;
    case 'pixelate-image':
      suffix = 'pixelated';
      break;
    case 'watermark':
      suffix = 'watermarked';
      break;
    default:
      suffix = '';
  }
  return suffix ? `${base}-${suffix}.${ext}` : `${base}.${ext}`;
}

function reportStep(report: (pct: number) => void, pct: number) {
  report(Math.max(0, Math.min(99, Math.round(pct))));
}

async function runImageTransform(toolId: string, file: File, options: ToolOptions, report: (pct: number) => void): Promise<OutputFile> {
  reportStep(report, 8);
  const transform = buildImageTransform(toolId, options);
  let watermark: ImageWatermarkSource | null = null;
  if (toolId === 'watermark') {
    watermark = watermarkSourceFromOptions(options);
    if (watermark.kind === 'image' && !watermark.image) throw new Error('Add a watermark image before applying it.');
    if (watermark.kind === 'text' && !watermark.text.trim()) throw new Error('Enter watermark text or switch to an image watermark.');
  }
  reportStep(report, 16);
  const result = await transformImage(file, transform, watermark);
  reportStep(report, 96);
  return {
    name: imageOutputName(file.name, toolId, options, result.mime),
    mime: result.mime,
    blob: result.blob,
  };
}

/* ------------------------------ PDF tool dispatcher ------------------------------ */

async function runPdfTool(toolId: string, file: File, options: ToolOptions, report: (pct: number) => void): Promise<OutputFile> {
  switch (toolId) {
    case 'split-pdf':
      return splitPdf(
        file,
        {
          splitMode: options.splitMode === 'chunks' || options.splitMode === 'ranges' ? options.splitMode : 'each',
          chunkSize: Number(options.chunkSize ?? 2),
          ranges: String(options.ranges ?? '1-2, 3-4'),
        },
        report,
      );
    case 'compress-pdf': {
      const mode = options.mode === 'small' || options.mode === 'lossless' ? options.mode : 'balanced';
      const bytes = await compressPdf(file, mode, report);
      return { name: `${stripExt(file.name)}-compressed.pdf`, mime: 'application/pdf', blob: makeBlob(bytes, 'application/pdf') };
    }
    case 'rotate-pdf':
      return rotatePdf(file, { angle: Number(options.angle ?? 90), pages: String(options.pages ?? '') });
    case 'delete-pages':
      return deletePdfPages(file, String(options.pages ?? ''));
    case 'extract-pages':
      return extractPdfPages(file, String(options.pages ?? ''));
    case 'pdf-to-images':
      return pdfToImages(
        file,
        {
          format: options.format === 'jpeg' ? 'jpeg' : 'png',
          dpi: Number(options.dpi ?? 150),
          quality: Number(options.quality ?? 82) / 100,
          pages: String(options.pages ?? ''),
        },
        report,
      );
    case 'pdf-to-text':
      return pdfToText(file, { format: options.format === 'json' ? 'json' : 'txt' });
    case 'add-page-numbers':
      return addPageNumbers(file, {
        position: String(options.position ?? 'bottom-center'),
        start: Number(options.start ?? 1),
        format: options.format === 'n-of-total' || options.format === 'page-n' ? options.format : 'n',
        size: Number(options.size ?? 10),
        skipFirst: Boolean(options.skipFirst),
      });
    case 'crop-pdf':
      return cropPdf(file, { margin: Number(options.margin ?? 5) });
    case 'pdf-metadata':
      return setPdfMetadata(file, {
        title: String(options.title ?? ''),
        author: String(options.author ?? ''),
        subject: String(options.subject ?? ''),
        keywords: String(options.keywords ?? ''),
      });
    case 'watermark': {
      const layer = await watermarkLayerFromOptions(options);
      return watermarkPdf(file, layer);
    }
    case 'sign-pdf': {
      const signature = options._signature as Uint8Array | undefined;
      if (!signature || signature.byteLength === 0) throw new Error('Draw, type, or upload a signature before signing.');
      return signPdf(file, signature, {
        placement: options.placement === 'first' || options.placement === 'all' ? options.placement : 'last',
        position:
          options.position === 'bottom-left' || options.position === 'top-right' || options.position === 'center'
            ? options.position
            : 'bottom-right',
        widthPercent: Number(options.widthPercent ?? 26),
      });
    }
    default:
      throw new Error(`Unknown PDF tool: ${toolId}`);
  }
}

/* ------------------------------ Multi-file image tools ------------------------------ */

async function runFaviconKit(file: File, report: (pct: number) => void): Promise<OutputFile> {
  const sizes = [16, 32, 48, 64, 180, 192, 512];
  const entries: { path: string; data: Uint8Array | string }[] = [];
  for (let i = 0; i < sizes.length; i += 1) {
    const size = sizes[i];
    const result = await transformImage(file, {
      format: 'png',
      cropAspect: { aspect: '1:1', anchor: [0.5, 0.5] },
      resize: { mode: 'dimensions', width: size, height: size, lockAspect: false },
    });
    entries.push({ path: `favicon-${size}x${size}.png`, data: await fileBytes(result.blob) });
    reportStep(report, 8 + ((i + 1) / sizes.length) * 74);
  }
  entries.push({
    path: 'site.webmanifest',
    data: JSON.stringify(
      {
        name: stripExt(file.name),
        short_name: stripExt(file.name).slice(0, 12),
        icons: [
          { src: 'favicon-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'favicon-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
        theme_color: '#07110f',
        background_color: '#07110f',
        display: 'standalone',
      },
      null,
      2,
    ),
  });
  entries.push({
    path: 'head-snippet.html',
    data: `<!-- Paste inside <head>. Put the PNG files at your site root. -->\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">\n<link rel="apple-touch-icon" sizes="180x180" href="/favicon-180x180.png">\n<link rel="manifest" href="/site.webmanifest">\n`,
  });
  reportStep(report, 90);
  const zip = await createZip(entries);
  return { name: `${stripExt(file.name)}-favicon-kit.zip`, mime: 'application/zip', blob: zip };
}

async function runContactSheet(files: File[], options: ToolOptions, report: (pct: number) => void): Promise<OutputFile> {
  const columns = Math.max(1, Math.min(8, Math.round(Number(options.columns ?? 3))));
  const cell = Math.max(80, Math.min(600, Math.round(Number(options.cellSize ?? 280))));
  const gap = Math.max(0, Math.min(64, Math.round(Number(options.gap ?? 12))));
  const labels = options.labels !== false;
  const labelH = labels ? 24 : 0;
  const bg = String(options.background ?? '#0f1c1a');
  const format = options.format === 'png' ? 'png' : 'jpeg';
  const rows = Math.ceil(files.length / columns);
  const width = columns * cell + (columns + 1) * gap;
  const height = rows * (cell + labelH) + (rows + 1) * gap;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot create a 2D canvas.');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error(`${file.name} could not be decoded as an image.`);
    }
    const col = i % columns;
    const row = Math.floor(i / columns);
    const x = gap + col * (cell + gap);
    const y = gap + row * (cell + labelH + gap);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.fillRect(x, y, cell, cell);
    const scale = Math.min(cell / bitmap.width, cell / bitmap.height);
    const dw = Math.round(bitmap.width * scale);
    const dh = Math.round(bitmap.height * scale);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, x + (cell - dw) / 2, y + (cell - dh) / 2, dw, dh);
    if (labels) {
      ctx.fillStyle = '#d6e4de';
      ctx.font = '600 12px sans-serif';
      ctx.textBaseline = 'middle';
      const label = file.name.length > Math.floor(cell / 7) ? `${file.name.slice(0, Math.max(4, Math.floor(cell / 7) - 1))}…` : file.name;
      ctx.fillText(label, x, y + cell + labelH / 2 + 1);
    }
    bitmap.close();
    reportStep(report, 8 + ((i + 1) / files.length) * 80);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.font = '600 10px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('LocalConvert Studio', width - gap, height - Math.max(3, gap / 2) - 2);
  const blob = await canvasToBlob(canvas, format === 'png' ? 'image/png' : 'image/jpeg', format === 'png' ? undefined : 0.9);
  canvas.width = 0;
  canvas.height = 0;
  const first = files[0] ? stripExt(files[0].name) : 'images';
  return {
    name: `${first}-contact-sheet.${format === 'png' ? 'png' : 'jpg'}`,
    mime: format === 'png' ? 'image/png' : 'image/jpeg',
    blob,
  };
}

async function runSplitImage(file: File, options: ToolOptions, report: (pct: number) => void): Promise<OutputFile> {
  const rows = Math.max(1, Math.min(12, Math.round(Number(options.rows ?? 2))));
  const cols = Math.max(1, Math.min(12, Math.round(Number(options.cols ?? 2))));
  const format = options.format === 'jpeg' ? 'jpeg' : 'png';
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot create a 2D canvas.');
  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0);
  const entries: { path: string; data: Uint8Array }[] = [];
  const base = stripExt(file.name);
  let index = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x0 = Math.round((c * bitmap.width) / cols);
      const x1 = Math.round(((c + 1) * bitmap.width) / cols);
      const y0 = Math.round((r * bitmap.height) / rows);
      const y1 = Math.round(((r + 1) * bitmap.height) / rows);
      const tile = document.createElement('canvas');
      tile.width = Math.max(1, x1 - x0);
      tile.height = Math.max(1, y1 - y0);
      const tctx = tile.getContext('2d');
      if (!tctx) throw new Error('This browser cannot create a 2D canvas.');
      tctx.drawImage(canvas, x0, y0, tile.width, tile.height, 0, 0, tile.width, tile.height);
      const blob = await canvasToBlob(tile, mime, format === 'jpeg' ? 0.9 : undefined);
      entries.push({
        path: `${base}-r${r + 1}-c${c + 1}.${ext}`,
        data: new Uint8Array(await blob.arrayBuffer()),
      });
      tile.width = 0;
      tile.height = 0;
      index += 1;
      reportStep(report, 8 + (index / (rows * cols)) * 80);
    }
  }
  bitmap.close();
  canvas.width = 0;
  canvas.height = 0;
  const zip = await createZip(entries);
  return { name: `${base}-tiles-${rows}x${cols}.zip`, mime: 'application/zip', blob: zip };
}

async function runImageBase64(file: File, options: ToolOptions): Promise<OutputFile> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('This file could not be read.'));
    reader.readAsDataURL(file);
  });
  const mode = String(options.mode ?? 'datauri');
  let output = dataUrl;
  if (mode === 'html') output = `<img src="${dataUrl}" alt="${baseName(file.name)}" />`;
  if (mode === 'css') output = `.image {\n  background-image: url("${dataUrl}");\n  background-size: cover;\n  background-position: center;\n}`;
  return {
    name: `${stripExt(file.name)}-${mode === 'datauri' ? 'data-uri' : mode}.txt`,
    mime: 'text/plain',
    blob: makeBlob(output, 'text/plain'),
  };
}

/* ------------------------------ Tool registry ------------------------------ */

const toolList: ToolDef[] = [
  /* ---------- Organize ---------- */
  {
    id: 'merge-pdf',
    name: 'Merge PDFs',
    blurb: 'Arrange every page from multiple PDFs on one visual board, then combine them into a single file.',
    category: 'Organize',
    accepts: ['pdf'],
    icon: Files,
    multi: true,
    batchMode: 'single',
    engine: 'pdf',
    tip: 'Drag pages to reorder them. Mix pages from different PDFs freely.',
    run: async ({ files, options, report }) => {
      const order = Array.isArray(options._pages) ? (options._pages as PageRef[]) : [];
      if (order.length === 0) throw new Error('Wait for page previews to load, then arrange the pages.');
      const bytes = await mergePdfs(files, order, report);
      return { name: 'merged.pdf', mime: 'application/pdf', blob: makeBlob(bytes, 'application/pdf') };
    },
  },
  {
    id: 'split-pdf',
    name: 'Split PDF',
    blurb: 'Break a PDF into single pages, page chunks, or your own ranges. Multiple outputs arrive as a ZIP.',
    category: 'Organize',
    accepts: ['pdf'],
    icon: Scissors,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [
      {
        type: 'segmented',
        key: 'splitMode',
        label: 'Split method',
        default: 'each',
        options: [
          { value: 'each', label: 'Every page' },
          { value: 'chunks', label: 'Chunks' },
          { value: 'ranges', label: 'Ranges' },
        ],
      },
      {
        type: 'number',
        key: 'chunkSize',
        label: 'Pages per chunk',
        default: 2,
        min: 1,
        max: 500,
        showIf: (o) => o.splitMode === 'chunks',
      },
      {
        type: 'text',
        key: 'ranges',
        label: 'Ranges',
        default: '1-2, 3-4',
        placeholder: '1-2, 3-4',
        help: 'Each comma-separated range becomes its own PDF.',
        showIf: (o) => o.splitMode === 'ranges',
      },
    ],
    run: ({ file, options, report }) => runPdfTool('split-pdf', file, options, report),
  },
  {
    id: 'compress-pdf',
    name: 'Compress PDF',
    blurb: 'Shrink heavy PDFs with three strategies and a live size estimate before you commit.',
    category: 'Optimize',
    accepts: ['pdf'],
    icon: Minimize2,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    defaults: { mode: 'balanced' },
    tip: 'Raster modes rebuild pages as JPEG images and remove selectable text. Lossless keeps text and vectors.',
    run: ({ file, options, report }) => runPdfTool('compress-pdf', file, options, report),
  },
  {
    id: 'rotate-pdf',
    name: 'Rotate PDF',
    blurb: 'Turn all pages or a chosen set by 90, 180, or 270 degrees.',
    category: 'Organize',
    accepts: ['pdf'],
    icon: RotateCw,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [
      {
        type: 'segmented',
        key: 'angle',
        label: 'Rotation',
        default: '90',
        options: [
          { value: '90', label: '90° right' },
          { value: '180', label: '180°' },
          { value: '270', label: '90° left' },
        ],
      },
      { type: 'text', key: 'pages', label: 'Pages', default: '', placeholder: 'All pages, or 1, 3-5', help: 'Leave blank for every page.' },
    ],
    run: ({ file, options, report }) => runPdfTool('rotate-pdf', file, options, report),
  },
  {
    id: 'delete-pages',
    name: 'Delete PDF pages',
    blurb: 'Remove pages you do not need and keep the rest of the document intact.',
    category: 'Organize',
    accepts: ['pdf'],
    icon: Trash2,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [{ type: 'text', key: 'pages', label: 'Pages to remove', default: '1', placeholder: '2, 5-7' }],
    run: ({ file, options, report }) => runPdfTool('delete-pages', file, options, report),
  },
  {
    id: 'extract-pages',
    name: 'Extract PDF pages',
    blurb: 'Pull selected pages into a brand-new PDF without touching the original.',
    category: 'Organize',
    accepts: ['pdf'],
    icon: FileMinus,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [{ type: 'text', key: 'pages', label: 'Pages to keep', default: '1-2', placeholder: '1, 3-5' }],
    run: ({ file, options, report }) => runPdfTool('extract-pages', file, options, report),
  },
  {
    id: 'images-to-pdf',
    name: 'Images to PDF',
    blurb: 'Combine photos and scans into one PDF. Reorder pages on the board and pick a page size.',
    category: 'Organize',
    accepts: ['image'],
    icon: Images,
    multi: true,
    batchMode: 'single',
    engine: 'pdf',
    fields: [
      {
        type: 'segmented',
        key: 'pageSize',
        label: 'Page size',
        default: 'a4',
        options: [
          { value: 'fit', label: 'Fit image' },
          { value: 'a4', label: 'A4' },
          { value: 'letter', label: 'Letter' },
        ],
      },
      {
        type: 'segmented',
        key: 'orientation',
        label: 'Orientation',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 'portrait', label: 'Portrait' },
          { value: 'landscape', label: 'Landscape' },
        ],
        showIf: (o) => o.pageSize !== 'fit',
      },
      {
        type: 'number',
        key: 'margin',
        label: 'Margin',
        default: 24,
        min: 0,
        max: 120,
        suffix: 'pt',
        showIf: (o) => o.pageSize !== 'fit',
      },
    ],
    run: async ({ files, options, report }) => {
      const order = Array.isArray(options._order) ? (options._order as number[]) : files.map((_, i) => i);
      const bytes = await imagesToPdf(
        files,
        order,
        {
          pageSize: options.pageSize === 'fit' || options.pageSize === 'letter' ? options.pageSize : 'a4',
          orientation:
            options.orientation === 'portrait' || options.orientation === 'landscape' ? options.orientation : 'auto',
          margin: Number(options.margin ?? 24),
        },
        report,
      );
      return { name: 'images-combined.pdf', mime: 'application/pdf', blob: makeBlob(bytes, 'application/pdf') };
    },
  },
  {
    id: 'crop-pdf',
    name: 'Crop PDF margins',
    blurb: 'Trim an even margin from every side of each page with a single control.',
    category: 'Organize',
    accepts: ['pdf'],
    icon: Crop,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [
      {
        type: 'slider',
        key: 'margin',
        label: 'Crop from each side',
        min: 1,
        max: 30,
        step: 0.5,
        default: 5,
        format: 'percent',
        help: 'The crop is stored as the visible page area. Content is not deleted.',
      },
    ],
    run: ({ file, options, report }) => runPdfTool('crop-pdf', file, options, report),
  },

  /* ---------- Optimize ---------- */
  {
    id: 'resize-images',
    name: 'Resize images',
    blurb: 'Bulk resize by percentage or exact pixels. Lock the aspect ratio or fit inside a box.',
    category: 'Optimize',
    accepts: ['image'],
    icon: Shrink,
    multi: true,
    batchMode: 'perFile',
    engine: 'image',
    fields: [
      {
        type: 'segmented',
        key: 'mode',
        label: 'Resize by',
        default: 'percent',
        options: [
          { value: 'percent', label: 'Percentage' },
          { value: 'dimensions', label: 'Pixels' },
        ],
      },
      { type: 'slider', key: 'percent', label: 'Scale', min: 10, max: 200, step: 5, default: 50, format: 'percent', showIf: (o) => o.mode === 'percent' },
      { type: 'number', key: 'width', label: 'Width', default: 1280, min: 16, max: 8000, suffix: 'px', showIf: (o) => o.mode === 'dimensions' },
      { type: 'number', key: 'height', label: 'Height', default: 720, min: 16, max: 8000, suffix: 'px', showIf: (o) => o.mode === 'dimensions' },
      {
        type: 'toggle',
        key: 'lockAspect',
        label: 'Lock aspect ratio',
        default: true,
        help: 'Images fit inside the width × height box without stretching.',
        showIf: (o) => o.mode === 'dimensions',
      },
      {
        type: 'segmented',
        key: 'format',
        label: 'Output format',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Keep' },
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
          { value: 'webp', label: 'WebP' },
        ],
      },
      {
        type: 'slider',
        key: 'quality',
        label: 'Quality',
        min: 40,
        max: 100,
        default: 88,
        format: 'percent',
        showIf: (o) => o.format !== 'png',
      },
    ],
    run: ({ file, options, report }) => runImageTransform('resize-images', file, options, report),
  },
  {
    id: 'compress-images',
    name: 'Compress images',
    blurb: 'Cut image weight with a quality slider and a real preview of the result and its file size.',
    category: 'Optimize',
    accepts: ['image'],
    icon: ImageDown,
    multi: true,
    batchMode: 'perFile',
    engine: 'image',
    fields: [
      {
        type: 'segmented',
        key: 'format',
        label: 'Output format',
        default: 'webp',
        options: [
          { value: 'webp', label: 'WebP' },
          { value: 'jpeg', label: 'JPG' },
        ],
      },
      { type: 'slider', key: 'quality', label: 'Quality', min: 20, max: 100, default: 72, format: 'percent', help: 'Lower numbers make smaller files.' },
    ],
    run: ({ file, options, report }) => runImageTransform('compress-images', file, options, report),
  },
  {
    id: 'favicon-kit',
    name: 'Favicon kit',
    blurb: 'Turn one square-friendly image into a complete favicon bundle with manifest and head snippet.',
    category: 'Optimize',
    accepts: ['image'],
    icon: Aperture,
    multi: false,
    batchMode: 'single',
    engine: 'image',
    tip: 'Creates 16, 32, 48, 64, 180, 192, and 512 px PNGs plus site.webmanifest and an HTML snippet.',
    run: ({ file, report }) => runFaviconKit(file, report),
  },

  /* ---------- Convert ---------- */
  {
    id: 'pdf-to-images',
    name: 'PDF to images',
    blurb: 'Render PDF pages as crisp PNG or JPG images at the resolution you choose. Multi-page results come as a ZIP.',
    category: 'Convert',
    accepts: ['pdf'],
    icon: FileImage,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [
      {
        type: 'segmented',
        key: 'format',
        label: 'Image format',
        default: 'png',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
        ],
      },
      {
        type: 'select',
        key: 'dpi',
        label: 'Resolution',
        default: '150',
        options: [
          { value: '72', label: '72 dpi · screen' },
          { value: '150', label: '150 dpi · standard' },
          { value: '300', label: '300 dpi · print' },
        ],
      },
      { type: 'slider', key: 'quality', label: 'JPG quality', min: 40, max: 100, default: 86, format: 'percent', showIf: (o) => o.format === 'jpeg' },
      { type: 'text', key: 'pages', label: 'Pages', default: '', placeholder: 'All pages, or 1, 3-5' },
    ],
    run: ({ file, options, report }) => runPdfTool('pdf-to-images', file, options, report),
  },
  {
    id: 'pdf-to-text',
    name: 'PDF to text',
    blurb: 'Pull selectable text out of a PDF as a clean text file or page-by-page JSON.',
    category: 'Convert',
    accepts: ['pdf'],
    icon: FileType2,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [
      {
        type: 'segmented',
        key: 'format',
        label: 'Output',
        default: 'txt',
        options: [
          { value: 'txt', label: 'Text' },
          { value: 'json', label: 'JSON' },
        ],
      },
    ],
    tip: 'Scanned PDFs without a text layer need optical character recognition; this tool extracts existing text only.',
    run: ({ file, options, report }) => runPdfTool('pdf-to-text', file, options, report),
  },
  {
    id: 'convert-images',
    name: 'Convert images',
    blurb: 'Switch between PNG, JPG, and WebP with quality control for every file.',
    category: 'Convert',
    accepts: ['image'],
    icon: FileOutput,
    multi: true,
    batchMode: 'perFile',
    engine: 'image',
    fields: [
      {
        type: 'segmented',
        key: 'format',
        label: 'Convert to',
        default: 'webp',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
          { value: 'webp', label: 'WebP' },
        ],
      },
      { type: 'slider', key: 'quality', label: 'Quality', min: 40, max: 100, default: 90, format: 'percent', showIf: (o) => o.format !== 'png' },
    ],
    run: ({ file, options, report }) => runImageTransform('convert-images', file, options, report),
  },
  {
    id: 'image-base64',
    name: 'Image to data URI',
    blurb: 'Embed an image directly in HTML or CSS with a ready-to-copy data URI snippet.',
    category: 'Convert',
    accepts: ['image'],
    icon: Braces,
    multi: false,
    batchMode: 'single',
    engine: 'image',
    fields: [
      {
        type: 'segmented',
        key: 'mode',
        label: 'Snippet style',
        default: 'datauri',
        options: [
          { value: 'datauri', label: 'Raw URI' },
          { value: 'html', label: 'HTML img' },
          { value: 'css', label: 'CSS' },
        ],
      },
    ],
    run: ({ file, options }) => runImageBase64(file, options),
  },
  {
    id: 'contact-sheet',
    name: 'Contact sheet',
    blurb: 'Lay many images out in a tidy grid with labels, spacing, and a custom cell size.',
    category: 'Convert',
    accepts: ['image'],
    icon: LayoutGrid,
    multi: true,
    batchMode: 'single',
    engine: 'image',
    fields: [
      { type: 'number', key: 'columns', label: 'Columns', default: 3, min: 1, max: 8 },
      { type: 'number', key: 'cellSize', label: 'Cell size', default: 280, min: 80, max: 600, suffix: 'px' },
      { type: 'number', key: 'gap', label: 'Gap', default: 12, min: 0, max: 60, suffix: 'px' },
      { type: 'toggle', key: 'labels', label: 'Show file names', default: true },
      {
        type: 'segmented',
        key: 'format',
        label: 'Output',
        default: 'jpeg',
        options: [
          { value: 'jpeg', label: 'JPG' },
          { value: 'png', label: 'PNG' },
        ],
      },
    ],
    run: async ({ files, options, report }) => {
      if (files.length < 2) throw new Error('Add at least two images to build a contact sheet.');
      return runContactSheet(files, options, report);
    },
  },
  {
    id: 'split-image',
    name: 'Split image grid',
    blurb: 'Slice an image into a grid of tiles for social posts, maps, or puzzles. Tiles arrive in a ZIP.',
    category: 'Convert',
    accepts: ['image'],
    icon: Grid2X2,
    multi: false,
    batchMode: 'single',
    engine: 'image',
    fields: [
      { type: 'number', key: 'rows', label: 'Rows', default: 2, min: 1, max: 12 },
      { type: 'number', key: 'cols', label: 'Columns', default: 2, min: 1, max: 12 },
      {
        type: 'segmented',
        key: 'format',
        label: 'Tile format',
        default: 'png',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
        ],
      },
    ],
    run: ({ file, options, report }) => runSplitImage(file, options, report),
  },

  /* ---------- Edit ---------- */
  {
    id: 'add-page-numbers',
    name: 'Add page numbers',
    blurb: 'Stamp clean page numbers in any corner, with custom start numbers and formats.',
    category: 'Edit',
    accepts: ['pdf'],
    icon: Hash,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [
      {
        type: 'select',
        key: 'position',
        label: 'Position',
        default: 'bottom-center',
        options: [
          { value: 'bottom-center', label: 'Bottom center' },
          { value: 'bottom-right', label: 'Bottom right' },
          { value: 'bottom-left', label: 'Bottom left' },
          { value: 'top-center', label: 'Top center' },
          { value: 'top-right', label: 'Top right' },
          { value: 'top-left', label: 'Top left' },
        ],
      },
      {
        type: 'select',
        key: 'format',
        label: 'Format',
        default: 'n',
        options: [
          { value: 'n', label: '1' },
          { value: 'n-of-total', label: '1 / 10' },
          { value: 'page-n', label: 'Page 1' },
        ],
      },
      { type: 'number', key: 'start', label: 'Start numbering at', default: 1, min: 0, max: 9999 },
      { type: 'number', key: 'size', label: 'Font size', default: 10, min: 7, max: 24, suffix: 'pt' },
      { type: 'toggle', key: 'skipFirst', label: 'Skip the first page', default: false },
    ],
    run: ({ file, options, report }) => runPdfTool('add-page-numbers', file, options, report),
  },
  {
    id: 'pdf-metadata',
    name: 'PDF metadata',
    blurb: 'Set the title, author, subject, and keywords that travel inside a PDF.',
    category: 'Edit',
    accepts: ['pdf'],
    icon: Info,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [
      { type: 'text', key: 'title', label: 'Title', default: '', placeholder: 'Leave blank to keep the current title' },
      { type: 'text', key: 'author', label: 'Author', default: '', placeholder: 'Leave blank to keep the current author' },
      { type: 'text', key: 'subject', label: 'Subject', default: '', placeholder: 'Quarterly report' },
      { type: 'text', key: 'keywords', label: 'Keywords', default: '', placeholder: 'comma, separated, tags' },
    ],
    tip: 'Blank fields are left unchanged.',
    run: ({ file, options, report }) => runPdfTool('pdf-metadata', file, options, report),
  },
  {
    id: 'watermark',
    name: 'Watermark',
    blurb: 'Overlay text or a logo on PDFs and images. Control opacity, rotation, size, and tiling.',
    category: 'Edit',
    accepts: ['pdf', 'image'],
    icon: Stamp,
    multi: true,
    batchMode: 'perFile',
    engine: 'hybrid',
    fields: [
      {
        type: 'segmented',
        key: 'watermarkKind',
        label: 'Watermark type',
        default: 'text',
        options: [
          { value: 'text', label: 'Text' },
          { value: 'image', label: 'Image' },
        ],
      },
      { type: 'text', key: 'text', label: 'Watermark text', default: 'CONFIDENTIAL', placeholder: 'Draft, Confidential…', showIf: (o) => o.watermarkKind !== 'image' },
      { type: 'file', key: '_watermarkImage', label: 'Watermark image', help: 'PNG, JPG, or WebP. Transparent PNGs work best.', showIf: (o) => o.watermarkKind === 'image' },
      {
        type: 'segmented',
        key: 'fontFamily',
        label: 'Type style',
        default: 'display',
        options: [
          { value: 'display', label: 'Bold sans' },
          { value: 'serif', label: 'Serif' },
          { value: 'sans', label: 'Plain' },
        ],
        showIf: (o) => o.watermarkKind !== 'image',
      },
      {
        type: 'select',
        key: 'position',
        label: 'Placement',
        default: 'center',
        options: [
          { value: 'center', label: 'Center' },
          { value: 'tile', label: 'Tiled pattern' },
          { value: 'top-left', label: 'Top left' },
          { value: 'top-right', label: 'Top right' },
          { value: 'bottom-left', label: 'Bottom left' },
          { value: 'bottom-right', label: 'Bottom right' },
        ],
      },
      { type: 'slider', key: 'opacity', label: 'Opacity', min: 5, max: 95, default: 42, format: 'percent' },
      { type: 'slider', key: 'rotation', label: 'Rotation', min: -45, max: 45, default: -24, format: 'deg' },
      { type: 'slider', key: 'scale', label: 'Size', min: 2, max: 24, default: 7, format: 'percent', help: 'Share of the image or page size.' },
      { type: 'color', key: 'color', label: 'Color', default: '#c0392b', help: 'Used for text watermarks. Image colors stay as they are.' },
    ],
    run: async ({ file, options, report }) => {
      if (extOf(file.name) === 'pdf') {
        reportStep(report, 15);
        const layer = await watermarkLayerFromOptions(options);
        reportStep(report, 40);
        const out = await watermarkPdf(file, layer);
        reportStep(report, 96);
        return out;
      }
      return runImageTransform('watermark', file, options, report);
    },
  },
  {
    id: 'sign-pdf',
    name: 'Sign PDF',
    blurb: 'Draw, type, or upload a signature, then place it neatly on the pages you choose.',
    category: 'Edit',
    accepts: ['pdf'],
    icon: PenLine,
    multi: true,
    batchMode: 'perFile',
    engine: 'pdf',
    fields: [
      {
        type: 'segmented',
        key: 'placement',
        label: 'Apply to',
        default: 'last',
        options: [
          { value: 'last', label: 'Last page' },
          { value: 'first', label: 'First page' },
          { value: 'all', label: 'All pages' },
        ],
      },
      {
        type: 'select',
        key: 'position',
        label: 'Position',
        default: 'bottom-right',
        options: [
          { value: 'bottom-right', label: 'Bottom right' },
          { value: 'bottom-left', label: 'Bottom left' },
          { value: 'top-right', label: 'Top right' },
          { value: 'center', label: 'Center' },
        ],
      },
      { type: 'slider', key: 'widthPercent', label: 'Signature width', min: 10, max: 50, default: 26, format: 'percent' },
    ],
    tip: 'The signature is embedded as a transparent PNG. Nothing is sent anywhere for verification or storage.',
    run: ({ file, options, report }) => runPdfTool('sign-pdf', file, options, report),
  },
  {
    id: 'crop-image',
    name: 'Crop image',
    blurb: 'Crop to a preset aspect ratio and choose which part of the frame to keep with a 3 × 3 anchor.',
    category: 'Edit',
    accepts: ['image'],
    icon: Crop,
    multi: true,
    batchMode: 'perFile',
    engine: 'image',
    fields: [
      {
        type: 'select',
        key: 'aspect',
        label: 'Aspect ratio',
        default: '1:1',
        options: [
          { value: '1:1', label: 'Square · 1:1' },
          { value: '4:3', label: 'Classic · 4:3' },
          { value: '3:2', label: 'Photo · 3:2' },
          { value: '16:9', label: 'Wide · 16:9' },
          { value: '2:3', label: 'Portrait · 2:3' },
          { value: '3:4', label: 'Portrait · 3:4' },
          { value: '9:16', label: 'Story · 9:16' },
        ],
      },
      { type: 'anchor', key: 'anchor', label: 'Keep this area', default: [0.5, 0.5], help: 'Choose where the crop window sits inside the original frame.' },
      {
        type: 'segmented',
        key: 'format',
        label: 'Output format',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Keep' },
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
          { value: 'webp', label: 'WebP' },
        ],
      },
      { type: 'slider', key: 'quality', label: 'Quality', min: 40, max: 100, default: 90, format: 'percent', showIf: (o) => o.format !== 'png' },
    ],
    run: ({ file, options, report }) => runImageTransform('crop-image', file, options, report),
  },
  {
    id: 'rotate-flip-images',
    name: 'Rotate & flip images',
    blurb: 'Turn or mirror a batch of images, with a live preview of orientation and framing.',
    category: 'Edit',
    accepts: ['image'],
    icon: RotateCw,
    multi: true,
    batchMode: 'perFile',
    engine: 'image',
    fields: [
      {
        type: 'segmented',
        key: 'rotate',
        label: 'Rotate clockwise',
        default: '90',
        options: [
          { value: '0', label: '0°' },
          { value: '90', label: '90°' },
          { value: '180', label: '180°' },
          { value: '270', label: '270°' },
        ],
      },
      { type: 'toggle', key: 'flipH', label: 'Flip horizontally', default: false },
      { type: 'toggle', key: 'flipV', label: 'Flip vertically', default: false },
      {
        type: 'segmented',
        key: 'format',
        label: 'Output format',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Keep' },
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
          { value: 'webp', label: 'WebP' },
        ],
      },
      { type: 'slider', key: 'quality', label: 'Quality', min: 40, max: 100, default: 90, format: 'percent', showIf: (o) => o.format !== 'png' },
    ],
    run: ({ file, options, report }) => runImageTransform('rotate-flip-images', file, options, report),
  },
  {
    id: 'image-filters',
    name: 'Image filters',
    blurb: 'Apply a considered color grade — mono, sepia, vivid, cool, warm, or faded — with adjustable strength.',
    category: 'Edit',
    accepts: ['image'],
    icon: SlidersHorizontal,
    multi: true,
    batchMode: 'perFile',
    engine: 'image',
    fields: [
      {
        type: 'segmented',
        key: 'preset',
        label: 'Look',
        default: 'vivid',
        options: [
          { value: 'vivid', label: 'Vivid' },
          { value: 'mono', label: 'Mono' },
          { value: 'sepia', label: 'Sepia' },
          { value: 'warm', label: 'Warm' },
          { value: 'cool', label: 'Cool' },
          { value: 'fade', label: 'Fade' },
        ],
      },
      { type: 'slider', key: 'intensity', label: 'Strength', min: 0, max: 100, default: 80, format: 'percent' },
      {
        type: 'segmented',
        key: 'format',
        label: 'Output format',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Keep' },
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
          { value: 'webp', label: 'WebP' },
        ],
      },
      { type: 'slider', key: 'quality', label: 'Quality', min: 40, max: 100, default: 90, format: 'percent', showIf: (o) => o.format !== 'png' },
    ],
    run: ({ file, options, report }) => runImageTransform('image-filters', file, options, report),
  },
  {
    id: 'image-border',
    name: 'Add border & frame',
    blurb: 'Give images breathing room with a solid frame, adjustable padding, and rounded corners.',
    category: 'Edit',
    accepts: ['image'],
    icon: Frame,
    multi: true,
    batchMode: 'perFile',
    engine: 'image',
    fields: [
      { type: 'number', key: 'padding', label: 'Frame width', default: 24, min: 2, max: 160, suffix: 'px' },
      { type: 'color', key: 'color', label: 'Frame color', default: '#f4efe4' },
      { type: 'number', key: 'radius', label: 'Corner radius', default: 24, min: 0, max: 160, suffix: 'px' },
      {
        type: 'segmented',
        key: 'format',
        label: 'Output format',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Keep' },
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
          { value: 'webp', label: 'WebP' },
        ],
      },
      { type: 'slider', key: 'quality', label: 'Quality', min: 40, max: 100, default: 90, format: 'percent', showIf: (o) => o.format !== 'png' },
    ],
    run: ({ file, options, report }) => runImageTransform('image-border', file, options, report),
  },
  {
    id: 'pixelate-image',
    name: 'Pixelate image',
    blurb: 'Hide faces, names, or account numbers with a mosaic strong enough to obscure the details.',
    category: 'Edit',
    accepts: ['image'],
    icon: Regex,
    multi: true,
    batchMode: 'perFile',
    engine: 'image',
    fields: [
      { type: 'slider', key: 'blockSize', label: 'Mosaic block size', min: 4, max: 64, default: 16, format: 'px', help: 'Larger blocks hide more detail.' },
      {
        type: 'segmented',
        key: 'format',
        label: 'Output format',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Keep' },
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
          { value: 'webp', label: 'WebP' },
        ],
      },
      { type: 'slider', key: 'quality', label: 'Quality', min: 40, max: 100, default: 90, format: 'percent', showIf: (o) => o.format !== 'png' },
    ],
    run: ({ file, options, report }) => runImageTransform('pixelate-image', file, options, report),
  },
];

export const TOOLS: ToolDef[] = toolList;

export function getTool(id: string | undefined): ToolDef | undefined {
  return TOOLS.find((tool) => tool.id === id);
}

export const TOOL_CATEGORIES: ('All' | 'Organize' | 'Optimize' | 'Convert' | 'Edit')[] = [
  'All',
  'Organize',
  'Optimize',
  'Convert',
  'Edit',
];

/* ------------------------------ Job runner ------------------------------ */

/**
 * Runs a PixelLab tool through the shared queue so progress, downloads, and
 * errors live in one place across every studio.
 */
export async function runToolBatch(tool: ToolDef, files: File[], options: ToolOptions): Promise<void> {
  const jobs = useJobStore.getState();
  if (files.length === 0) return;

  const runOne = async (file: File, label: string, batchFiles: File[]) => {
    const jobId = jobs.addJob({
      inputName: label,
      inputSize: batchFiles.reduce((sum, f) => sum + f.size, 0),
      module: 'pixellab',
      toolId: tool.id,
      toolLabel: tool.name,
    });
    const report = (pct: number) => useJobStore.getState().updateJob(jobId, { progress: Math.max(0, Math.min(99, pct)) });
    useJobStore.getState().updateJob(jobId, { status: 'processing', progress: 2 });
    try {
      const output = await tool.run({ files: batchFiles, file, options: { ...options }, report });
      useJobStore.getState().completeJob(jobId, output);
    } catch (error) {
      useJobStore
        .getState()
        .failJob(jobId, error instanceof Error ? error.message : 'This file could not be processed.');
    }
  };

  if (tool.batchMode === 'single') {
    const label =
      files.length > 1
        ? `${files.length} ${tool.accepts[0] === 'image' ? 'images' : 'files'}`
        : files[0].name;
    await runOne(files[0], label, files);
    return;
  }

  for (const file of files) {
    await runOne(file, file.name, [file]);
  }
}

/** Tool id heuristic for smart handoff from the dashboard. */
export function recommendPixelTool(files: File[]): string {
  const kinds = files.map((f) => extOf(f.name));
  if (kinds.length > 1) {
    if (kinds.every((e) => e === 'pdf')) return 'merge-pdf';
    if (kinds.every((e) => ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'].includes(e))) return 'images-to-pdf';
  }
  const ext = kinds[0] ?? '';
  if (ext === 'pdf') return 'compress-pdf';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'].includes(ext)) return 'resize-images';
  return 'merge-pdf';
}

