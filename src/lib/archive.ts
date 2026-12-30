import {
  BlobReader,
  BlobWriter,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
  configure,
} from '@zip.js/zip.js';
import { extOf, friendlyToolError } from './files';

configure({ useWebWorkers: false });

export interface ArchiveEntry {
  path: string;
  data: Uint8Array;
  size: number;
}

export interface ArchiveListing {
  format: 'zip' | 'rar' | 'tar';
  entries: ArchiveEntry[];
  encrypted: boolean;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function safeEntryPath(path: string): string {
  const cleaned = path
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
  return cleaned || 'file';
}

function archiveError(error: unknown): Error {
  const raw = error as { message?: string; reason?: string; name?: string } | null;
  const reason = raw?.reason ?? '';
  const msg = raw?.message ?? '';
  if (/ERAR_BAD_PASSWORD|ERR_INVALID_PASSWORD|wrong password|incorrect password/i.test(`${reason} ${msg}`)) {
    return new Error('That password is not correct for this archive.');
  }
  if (/ERAR_MISSING_PASSWORD|password.*required|encrypted/i.test(`${reason} ${msg}`)) {
    return new Error('This archive is encrypted. Enter its password to extract it.');
  }
  if (/ERAR_BAD_ARCHIVE|ERAR_UNKNOWN_FORMAT|not a rar/i.test(`${reason} ${msg}`)) {
    return new Error('This file is not a valid RAR archive.');
  }
  return new Error(msg || reason || 'The archive could not be read.');
}

/* ------------------------------ ZIP ------------------------------ */

export async function extractZip(blob: Blob, password?: string): Promise<{ entries: ArchiveEntry[]; encrypted: boolean }> {
  const reader = new ZipReader(new BlobReader(blob));
  try {
    let entries;
    try {
      entries = await reader.getEntries();
    } catch (error) {
      throw archiveError(error);
    }
    const files = entries.filter((entry) => !entry.directory);
    const out: ArchiveEntry[] = [];
    let encrypted = false;
    for (const entry of files) {
      try {
        const data = await entry.getData(new Uint8ArrayWriter(), password ? { password } : undefined);
        if (data.byteLength === 0 && entry.encrypted) encrypted = true;
        if (entry.encrypted) encrypted = true;
        out.push({ path: safeEntryPath(entry.filename), data, size: data.byteLength });
      } catch (error) {
        throw archiveError(error);
      }
    }
    return { entries: out, encrypted };
  } finally {
    try {
      await reader.close();
    } catch {
      // ignore close errors after a bad password
    }
  }
}

/**
 * Build a ZIP. When a password is given, zip.js encrypts every file with AES-256.
 */
export async function createZip(
  entries: { path: string; data: Uint8Array | string }[],
  password?: string,
): Promise<Blob> {
  const writer = new ZipWriter(
    new BlobWriter('application/zip'),
    password ? { password, encryptionStrength: 3 } : undefined,
  );
  for (const entry of entries) {
    const data = typeof entry.data === 'string' ? textEncoder.encode(entry.data) : entry.data;
    const reader = new Uint8ArrayReader(data);
    await writer.add(safeEntryPath(entry.path), reader, password ? { password } : undefined);
  }
  const data = await writer.close();
  return data instanceof Blob ? data : new Blob([data as BlobPart], { type: 'application/zip' });
}

/* ------------------------------ TAR ------------------------------ */

function writeOctal(view: Uint8Array, offset: number, length: number, value: number) {
  const str = Math.max(0, Math.floor(value)).toString(8).padStart(length - 1, '0').slice(-(length - 1));
  for (let i = 0; i < str.length; i += 1) view[offset + i] = str.charCodeAt(i);
  view[offset + length - 1] = 0;
}

function readString(view: Uint8Array, offset: number, length: number): string {
  let end = offset;
  const max = offset + length;
  while (end < max && view[end] !== 0) end += 1;
  return textDecoder.decode(view.subarray(offset, end)).trim();
}

export function createTar(entries: { path: string; data: Uint8Array | string }[]): Blob {
  const chunks: Uint8Array[] = [];
  const now = Math.floor(Date.now() / 1000);
  for (const entry of entries) {
    let data = typeof entry.data === 'string' ? textEncoder.encode(entry.data) : entry.data;
    const path = safeEntryPath(entry.path);
    // USTAR splits long paths into prefix + name.
    let name = path;
    let prefix = '';
    const bytes = textEncoder.encode(path);
    if (bytes.byteLength > 100) {
      const cut = path.lastIndexOf('/', Math.min(path.length - 1, 150));
      if (cut > 0) {
        prefix = path.slice(0, cut);
        name = path.slice(cut + 1);
      }
    }
    const nameBytes = textEncoder.encode(name).subarray(0, 100);
    const prefixBytes = textEncoder.encode(prefix).subarray(0, 155);
    const header = new Uint8Array(512);
    header.set(nameBytes, 0);
    writeOctal(header, 100, 8, 0o644);
    writeOctal(header, 108, 8, 0);
    writeOctal(header, 116, 8, 0);
    writeOctal(header, 124, 12, data.byteLength);
    writeOctal(header, 136, 12, now);
    header.fill(32, 148, 156);
    header[156] = 48; // '0' regular file
    header.set(textEncoder.encode('ustar'), 257);
    header[262] = 0;
    header[263] = 48;
    header[264] = 48;
    header.set(textEncoder.encode('localconvert'), 265);
    header.set(textEncoder.encode('localconvert'), 297);
    writeOctal(header, 329, 8, 0);
    writeOctal(header, 337, 8, 0);
    if (prefixBytes.byteLength) header.set(prefixBytes, 345);
    let checksum = 0;
    for (let i = 0; i < 512; i += 1) checksum += header[i];
    const check = checksum.toString(8).padStart(6, '0');
    for (let i = 0; i < 6; i += 1) header[148 + i] = check.charCodeAt(i);
    header[154] = 0;
    header[155] = 32;
    chunks.push(header);
    chunks.push(data);
    const remainder = data.byteLength % 512;
    if (remainder !== 0) chunks.push(new Uint8Array(512 - remainder));
    data = new Uint8Array(0);
  }
  chunks.push(new Uint8Array(1024)); // two empty end blocks
  return new Blob(chunks as BlobPart[], { type: 'application/x-tar' });
}

export async function extractTarAsync(blob: Blob): Promise<{ entries: ArchiveEntry[] }> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return extractTarBytes(bytes);
}

