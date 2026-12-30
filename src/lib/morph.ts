import type { OutputFile } from '../types';
import {
  ARCHIVE_EXTS,
  AUDIO_EXTS,
  CODE_EXTS,
  DOC_EXTS,
  SHEET_EXTS,
  VIDEO_EXTS,
  classifyName,
  extOf,
  makeBlob,
  stripExt,
} from './files';
import type { FileKind } from './files';
import { transformImage, extensionForMime } from './imageEngine';
import {
  convertDocument,
  DOC_OUTPUT_META,
  type DocumentOutputFormat,
} from './documents';
import {
  formatCode,
  highlightCode,
  highlightedStandaloneHtml,
  codeLanguageForFile,
  type CodeLanguage,
} from './code';
import {
  convertAudio,
  extractAudioFromVideo,
  extractVideoFrame,
  type AudioFormat,
} from './audio';
import { readSpreadsheet, rowsToJson, toDelimited, toXLSXBlob } from './spreadsheet';
import {
  createZip,
  extractArchive,
  packEntries,
  type ArchiveEntry,
} from './archive';

export type MorphFlow = 'image' | 'audio' | 'video' | 'document' | 'spreadsheet' | 'code' | 'archive';

export const MORPH_FLOW_ORDER: MorphFlow[] = [
  'image',
  'document',
  'spreadsheet',
  'audio',
  'video',
  'code',
  'archive',
];

export const FLOW_META: Record<
  MorphFlow,
  { label: string; plural: string; hint: string; accent: string }
> = {
  image: { label: 'Image', plural: 'Images', hint: 'PNG, JPG, WebP, GIF, BMP, AVIF', accent: '#6fd6c2' },
  document: { label: 'Document', plural: 'Documents', hint: 'PDF, DOCX, MD, HTML, TXT', accent: '#a99bff' },
  spreadsheet: { label: 'Spreadsheet', plural: 'Spreadsheets', hint: 'CSV, TSV, XLSX', accent: '#f0ce7a' },
  audio: { label: 'Audio', plural: 'Audio', hint: 'MP3, WAV, OGG, M4A, FLAC, AAC, OPUS', accent: '#ff8a64' },
  video: { label: 'Video', plural: 'Video', hint: 'MP4, WebM, MOV, MKV, AVI', accent: '#ff8a64' },
  code: { label: 'Code', plural: 'Code', hint: 'JS, TS, JSON, CSS, SCSS, YAML, HTML, MD', accent: '#a99bff' },
  archive: { label: 'Archive', plural: 'Archives', hint: 'ZIP, RAR, TAR', accent: '#c2d2cc' },
};

export function flowForFile(file: File): MorphFlow | null {
  const name = file.name.toLowerCase();
  const ext = extOf(name);
  const kind: FileKind = classifyName(name);
  if (kind === 'image') return 'image';
  if (kind === 'audio' || AUDIO_EXTS.includes(ext)) return 'audio';
  if (kind === 'video' || VIDEO_EXTS.includes(ext)) return 'video';
  if (kind === 'pdf' || kind === 'document' || DOC_EXTS.includes(ext)) return 'document';
  if (kind === 'spreadsheet' || SHEET_EXTS.includes(ext)) return 'spreadsheet';
  if (kind === 'archive' || ARCHIVE_EXTS.includes(ext)) return 'archive';
  if (kind === 'code' && CODE_EXTS.includes(ext)) return 'code';
  return null;
}

export const MORPH_ACCEPT = '.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.pdf,.docx,.md,.markdown,.html,.htm,.txt,.csv,.tsv,.xlsx,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus,.mp4,.webm,.mov,.mkv,.avi,.m4v,.js,.jsx,.mjs,.cjs,.ts,.tsx,.json,.css,.scss,.less,.yaml,.yml,.zip,.rar,.tar';

export interface MorphSettings {
  image: { format: 'png' | 'jpeg' | 'webp'; quality: number };
  audio: { format: AudioFormat; bitrate: number; normalize: boolean };
  video: {
    action: 'frame-png' | 'frame-jpeg' | 'mp3' | 'wav' | 'ogg';
    timestamp: number;
    bitrate: number;
    normalize: boolean;
  };
  document: { format: DocumentOutputFormat };
  spreadsheet: { format: 'xlsx' | 'csv' | 'tsv' | 'json' };
  code: {
    format: boolean;
    language: CodeLanguage | 'auto';
    singleQuote: boolean;
    semi: boolean;
    printWidth: number;
    exportAs: 'source' | 'html' | 'txt';
  };
  archive: { password: string; repackFormat: 'zip' | 'tar'; repackPassword: string };
}

