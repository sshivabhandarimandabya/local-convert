import {
  classifyName,
  formatBytes,
  kindLabel,
  type FileKind,
} from './files';

export interface SuggestionAction {
  label: string;
  to: string;
  files: File[];
}

export interface FileSuggestion {
  id: string;
  files: File[];
  title: string;
  meta: string;
  kind: FileKind;
  accent: string;
  primary: SuggestionAction;
  secondary?: SuggestionAction;
  note: string;
}

const PLURAL: Record<FileKind, string> = {
  image: 'images',
  audio: 'audio files',
  video: 'videos',
  pdf: 'PDFs',
  document: 'documents',
  spreadsheet: 'spreadsheets',
  code: 'code files',
  archive: 'archives',
  other: 'files',
};

function groupByKind(files: File[]): { kind: FileKind; files: File[] }[] {
  const buckets = new Map<FileKind, File[]>();
  for (const file of files) {
    const kind = classifyName(file.name);
    const list = buckets.get(kind) ?? [];
    list.push(file);
    buckets.set(kind, list);
  }
  return [...buckets.entries()].map(([kind, list]) => ({ kind, files: list }));
}

function docGroup(kind: FileKind, files: File[]): FileSuggestion {
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const single = files.length === 1;
  const title = single
    ? files[0].name
    : files.length === 2
      ? files.map((f) => f.name).join(' + ')
      : `${files[0].name} + ${files.length - 1} more`;
  const meta = single
    ? `${formatBytes(files[0].size)} · ${kindLabel(kind)}`
    : `${files.length} ${PLURAL[kind]} · ${formatBytes(total)}`;

  if (kind === 'image') {
    if (!single) {
      return {
        id: `image-${files[0].name}-${files.length}`,
        files,
        title,
        meta,
        kind,
        accent: '#f0ce7a',
        note: 'Resize or compress the whole set at once, or combine it into one PDF.',
        primary: { label: 'Batch resize in PixelLab', to: '/pixellab/resize-images', files },
        secondary: { label: 'Combine into one PDF', to: '/pixellab/images-to-pdf', files },
      };
    }
    return {
      id: `image-${files[0].name}`,
      files,
      title,
      meta,
      kind,
      accent: '#f0ce7a',
      note: 'Compress, crop, convert, watermark, or annotate — all locally.',
      primary: { label: 'Optimize in PixelLab', to: '/pixellab/compress-images', files },
      secondary: { label: 'Convert format in Morph', to: '/morph', files },
    };
  }

  if (kind === 'pdf') {
    if (!single) {
      return {
        id: `pdf-${files[0].name}-${files.length}`,
        files,
        title,
        meta,
        kind,
        accent: '#f0ce7a',
        note: 'Arrange pages from every PDF on one visual board, then merge.',
        primary: { label: 'Merge on the page board', to: '/pixellab/merge-pdf', files },
        secondary: { label: 'Edit one in DocForge', to: '/docforge', files: [files[0]] },
      };
    }
    return {
      id: `pdf-${files[0].name}`,
      files,
      title,
      meta,
      kind,
      accent: '#a99bff',
      note: 'Rebuild text as editable layers, add notes, highlight, or sign on the original.',
      primary: { label: 'Edit in DocForge', to: '/docforge', files },
      secondary: { label: 'Compress in PixelLab', to: '/pixellab/compress-pdf', files },
    };
  }

  if (kind === 'document') {
    return {
      id: `document-${files[0].name}-${files.length}`,
      files,
      title,
      meta,
      kind,
      accent: '#a99bff',
      note: 'Open a WYSIWYG editor with movable text blocks, images, and PDF export.',
      primary: {
        label: single ? 'Edit in DocForge' : 'Edit first in DocForge',
        to: '/docforge',
        files: [files[0]],
      },
      secondary: {
        label: single ? 'Convert in Morph' : 'Convert all in Morph',
        to: '/morph',
        files,
      },
    };
  }

  if (kind === 'spreadsheet') {
    return {
      id: `sheet-${files[0].name}-${files.length}`,
      files,
      title,
      meta,
      kind,
      accent: '#a99bff',
      note: 'Edit cells in a spreadsheet grid, then export as XLSX, CSV, TSV, or JSON.',
      primary: {
        label: single ? 'Edit grid in DocForge' : 'Edit first grid in DocForge',
        to: '/docforge',
        files: [files[0]],
      },
      secondary: {
        label: single ? 'Convert in Morph' : 'Convert all in Morph',
        to: '/morph',
        files,
      },
    };
  }

  const morphOnly: Record<string, { label: string; note: string }> = {
    audio: { label: 'Convert audio in Morph', note: 'Choose MP3, WAV, or OGG with bitrate control and optional loudness leveling.' },
    video: { label: 'Extract in Morph', note: 'Pull a clean frame at any second or lift the soundtrack into MP3, WAV, or OGG.' },
    code: { label: 'Format code in Morph', note: 'Tidy the file with Prettier, preview syntax colors, and export source or HTML.' },
    archive: { label: 'Unpack in Morph', note: 'Inspect ZIP, RAR, or TAR contents, then repack as ZIP or TAR with optional ZIP encryption.' },
    other: { label: 'Open in Morph', note: 'Morph will check which conversion path fits this file.' },
  };
  const copy = morphOnly[kind] ?? morphOnly.other;
  return {
    id: `${kind}-${files[0].name}-${files.length}`,
    files,
    title,
    meta,
    kind,
    accent: '#ff8a64',
    note: copy.note,
    primary: { label: copy.label, to: '/morph', files },
  };
}

export function buildSuggestions(files: File[]): FileSuggestion[] {
  return groupByKind(files).map(({ kind, files: list }) => docGroup(kind, list));
}