function extractTarBytes(bytes: Uint8Array): { entries: ArchiveEntry[] } {
  const entries: ArchiveEntry[] = [];
  let offset = 0;
  let guard = 0;
  while (offset + 512 <= bytes.byteLength && guard < 100_000) {
    guard += 1;
    const header = bytes.subarray(offset, offset + 512);
    let allZero = true;
    for (let i = 0; i < 512; i += 1) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;
    const name = readString(header, 0, 100);
    const prefix = readString(header, 345, 155);
    const sizeStr = readString(header, 124, 12).replace(/[^\d]/g, '');
    const size = Number.parseInt(sizeStr || '0', 8) || 0;
    const type = String.fromCharCode(header[156] || 48);
    const fullName = prefix ? `${prefix}/${name}` : name;
    offset += 512;
    if (offset + size > bytes.byteLength) throw new Error('This TAR archive is cut short or damaged.');
    const data = bytes.slice(offset, offset + size);
    offset += Math.ceil(size / 512) * 512;
    if (type === 'x' || type === 'g' || type === 'L' || type === 'K') continue; // extended headers
    if (type === '0' || type === '\0' || type === '7') {
      if (fullName) entries.push({ path: safeEntryPath(fullName), data, size: data.byteLength });
    }
  }
  return { entries };
}

/* ------------------------------ RAR ------------------------------ */

let rarWasmPromise: Promise<ArrayBuffer> | null = null;

async function loadUnrarWasm(): Promise<ArrayBuffer> {
  if (!rarWasmPromise) {
    rarWasmPromise = fetch('/unrar/unrar.wasm')
      .then((res) => {
        if (!res.ok) throw new Error('The RAR engine file is missing.');
        return res.arrayBuffer();
      })
      .catch((error) => {
        rarWasmPromise = null;
        throw error;
      });
  }
  return rarWasmPromise;
}

export async function extractRar(blob: Blob, password?: string): Promise<{ entries: ArchiveEntry[] }> {
  try {
    const [mod, wasmBinary, data] = await Promise.all([
      import('node-unrar-js/esm/index.esm.js'),
      loadUnrarWasm(),
      blob.arrayBuffer(),
    ]);
    const extractor = await mod.createExtractorFromData({
      data,
      wasmBinary,
      password: password ?? '',
    });
    let headers: { name: string; flags: { directory: boolean; encrypted?: boolean } }[];
    try {
      const list = extractor.getFileList();
      headers = [...list.fileHeaders];
    } catch (error) {
      throw archiveError(error);
    }
    // Always consume the file list to the end so the underlying C++ object is released.
    const targets = headers.filter((h) => !h.flags.directory).map((h) => h.name);
    if (targets.length === 0) return { entries: [] };
    let extracted;
    try {
      extracted = extractor.extract({ files: targets, password: password ?? '' });
    } catch (error) {
      throw archiveError(error);
    }
    const entries: ArchiveEntry[] = [];
    for (const file of extracted.files) {
      if (file.fileHeader.flags.directory) continue;
      if (!file.extraction) continue;
      entries.push({
        path: safeEntryPath(file.fileHeader.name),
        data: file.extraction,
        size: file.extraction.byteLength,
      });
    }
    return { entries };
  } catch (error) {
    throw archiveError(error);
  }
}

/* ------------------------------ Facade ------------------------------ */

export async function extractArchive(file: File, password?: string): Promise<ArchiveListing> {
  const ext = extOf(file.name);
  if (ext === 'zip') {
    const result = await extractZip(file, password);
    return { format: 'zip', entries: result.entries, encrypted: result.encrypted || Boolean(password) };
  }
  if (ext === 'tar') {
    const result = await extractTarAsync(file);
    return { format: 'tar', entries: result.entries, encrypted: false };
  }
  if (ext === 'rar') {
    const result = await extractRar(file, password);
    return { format: 'rar', entries: result.entries, encrypted: Boolean(password) };
  }
  throw new Error('Use a ZIP, RAR, or TAR archive.');
}

export async function packEntries(
  entries: { path: string; data: Uint8Array | string }[],
  format: 'zip' | 'tar',
  password?: string,
): Promise<Blob> {
  if (format === 'tar') return createTar(entries);
  return createZip(entries, password);
}

export function archiveErrorMessage(error: unknown): string {
  return friendlyToolError(error, 'The archive could not be opened.');
}
