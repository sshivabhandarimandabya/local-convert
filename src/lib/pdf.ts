import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type { PDFDocumentProxy, PDFPageProxy };

/** Always hand pdf.js its own copy; it transfers the buffer to its worker. */
export async function openPdf(source: Blob | Uint8Array | ArrayBuffer): Promise<PDFDocumentProxy> {
  let bytes: Uint8Array;
  if (source instanceof Blob) {
    bytes = new Uint8Array(await source.arrayBuffer());
  } else if (source instanceof ArrayBuffer) {
    bytes = new Uint8Array(source.slice(0));
  } else {
    bytes = source.slice();
  }
  if (bytes.byteLength === 0) throw new Error('This file is empty.');
  const task = pdfjsLib.getDocument({ data: bytes });
  return task.promise;
}

export async function renderPdfPage(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  scale: number,
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('This browser cannot create a 2D canvas.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, viewport }).promise;
  page.cleanup();
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The canvas could not be encoded.'))),
      mime,
      quality,
    );
  });
}

export async function renderPdfPageDataUrl(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  targetWidth = 720,
  mime: 'image/jpeg' | 'image/png' = 'image/jpeg',
  quality = 0.86,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const page = await pdf.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(3, Math.max(0.3, targetWidth / base.width));
  page.cleanup();
  const canvas = await renderPdfPage(pdf, pageNumber, scale);
  const dataUrl = mime === 'image/jpeg' ? canvas.toDataURL(mime, quality) : canvas.toDataURL(mime);
  return { dataUrl, width: canvas.width, height: canvas.height };
}

export interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName?: string;
  hasEOL?: boolean;
}

export async function getPageTextItems(page: PDFPageProxy): Promise<PdfTextItem[]> {
  const content = await page.getTextContent();
  const items: PdfTextItem[] = [];
  for (const raw of content.items) {
    if ('str' in raw) {
      items.push({
        str: raw.str,
        transform: raw.transform,
        width: raw.width,
        height: raw.height,
        fontName: raw.fontName,
        hasEOL: raw.hasEOL,
      });
    }
  }
  return items;
}

export async function extractPdfText(file: Blob): Promise<string[]> {
  const pdf = await openPdf(file);
  try {
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      let text = '';
      let lastY: number | null = null;
      for (const raw of content.items) {
        if (!('str' in raw)) continue;
        const str = raw.str;
        const y = raw.transform[5];
        if (lastY !== null && Math.abs(y - lastY) > 2) text += '\n';
        else if (text && !text.endsWith('\n') && !text.endsWith(' ') && str && !str.startsWith(' ')) text += ' ';
        text += str;
        if (raw.hasEOL) text += '\n';
        lastY = y;
      }
      pages.push(
        text
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim(),
      );
      page.cleanup();
    }
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function pdfPageSizes(file: Blob): Promise<{ width: number; height: number }[]> {
  const pdf = await openPdf(file);
  try {
    const sizes: { width: number; height: number }[] = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      sizes.push({ width: vp.width, height: vp.height });
      page.cleanup();
    }
    return sizes;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
