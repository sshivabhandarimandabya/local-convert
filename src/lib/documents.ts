import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import DOMPurify, { type Config } from 'dompurify';
import { marked } from 'marked';
import TurndownService from 'turndown';
import mammoth from 'mammoth';
import { baseName, extOf, makeBlob } from './files';
import { extractPdfText } from './pdf';

export type DocumentOutputFormat = 'pdf' | 'html' | 'markdown' | 'txt';

export const DOC_OUTPUT_META: Record<DocumentOutputFormat, { label: string; ext: string; mime: string }> = {
  pdf: { label: 'PDF', ext: 'pdf', mime: 'application/pdf' },
  html: { label: 'HTML', ext: 'html', mime: 'text/html' },
  markdown: { label: 'Markdown', ext: 'md', mime: 'text/markdown' },
  txt: { label: 'Plain text', ext: 'txt', mime: 'text/plain' },
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Embedded raster data URIs never touch the network. Anything else is skipped. */
const EMBEDDED_IMAGE_DATA = /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif);/i;

function stripRemoteImages(root: ParentNode): void {
  root.querySelectorAll('img').forEach((img) => {
    const src = (img.getAttribute('src') ?? '').trim();
    img.removeAttribute('srcset');
    if (EMBEDDED_IMAGE_DATA.test(src)) return;
    const alt = (img.getAttribute('alt') ?? '').trim();
    let source = '';
    if (src) {
      try {
        const url = new URL(src, 'https://local.invalid');
        source = url.host === 'local.invalid' ? 'local file path' : url.host;
      } catch {
        source = '';
      }
    }
    const notice = document.createElement('span');
    notice.textContent = `[Image${alt ? `: ${alt}` : ''} skipped - only embedded images load offline${source ? ` (${source})` : ''}]`;
    img.replaceWith(notice);
  });
}

/**
 * Sanitise HTML and remove every image the browser would fetch over the network.
 * Remote and relative image URLs become a plain text notice; embedded data images stay.
 */
function sanitizeWithLocalImages(html: string, config: Config): string {
  const fragment = DOMPurify.sanitize(html, {
    ...config,
    RETURN_DOM_FRAGMENT: true,
  }) as unknown as DocumentFragment;
  stripRemoteImages(fragment);
  const holder = document.createElement('div');
  holder.appendChild(fragment);
  return holder.innerHTML;
}

export function sanitizeHtml(html: string): string {
  return sanitizeWithLocalImages(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target'],
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'meta', 'link', 'base'],
    FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick', 'srcdoc'],
  });
}

export function sanitizeEditorHtml(html: string): string {
  return sanitizeWithLocalImages(html, {
    USE_PROFILES: { html: true },
    ALLOWED_TAGS: [
      'p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'sub', 'sup',
      'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'font', 'img',
    ],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'face', 'color', 'size', 'style', 'colspan', 'rowspan'],
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'button'],
    ALLOW_DATA_ATTR: false,
  });
}

export function markdownToHtml(markdown: string): string {
  marked.setOptions({ gfm: true, breaks: false });
  const parsed = marked.parse(markdown, { async: false });
  return sanitizeHtml(typeof parsed === 'string' ? parsed : '');
}

export function textToHtmlBody(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
}