export const DEFAULT_MORPH_SETTINGS: MorphSettings = {
  image: { format: 'webp', quality: 90 },
  audio: { format: 'mp3', bitrate: 192, normalize: true },
  video: { action: 'frame-png', timestamp: 1, bitrate: 192, normalize: false },
  document: { format: 'pdf' },
  spreadsheet: { format: 'xlsx' },
  code: {
    format: true,
    language: 'auto',
    singleQuote: false,
    semi: true,
    printWidth: 80,
    exportAs: 'source',
  },
  archive: { password: '', repackFormat: 'zip', repackPassword: '' },
};

export interface FormatChoice<T extends string> {
  value: T;
  label: string;
  recommended: boolean;
}

export function documentChoices(file: File): FormatChoice<DocumentOutputFormat>[] {
  const ext = extOf(file.name);
  if (ext === 'pdf') {
    return [{ value: 'txt', label: 'Plain text', recommended: true }];
  }
  const all: DocumentOutputFormat[] = ['pdf', 'html', 'markdown', 'txt'];
  const rec = recommendedDocumentFormat(ext);
  return all.map((format) => ({
    value: format,
    label: DOC_OUTPUT_META[format].label,
    recommended: format === rec,
  }));
}

export function recommendedDocumentFormat(ext: string): DocumentOutputFormat {
  if (ext === 'docx') return 'pdf';
  if (ext === 'md' || ext === 'markdown') return 'html';
  if (ext === 'html' || ext === 'htm') return 'pdf';
  return 'pdf';
}

export function recommendedImageFormat(ext: string): 'png' | 'jpeg' | 'webp' {
  if (ext === 'webp') return 'png';
  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png') return 'webp';
  return 'png';
}

export function recommendedAudioFormat(ext: string): AudioFormat {
  return ext === 'mp3' ? 'wav' : 'mp3';
}

export function recommendedSpreadsheetFormat(ext: string): 'xlsx' | 'csv' | 'tsv' | 'json' {
  return ext === 'csv' || ext === 'tsv' ? 'xlsx' : 'csv';
}

/** Apply smart format picks for a newly added batch, leaving user-tuned settings alone. */
export function smartSettingsFor(flow: MorphFlow, file: File, current: MorphSettings): MorphSettings {
  const ext = extOf(file.name);
  if (flow === 'image') return { ...current, image: { ...current.image, format: recommendedImageFormat(ext) } };
  if (flow === 'audio') {
    const format = recommendedAudioFormat(ext);
    return { ...current, audio: { ...current.audio, format, normalize: format !== 'wav' ? current.audio.normalize : true } };
  }
  if (flow === 'document') {
    return { ...current, document: { format: recommendedDocumentFormat(ext) } };
  }
  if (flow === 'spreadsheet') {
    return { ...current, spreadsheet: { format: recommendedSpreadsheetFormat(ext) } };
  }
  return current;
}

export interface UnpackedArchive {
  sourceName: string;
  format: 'zip' | 'rar' | 'tar';
  entries: ArchiveEntry[];
}

export interface MorphConvertCallbacks {
  onArchiveEntries?: (result: UnpackedArchive) => void;
}

