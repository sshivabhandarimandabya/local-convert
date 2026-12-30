export type FileKind =
  | 'image'
  | 'audio'
  | 'video'
  | 'pdf'
  | 'document'
  | 'spreadsheet'
  | 'code'
  | 'archive'
  | 'other';

export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];
export const AUDIO_EXTS = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus'];
export const VIDEO_EXTS = ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'ogv'];
export const DOC_EXTS = ['pdf', 'docx', 'md', 'markdown', 'html', 'htm', 'txt', 'text'];
export const SHEET_EXTS = ['csv', 'tsv', 'xlsx'];
export const CODE_EXTS = [
  'js',
  'jsx',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'json',
  'css',
  'scss',
  'less',
  'html',
  'htm',
  'md',
  'markdown',
  'yaml',
  'yml',
];
export const ARCHIVE_EXTS = ['zip', 'rar', 'tar'];
export const PDF_EXTS = ['pdf'];

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  tar: 'application/x-tar',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  opus: 'audio/opus',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  txt: 'text/plain',
  md: 'text/markdown',
  html: 'text/html',
  htm: 'text/html',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  js: 'text/javascript',
  ts: 'text/typescript',
  tsx: 'text/typescript',
  jsx: 'text/javascript',
  css: 'text/css',
  scss: 'text/x-scss',
  yaml: 'text/yaml',
  yml: 'text/yaml',
};

export function extOf(name: string): string {
  const clean = name.split(/[?#]/)[0];
  const idx = clean.lastIndexOf('.');
  if (idx < 0) return '';
  return clean.slice(idx + 1).toLowerCase();
}

export function stripExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
}

export function baseName(name: string): string {
  return name.replace(/^.*[\\/]/, '');
}

export function mimeForName(name: string, fallback = 'application/octet-stream'): string {
  return MIME_BY_EXT[extOf(name)] ?? fallback;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[i]}`;
}

export function formatTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function classifyName(name: string): FileKind {
  const ext = extOf(name);
  if (ext === 'pdf') return 'pdf';
  if (IMAGE_EXTS.includes(ext)) return 'image';
  if (AUDIO_EXTS.includes(ext)) return 'audio';
  if (VIDEO_EXTS.includes(ext)) return 'video';
  if (SHEET_EXTS.includes(ext)) return 'spreadsheet';
  if (ARCHIVE_EXTS.includes(ext)) return 'archive';
  // Formats like .html and .md serve both code and document flows.
  if (['md', 'markdown', 'html', 'htm'].includes(ext)) return 'document';
  if (CODE_EXTS.includes(ext)) return 'code';
  if (DOC_EXTS.includes(ext)) return 'document';
  return 'other';
}

export function kindLabel(kind: FileKind): string {
  switch (kind) {
    case 'image':
      return 'Image';
    case 'audio':
      return 'Audio';
    case 'video':
      return 'Video';
    case 'pdf':
      return 'PDF';
    case 'document':
      return 'Document';
    case 'spreadsheet':
      return 'Spreadsheet';
    case 'code':
      return 'Code';
    case 'archive':
      return 'Archive';
    default:
      return 'File';
  }
}

export function acceptAttr(exts: string[]): string {
  return exts.map((ext) => `.${ext}`).join(',');
}

export function matchesExts(file: File, exts: string[]): boolean {
  const ext = extOf(file.name);
  if (exts.includes(ext)) return true;
  const kind = classifyName(file.name);
  if (kind === 'image' && exts.includes('image')) return true;
  if (kind === 'pdf' && exts.includes('pdf')) return true;
  return false;
}

export function makeBlob(bytes: Uint8Array | ArrayBuffer | string, mime: string): Blob {
  if (typeof bytes === 'string') return new Blob([bytes], { type: mime });
  if (bytes instanceof ArrayBuffer) return new Blob([bytes], { type: mime });
  // Copy into a fresh ArrayBuffer so TypeScript's ArrayBufferLike is never SharedArrayBuffer.
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: mime });
}

export function uid(prefix = 'id'): string {
  const raw =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${raw}`;
}

export async function fileBytes(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return { r: 255, g: 255, b: 255 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Natural pixel size for any raster image (falls back to 0×0 if it cannot decode). */
export async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  try {
    const bitmap = await createImageBitmap(file);
    const result = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return result;
  } catch {
    return { width: 0, height: 0 };
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Something went wrong while processing this file.';
}

export function friendlyToolError(error: unknown, fallback = 'This file could not be processed.'): string {
  const message = errorMessage(error);
  if (/password/i.test(message)) {
    return 'That password did not open the file. Check it and try again.';
  }
  if (/encrypted|unsupported|not a|invalid|corrupt/i.test(message)) {
    return `${fallback} ${message}`.trim();
  }
  return message || fallback;
}

export function parsePageRanges(input: string, pageCount: number): number[] {
  const text = input.trim();
  if (!text) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const pages = new Set<number>();
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (!m) throw new Error(`"${part}" is not a page number or range. Use forms like 1, 3-5.`);
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : start;
    if (start < 1 || end < 1) throw new Error('Page numbers start at 1.');
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    for (let p = lo; p <= hi; p += 1) {
      if (p > pageCount) throw new Error(`Page ${p} is past the end of this ${pageCount}-page file.`);
      pages.add(p);
    }
  }
  return [...pages].sort((a, b) => a - b);
}

export function pageRangesToGroups(input: string, pageCount: number): number[][] {
  const text = input.trim();
  if (!text) return [Array.from({ length: pageCount }, (_, i) => i + 1)];
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => parsePageRanges(part, pageCount));
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