export function wrapHtmlDocument(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; background: #f4f1ea; color: #1d2624; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.65; }
  article { max-width: 760px; margin: 0 auto; padding: 56px 28px 80px; background: #fffdf8; min-height: 100vh; box-sizing: border-box; box-shadow: 0 0 60px rgba(20, 30, 25, 0.08); }
  h1, h2, h3, h4 { line-height: 1.15; color: #13201d; margin: 1.4em 0 0.5em; }
  h1 { font-size: 2.1rem; margin-top: 0; }
  h2 { font-size: 1.5rem; }
  h3 { font-size: 1.2rem; }
  p { margin: 0 0 1em; }
  a { color: #1b63b8; }
  img { max-width: 100%; height: auto; border-radius: 6px; }
  blockquote { margin: 0 0 1em; padding: 0.2em 0 0.2em 1em; border-left: 3px solid #d9cdb4; color: #55605c; }
  pre { background: #f1ede3; padding: 1em; border-radius: 8px; overflow: auto; font-size: 0.88rem; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 1.2em; }
  th, td { border: 1px solid #d8d2c4; padding: 0.45em 0.6em; text-align: left; }
  th { background: #f1ece0; }
  hr { border: 0; border-top: 1px solid #ddd6c8; margin: 2em 0; }
  @media print { body { background: #fff; } article { box-shadow: none; padding: 0; } }
</style>
</head>
<body>
<article>
${bodyHtml}
</article>
</body>
</html>`;
}

export function htmlToPlainText(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${sanitizeHtml(html)}</body>`, 'text/html');
  const blocks = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'PRE', 'TR', 'TABLE', 'UL', 'OL', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'HR']);
  let out = '';
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? '';
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE') return;
    if (tag === 'BR') {
      out += '\n';
      return;
    }
    const isBlock = blocks.has(tag);
    if (isBlock && out && !out.endsWith('\n')) out += '\n';
    for (const child of Array.from(el.childNodes)) walk(child);
    if (tag === 'TD' || tag === 'TH') out += '\t';
    if (isBlock) {
      out = out.replace(/[ \t]+$/gm, '');
      if (!out.endsWith('\n')) out += '\n';
      if (tag === 'P' || tag.startsWith('H') || tag === 'BLOCKQUOTE' || tag === 'TR' || tag === 'PRE') out += '\n';
    }
  };
  for (const child of Array.from(doc.body.childNodes)) walk(child);
  return out
    .replace(/\t+\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function htmlToMarkdown(html: string): string {
  const service = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
  });
  service.keep(['table']);
  return service.turndown(sanitizeHtml(html));
}

export async function docxToHtml(file: Blob): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      styleMap: [
        "p[style-name='Title'] => h1:fresh",
        "p[style-name='Subtitle'] => p.subtitle:fresh",
      ],
    },
  );
  return sanitizeHtml(result.value || '<p></p>');
}

/**
 * Standard PDF fonts only cover WinAnsi characters. Map common typographic
 * punctuation and replace unsupported symbols so PDF export never crashes.
 */
const TYPOGRAPHIC_MAP: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': ',',
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u2013': '-',
  '\u2014': '--',
  '\u2026': '...',
  '\u2022': '-',
  '\u20AC': 'EUR',
  '\u2122': 'TM',
  '\u00A0': ' ',
  '\u2192': '->',
  '\u2190': '<-',
  '\u00D7': 'x',
  '\u00B7': '-',
};

export function toPdfSafeText(text: string): string {
  let out = '';
  for (const ch of text.replace(/\r\n?/g, '\n')) {
    if (ch === '\n') {
      out += '\n';
      continue;
    }
    const mapped = TYPOGRAPHIC_MAP[ch];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }
    const code = ch.codePointAt(0) ?? 63;
    if (code >= 32 && code <= 126) out += ch;
    else if (code >= 160 && code <= 255) out += ch;
    else out += '?';
  }
  return out;
}

export interface TextPdfOptions {
  title?: string;
  fontSize?: number;
  margin?: number;
  lineHeight?: number;
}

/** Clean, readable A4 PDF from plain text. Text wraps word-by-word and paginates. */
export async function textToPdfBlob(text: string, options: TextPdfOptions = {}): Promise<Blob> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageW = 595.28;
  const pageH = 841.89;
  const margin = options.margin ?? 56;
  const fontSize = options.fontSize ?? 10.5;
  const lineHeight = options.lineHeight ?? 16.5;
  const maxWidth = pageW - margin * 2;
  const safe = toPdfSafeText(text).trim();
  if (options.title) pdf.setTitle(toPdfSafeText(options.title));
  pdf.setCreator('LocalConvert Studio');
  pdf.setProducer('LocalConvert Studio (pdf-lib)');

  const lines = safe.split('\n');
  const wrapped: { text: string; bold: boolean; gap: number }[] = [];
  for (const rawLine of lines) {
    const line = rawLine.replace(/\t/g, '    ');
    if (line.trim() === '') {
      wrapped.push({ text: '', bold: false, gap: lineHeight * 0.55 });
      continue;
    }
    const isHeading = /^#{1,3}\s+/.test(line);
    const cleanedLine = line.replace(/^#{1,6}\s+/, '');
    const useBold = isHeading;
    const size = isHeading ? fontSize + 3 : fontSize;
    const useFont = useBold ? bold : font;
    const words = cleanedLine.split(/\s+/).filter(Boolean);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (useFont.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          wrapped.push({ text: current, bold: useBold, gap: lineHeight });
          current = '';
        }
        // Break a single word that is wider than the line.
        let chunk = '';
        for (const ch of word) {
          if (useFont.widthOfTextAtSize(chunk + ch, size) > maxWidth && chunk) {
            wrapped.push({ text: chunk, bold: useBold, gap: lineHeight });
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
    if (current) wrapped.push({ text: current, bold: useBold, gap: isHeading ? lineHeight + 6 : lineHeight });
  }

  let page = pdf.addPage([pageW, pageH]);
  let y = pageH - margin;
  let pageNumber = 1;
  const newPage = () => {
    page.drawText(String(pageNumber), {
      x: pageW - margin - 10,
      y: 28,
      size: 8.5,
      font,
      color: rgb(0.48, 0.52, 0.5),
    });
    page = pdf.addPage([pageW, pageH]);
    pageNumber += 1;
    y = pageH - margin;
  };
  for (const item of wrapped) {
    const size = item.bold ? fontSize + 3 : fontSize;
    const needed = item.text === '' ? item.gap : Math.max(item.gap, size + 4);
    if (y - needed < margin + 26) newPage();
    if (item.text !== '') {
      page.drawText(item.text, {
        x: margin,
        y: y - size,
        size,
        font: item.bold ? bold : font,
        color: rgb(0.11, 0.15, 0.14),
      });
      y -= item.gap;
    } else {
      y -= item.gap;
    }
  }
  page.drawText(String(pageNumber), {
    x: pageW - margin - 10,
    y: 28,
    size: 8.5,
    font,
    color: rgb(0.48, 0.52, 0.5),
  });
  const bytes = await pdf.save();
  return makeBlob(bytes, 'application/pdf');
}

export async function extractDocumentText(file: File): Promise<string> {
  const ext = extOf(file.name);
  if (ext === 'pdf') {
    const pages = await extractPdfText(file);
    return pages.map((p, i) => `Page ${i + 1}\n\n${p}`).join('\n\n');
  }
  if (ext === 'docx') {
    return htmlToPlainText(await docxToHtml(file));
  }
  if (ext === 'md' || ext === 'markdown') {
    return htmlToPlainText(markdownToHtml(await file.text()));
  }
  if (ext === 'html' || ext === 'htm') {
    return htmlToPlainText(await file.text());
  }
  return file.text();
}

export interface DocumentPreview {
  title: string;
  bodyHtml: string;
  plain: string;
  sourceExt: string;
}

/** Lightweight source preview for the converter UI. */
export async function previewDocument(file: File): Promise<DocumentPreview> {
  const ext = extOf(file.name);
  if (ext === 'docx') {
    const body = await docxToHtml(file);
    return { title: baseName(file.name), bodyHtml: body, plain: htmlToPlainText(body), sourceExt: ext };
  }
  if (ext === 'md' || ext === 'markdown') {
    const body = markdownToHtml(await file.text());
    return { title: baseName(file.name), bodyHtml: body, plain: htmlToPlainText(body), sourceExt: ext };
  }
  if (ext === 'html' || ext === 'htm') {
    const raw = await file.text();
    const wrapper = new DOMParser().parseFromString(raw, 'text/html');
    const body = sanitizeHtml(wrapper.body.innerHTML || raw);
    return { title: wrapper.title || baseName(file.name), bodyHtml: body, plain: htmlToPlainText(body), sourceExt: ext };
  }
  if (ext === 'pdf') {
    const pages = await extractPdfText(file);
    const plain = pages.map((p) => p).join('\n\n');
    const body = pages.map((p, i) => `<h3>Page ${i + 1}</h3><p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
    return { title: baseName(file.name), bodyHtml: body, plain, sourceExt: ext };
  }
  const text = await file.text();
  return { title: baseName(file.name), bodyHtml: textToHtmlBody(text), plain: text, sourceExt: ext };
}

export interface ConvertedDocument {
  blob: Blob;
  ext: string;
  mime: string;
  label: string;
}

export async function convertDocument(file: File, format: DocumentOutputFormat): Promise<ConvertedDocument> {
  const ext = extOf(file.name);
  const title = baseName(file.name);

  if (ext === 'pdf') {
    if (format !== 'txt') throw new Error('PDF input can be exported as plain text here. Use PDF tools for other formats.');
    const pages = await extractPdfText(file);
    const text = pages.map((p, i) => `--- Page ${i + 1} ---\n\n${p}`).join('\n\n');
    return { blob: makeBlob(text, 'text/plain'), ext: 'txt', mime: 'text/plain', label: 'Plain text' };
  }

  let bodyHtml = '';
  let plain = '';
  let markdown = '';
  if (ext === 'docx') {
    const raw = await docxToHtml(file);
    bodyHtml = raw;
    plain = htmlToPlainText(raw);
    markdown = htmlToMarkdown(raw);
  } else if (ext === 'md' || ext === 'markdown') {
    markdown = await file.text();
    bodyHtml = markdownToHtml(markdown);
    plain = htmlToPlainText(bodyHtml);
  } else if (ext === 'html' || ext === 'htm') {
    const raw = await file.text();
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    bodyHtml = sanitizeHtml(doc.body.innerHTML);
    plain = htmlToPlainText(bodyHtml) || doc.body.textContent?.trim() || '';
    markdown = htmlToMarkdown(bodyHtml);
  } else {
    plain = await file.text();
    bodyHtml = textToHtmlBody(plain);
    markdown = plain;
  }

  if (format === 'html') {
    const html = wrapHtmlDocument(title, bodyHtml);
    return { blob: makeBlob(html, 'text/html'), ext: 'html', mime: 'text/html', label: 'HTML' };
  }
  if (format === 'markdown') {
    return { blob: makeBlob(markdown, 'text/markdown'), ext: 'md', mime: 'text/markdown', label: 'Markdown' };
  }
  if (format === 'txt') {
    return { blob: makeBlob(plain, 'text/plain'), ext: 'txt', mime: 'text/plain', label: 'Plain text' };
  }
  const pdf = await textToPdfBlob(plain, { title });
  return { blob: pdf, ext: 'pdf', mime: 'application/pdf', label: 'PDF' };
}