export async function convertMorphFile(
  flow: MorphFlow,
  file: File,
  settings: MorphSettings,
  report: (pct: number) => void,
  callbacks: MorphConvertCallbacks = {},
): Promise<OutputFile> {
  const base = stripExt(file.name);
  const ext = extOf(file.name);
  report(8);

  if (flow === 'image') {
    const { format, quality } = settings.image;
    const result = await transformImage(file, { format, quality: quality / 100 });
    report(95);
    const outExt = extensionForMime(result.mime, ext || 'png');
    return {
      name: outExt === ext ? `${base}-converted.${outExt}` : `${base}.${outExt}`,
      mime: result.mime,
      blob: result.blob,
    };
  }

  if (flow === 'audio') {
    const { format, bitrate, normalize } = settings.audio;
    const blob = await convertAudio(file, { format, bitrate, normalize }, (p) => report(12 + p * 0.82));
    return { name: `${base}.${format}`, mime: blob.type || `audio/${format}`, blob };
  }

  if (flow === 'video') {
    const { action, timestamp, bitrate, normalize } = settings.video;
    if (action === 'frame-png' || action === 'frame-jpeg') {
      const frameFormat = action === 'frame-jpeg' ? 'jpeg' : 'png';
      const blob = await extractVideoFrame(file, timestamp, frameFormat, (p) => report(12 + p * 0.82));
      return {
        name: `${base}-frame-${String(Math.max(0, timestamp)).replace('.', '_')}s.${frameFormat === 'jpeg' ? 'jpg' : 'png'}`,
        mime: frameFormat === 'jpeg' ? 'image/jpeg' : 'image/png',
        blob,
      };
    }
    const audioFormat = action as AudioFormat;
    const blob = await extractAudioFromVideo(
      file,
      { format: audioFormat, bitrate, normalize },
      (p) => report(12 + p * 0.82),
    );
    return { name: `${base}.${audioFormat}`, mime: blob.type || `audio/${audioFormat}`, blob };
  }

  if (flow === 'document') {
    const result = await convertDocument(file, settings.document.format);
    report(94);
    return { name: `${base}.${result.ext}`, mime: result.mime, blob: result.blob };
  }

  if (flow === 'spreadsheet') {
    const { rows } = await readSpreadsheet(file);
    report(45);
    const format = settings.spreadsheet.format;
    if (format === 'xlsx') {
      const blob = await toXLSXBlob(rows, base.slice(0, 31) || 'Sheet1');
      return { name: `${base}.xlsx`, mime: blob.type, blob };
    }
    if (format === 'json') {
      return { name: `${base}.json`, mime: 'application/json', blob: makeBlob(rowsToJson(rows), 'application/json') };
    }
    const delimiter = format === 'tsv' ? '\t' : ',';
    const text = toDelimited(rows, delimiter);
    return {
      name: `${base}.${format}`,
      mime: format === 'tsv' ? 'text/tab-separated-values' : 'text/csv',
      blob: makeBlob(text, format === 'tsv' ? 'text/tab-separated-values' : 'text/csv'),
    };
  }

  if (flow === 'code') {
    const cfg = settings.code;
    const language = cfg.language === 'auto' ? codeLanguageForFile(file.name) : cfg.language;
    const source = await file.text();
    let output = source;
    let formatted = false;
    if (cfg.format) {
      if (!language) throw new Error('Prettier formatting is not available for this file type. Turn formatting off or pick a language.');
      report(25);
      output = await formatCode(source, language, {
        singleQuote: cfg.singleQuote,
        semi: cfg.semi,
        printWidth: cfg.printWidth,
      });
      report(65);
      formatted = true;
    }
    if (cfg.exportAs === 'html') {
      const lang = language ?? 'babel';
      const html = highlightedStandaloneHtml(file.name, highlightCode(output, lang), lang);
      return { name: `${base}-highlight.html`, mime: 'text/html', blob: makeBlob(html, 'text/html') };
    }
    if (cfg.exportAs === 'txt') {
      return { name: `${base}.txt`, mime: 'text/plain', blob: makeBlob(output, 'text/plain') };
    }
    const outExt = ext || 'txt';
    return {
      name: formatted ? `${base}-formatted.${outExt}` : `${base}-copy.${outExt}`,
      mime: file.type || 'text/plain',
      blob: makeBlob(output, file.type || 'text/plain'),
    };
  }

  // Archives: unpack to memory, hand the listing to the page, and bundle a ZIP download.
  const password = settings.archive.password || undefined;
  report(16);
  const listing = await extractArchive(file, password);
  report(62);
  callbacks.onArchiveEntries?.({
    sourceName: file.name,
    format: listing.format,
    entries: listing.entries,
  });
  const safeEntries = listing.entries.map((entry) => ({ path: entry.path, data: entry.data }));
  if (safeEntries.length === 0) {
    safeEntries.push({ path: 'README.txt', data: new TextEncoder().encode('This archive contained no files.') });
  }
  const zip = await createZip(safeEntries);
  report(94);
  return { name: `${base}-extracted.zip`, mime: 'application/zip', blob: zip };
}

export async function repackArchive(
  unpacked: UnpackedArchive,
  format: 'zip' | 'tar',
  password: string,
): Promise<OutputFile> {
  const blob = await packEntries(
    unpacked.entries.map((entry) => ({ path: entry.path, data: entry.data })),
    format,
    format === 'zip' ? password || undefined : undefined,
  );
  const base = stripExt(unpacked.sourceName);
  return {
    name: `${base}-repacked.${format}`,
    mime: format === 'zip' ? 'application/zip' : 'application/x-tar',
    blob,
  };
}
