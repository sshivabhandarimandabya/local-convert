import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  FileCode,
  FileDown,
  GripVertical,
  Highlighter,
  ImagePlus,
  LoaderCircle,
  Maximize2,
  Minus,
  MousePointer2,
  PenLine,
  Plus,
  Redo2,
  ShieldCheck,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { errorMessage, friendlyToolError, stripExt, uid, clamp } from '../../lib/files';
import { sanitizeEditorHtml } from '../../lib/documents';
import { useJobStore } from '../../store/useJobStore';
import { useToastStore } from '../../store/useToastStore';
import { buildDocHtml, buildDocPdf } from './docExport';
import { createBlankPage, measureTextHeight, syncPagesHeights } from './docLoad';
import {
  DEFAULT_TEXT_STYLE,
  DOC_FONTS,
  HIGHLIGHT_COLORS,
  NOTE_COLORS,
  PEN_COLORS,
  clonePages,
  fontCss,
  type DocAnnotation,
  type DocBlock,
  type DocModel,
  type DocPage,
  type DocSourceKind,
  type FontId,
  type FontWeight,
  type ImageBlock,
  type PdfEditMode,
  type TextBlock,
  type TextStyle,
} from './docTypes';

/* ------------------------------ Constants & types ------------------------------ */

type Tool = 'select' | 'highlight' | 'note' | 'draw';
type Selection = { kind: 'block' | 'annotation'; id: string } | null;
type Draft =
  | { type: 'highlight'; x0: number; y0: number; x1: number; y1: number }
  | { type: 'draw'; points: [number, number][] }
  | null;

interface EditorSnapshot {
  pages: DocPage[];
  pdfMode: PdfEditMode;
}

const HANDLE_GAP = 34;
const FONT_SIZES = [8, 9, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28, 32, 33, 36, 40, 44, 48, 56, 64];
const LINE_HEIGHTS = [1.12, 1.15, 1.16, 1.2, 1.25, 1.3, 1.35, 1.36, 1.45, 1.55, 1.7, 1.9, 2.1];
const WEIGHTS: { value: FontWeight; label: string }[] = [
  { value: 400, label: 'Reg' },
  { value: 500, label: 'Med' },
  { value: 600, label: 'Semi' },
  { value: 700, label: 'Bold' },
];
const ALIGNMENTS: { value: TextStyle['align']; label: string; Icon: typeof AlignLeft }[] = [
  { value: 'left', label: 'Align left', Icon: AlignLeft },
  { value: 'center', label: 'Align center', Icon: AlignCenter },
  { value: 'right', label: 'Align right', Icon: AlignRight },
];
const TEXT_SWATCHES = ['#1a2421', '#15201d', '#46524e', '#1f4f8f', '#a33a2a', '#15806c'];
const SOURCE_LABEL: Record<DocSourceKind, string> = {
  pdf: 'PDF',
  docx: 'Word document',
  markdown: 'Markdown',
  html: 'HTML',
  text: 'Text',
  image: 'Image',
  spreadsheet: 'Spreadsheet',
};

const TOOL_BUTTONS: { id: Tool; label: string; Icon: typeof MousePointer2 }[] = [
  { id: 'select', label: 'Select', Icon: MousePointer2 },
  { id: 'highlight', label: 'Highlight', Icon: Highlighter },
  { id: 'note', label: 'Note', Icon: StickyNote },
  { id: 'draw', label: 'Draw', Icon: PenLine },
];

/* ------------------------------ Pure helpers ------------------------------ */

function makeInitialSnapshot(model: DocModel): EditorSnapshot {
  const pages = clonePages(model.pages);
  if (pages.length === 0) pages.push(createBlankPage());
  const pdfMode: PdfEditMode = model.sourceKind === 'pdf' ? model.pdfMode ?? 'edit' : 'edit';
  for (const page of pages) {
    if (page.baseHeight === undefined) page.baseHeight = page.height;
  }
  try {
    syncPagesHeights(pages, pdfMode);
  } catch {
    // Height measurement needs a DOM; fall back to the stored page sizes.
  }
  return { pages, pdfMode };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth || image.width, height: image.naturalHeight || image.height });
    image.onerror = () => reject(new Error('The image could not be decoded.'));
    image.src = src;
  });
}

function contentBottomForPage(page: DocPage): number {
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
    if (annotation.type === 'draw') {
      for (const point of annotation.points) bottom = Math.max(bottom, point[1]);
    } else {
      bottom = Math.max(bottom, annotation.y + annotation.h);
    }
  }
  return bottom;
}

/* ------------------------------ Small UI pieces ------------------------------ */

function ColorDots({
  colors,
  value,
  onChange,
}: {
  colors: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      {colors.map((color) => (
        <button
          key={color.value}
          type="button"
          aria-label={`${color.label} color`}
          aria-pressed={value === color.value}
          title={color.label}
          onClick={() => onChange(color.value)}
          className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${
            value === color.value ? 'scale-110 border-white shadow-[0_0_0_2px_rgba(255,255,255,0.16)]' : 'border-white/25'
          }`}
          style={{ background: color.value }}
        />
      ))}
    </div>
  );
}

function StaticPagePreview({ page, annotateOriginal }: { page: DocPage; annotateOriginal: boolean }) {
  return (
    <>
      {annotateOriginal && page.sourceImage ? (
        <img src={page.sourceImage} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-fill" draggable={false} />
      ) : (
        page.blocks.map((block) =>
          block.type === 'image' ? (
            <img
              key={block.id}
              src={block.src}
              alt=""
              className="absolute object-fill"
              style={{ left: block.x, top: block.y, width: block.w, height: block.h }}
              draggable={false}
            />
          ) : (
            <div
              key={block.id}
              className="doc-block absolute"
              style={{
                left: block.x,
                top: block.y,
                width: block.w,
                fontFamily: fontCss(block.style.fontFamily),
                fontSize: block.style.fontSize,
                fontWeight: block.style.fontWeight,
                lineHeight: block.style.lineHeight,
                color: block.style.color,
                textAlign: block.style.align,
              }}
              dangerouslySetInnerHTML={{ __html: sanitizeEditorHtml(block.html) }}
            />
          ),
        )
      )}
      {page.annotations.map((annotation) => {
        if (annotation.type === 'highlight') {
          return (
            <div
              key={annotation.id}
              className="absolute rounded-[2px]"
              style={{
                left: annotation.x,
                top: annotation.y,
                width: annotation.w,
                height: annotation.h,
                background: annotation.color,
                opacity: annotation.opacity,
                mixBlendMode: 'multiply',
              }}
            />
          );
        }
        if (annotation.type === 'note') {
          return (
            <div
              key={annotation.id}
              className="absolute overflow-hidden rounded-[3px] p-1.5 text-[12px] leading-[1.35] text-[#2b2410]"
              style={{ left: annotation.x, top: annotation.y, width: annotation.w, height: annotation.h, background: annotation.color }}
            >
              {annotation.text || 'Note'}
            </div>
          );
        }
        if (annotation.points.length === 0) return null;
        return (
          <svg
            key={annotation.id}
            className="pointer-events-none absolute left-0 top-0 overflow-visible"
            width={page.width}
            height={page.height}
            viewBox={`0 0 ${page.width} ${page.height}`}
          >
            {annotation.points.length === 1 ? (
              <circle cx={annotation.points[0][0]} cy={annotation.points[0][1]} r={annotation.width / 2} fill={annotation.color} />
            ) : (
              <polyline
                points={annotation.points.map((p) => `${p[0]},${p[1]}`).join(' ')}
                fill="none"
                stroke={annotation.color}
                strokeWidth={annotation.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.94}
              />
            )}
          </svg>
        );
      })}
    </>
  );
}

/* ------------------------------ Text block view ------------------------------ */

interface TextBlockViewProps {
  block: TextBlock;
  editable: boolean;
  selected: boolean;
  autoFocus: boolean;
  register: (id: string, el: HTMLDivElement) => void;
  unregister: (id: string) => void;
  onFocusBlock: (id: string) => void;
  onInputBlock: (id: string, html: string) => void;
  onBlurBlock: (id: string, el: HTMLDivElement) => void;
  onHandlePointerDown: (event: ReactPointerEvent<HTMLButtonElement>, block: DocBlock, mode: 'move' | 'resize') => void;
}

function TextBlockView({
  block,
  editable,
  selected,
  autoFocus,
  register,
  unregister,
  onFocusBlock,
  onInputBlock,
  onBlurBlock,
  onHandlePointerDown,
}: TextBlockViewProps) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const focusedRef = useRef(false);

  // Write HTML only while the block is not focused, so typing never resets the caret.
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    if (!focusedRef.current && el.innerHTML !== block.html) el.innerHTML = block.html;
  });

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    register(block.id, el);
    return () => unregister(block.id);
  }, [block.id, register, unregister]);

  useEffect(() => {
    if (!autoFocus || !editable) return;
    const el = contentRef.current;
    if (!el) return;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [autoFocus, editable]);

  const style = block.style;
  return (
    <div
      className="group absolute"
      style={{
        left: block.x,
        top: block.y,
        width: block.w,
        zIndex: selected ? 35 : 5,
        borderRadius: 2,
        boxShadow: selected ? '0 0 0 1.6px rgba(169,155,255,0.92), 0 0 0 6px rgba(169,155,255,0.10)' : undefined,
      }}
    >
      <div
        ref={contentRef}
        className="doc-block doc-text w-full"
        style={{
          fontFamily: fontCss(style.fontFamily),
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          lineHeight: style.lineHeight,
          color: style.color,
          textAlign: style.align,
          minHeight: Math.round(style.fontSize * style.lineHeight),
          cursor: editable ? 'text' : 'default',
        }}
        data-placeholder="Type here…"
        contentEditable={editable}
        suppressContentEditableWarning
        spellCheck={false}
        onPointerDown={(event) => event.stopPropagation()}
        onFocus={() => {
          focusedRef.current = true;
          onFocusBlock(block.id);
        }}
        onBlur={(event) => {
          focusedRef.current = false;
          onBlurBlock(block.id, event.currentTarget);
        }}
        onInput={(event) => onInputBlock(block.id, event.currentTarget.innerHTML)}
        onPaste={(event) => {
          event.preventDefault();
          const text = event.clipboardData.getData('text/plain');
          if (text) document.execCommand('insertText', false, text);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') event.currentTarget.blur();
        }}
      />
      {editable ? (
        <button
          type="button"
          aria-label="Drag to move this text block"
          title="Drag to move"
          onPointerDown={(event) => onHandlePointerDown(event, block, 'move')}
          className={`absolute -top-7 left-0 z-40 flex h-6 w-7 touch-none items-center justify-center rounded-lg border border-[#a99bff]/60 bg-[#1b1530] text-[#d4cbff] shadow-[0_4px_12px_rgba(0,0,0,0.35)] transition-opacity ${
            selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <GripVertical size={13} />
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------ Main editor ------------------------------ */

export function DocEditor({ model, onClose }: { model: DocModel; onClose: () => void }) {
  const presentRef = useRef<EditorSnapshot | null>(null);
  if (presentRef.current === null) presentRef.current = makeInitialSnapshot(model);
  const snapshot = presentRef.current;
  const pastRef = useRef<EditorSnapshot[]>([]);
  const futureRef = useRef<EditorSnapshot[]>([]);
  const [, bump] = useReducer((n: number) => n + 1, 0);

  const pages = snapshot.pages;
  const pdfMode = snapshot.pdfMode;
  const isPdf = model.sourceKind === 'pdf' && Boolean(model.pdfBytes);
  const annotateMode = isPdf && pdfMode === 'annotate';

  const [current, setCurrent] = useState(0);
  const [selection, setSelection] = useState<Selection>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [highlightColor, setHighlightColor] = useState(HIGHLIGHT_COLORS[0].value);
  const [noteColor, setNoteColor] = useState(NOTE_COLORS[0].value);
  const [penColor, setPenColor] = useState(PEN_COLORS[0]);
  const [penWidth, setPenWidth] = useState(3.5);
  const [draft, setDraft] = useState<Draft>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [fitScale, setFitScale] = useState(0.72);
  const [exporting, setExporting] = useState<'pdf' | 'html' | null>(null);
  const [focusBlockId, setFocusBlockId] = useState<string | null>(null);
  const [autoFocusNoteId, setAutoFocusNoteId] = useState<string | null>(null);

  const addJob = useJobStore((state) => state.addJob);
  const updateJob = useJobStore((state) => state.updateJob);
  const completeJob = useJobStore((state) => state.completeJob);
  const failJob = useJobStore((state) => state.failJob);
  const pushToast = useToastStore((state) => state.push);

  const pageIndex = Math.min(current, pages.length - 1);
  const page = pages[pageIndex];
  const pageIndexRef = useRef(pageIndex);
  pageIndexRef.current = pageIndex;

  const scale = zoom ?? fitScale;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  const stageRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textRefs = useRef(new Map<string, HTMLDivElement>());
  const editSessionRef = useRef<{ blockId: string | null; recorded: boolean }>({ blockId: null, recorded: false });
  const noteSessionRef = useRef(false);

  const selectedBlock = selection?.kind === 'block' ? page.blocks.find((block) => block.id === selection.id) ?? null : null;
  const selectedAnnotation =
    selection?.kind === 'annotation' ? page.annotations.find((annotation) => annotation.id === selection.id) ?? null : null;
  const selectedText = selectedBlock && selectedBlock.type === 'text' ? selectedBlock : null;
  const selectedImage = selectedBlock && selectedBlock.type === 'image' ? selectedBlock : null;

  const editingEnabled = pdfMode === 'edit' && tool === 'select' && !exporting;
  const selectedAnnotationId = selectedAnnotation?.id ?? null;
  const totalMarks = pages.reduce((sum, p) => sum + p.annotations.length, 0);

  /* ------------------------------ History ------------------------------ */

  const pushPast = useCallback(() => {
    const cur = presentRef.current;
    if (!cur) return;
    pastRef.current = [
      ...pastRef.current.slice(-59),
      { pages: clonePages(cur.pages), pdfMode: cur.pdfMode },
    ];
    futureRef.current = [];
  }, []);

  const commit = useCallback(
    (mutate: (draftSnapshot: EditorSnapshot) => void, record = true) => {
      const cur = presentRef.current;
      if (!cur) return;
      if (record) pushPast();
      const draftSnapshot: EditorSnapshot = { pages: clonePages(cur.pages), pdfMode: cur.pdfMode };
      mutate(draftSnapshot);
      presentRef.current = draftSnapshot;
      bump();
    },
    [bump, pushPast],
  );

  const undo = useCallback(() => {
    const prev = pastRef.current.pop();
    const cur = presentRef.current;
    if (!prev || !cur) return;
    futureRef.current.push({ pages: clonePages(cur.pages), pdfMode: cur.pdfMode });
    presentRef.current = prev;
    editSessionRef.current = { blockId: null, recorded: false };
    setSelection(null);
    setDraft(null);
    bump();
  }, [bump]);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    const cur = presentRef.current;
    if (!next || !cur) return;
    pastRef.current.push({ pages: clonePages(cur.pages), pdfMode: cur.pdfMode });
    presentRef.current = next;
    editSessionRef.current = { blockId: null, recorded: false };
    setSelection(null);
    setDraft(null);
    bump();
  }, [bump]);

  /* ------------------------------ Effects ------------------------------ */

  useEffect(() => {
    let cancelled = false;
    const ready = document.fonts?.ready;
    if (ready) {
      void ready.then(() => {
        if (cancelled) return;
        const cur = presentRef.current;
        if (!cur) return;
        syncPagesHeights(cur.pages, cur.pdfMode);
        bump();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [bump]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const available = Math.max(180, el.clientWidth - 44);
      setFitScale(clamp(available / page.width, 0.24, 1));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [page.width]);

  /* ------------------------------ Block editing ------------------------------ */

  const syncCurrentPage = useCallback(
    (idx = pageIndexRef.current) => {
      commit((d) => syncPagesHeights(d.pages, d.pdfMode, idx), false);
    },
    [commit],
  );

  const handleBlockFocus = useCallback(
    (blockId: string) => {
      setSelection({ kind: 'block', id: blockId });
      setFocusBlockId(null);
      setAutoFocusNoteId(null);
      if (editSessionRef.current.blockId !== blockId) {
        editSessionRef.current = { blockId, recorded: false };
      }
    },
    [],
  );

  const handleTextInput = useCallback(
    (blockId: string, html: string) => {
      const idx = pageIndexRef.current;
      const firstInput = !editSessionRef.current.recorded;
      if (firstInput) pushPast();
      editSessionRef.current = { blockId, recorded: true };
      commit((d) => {
        const p = d.pages[idx];
        const block = p?.blocks.find((item) => item.id === blockId);
        if (block && block.type === 'text') block.html = html;
      }, false);
      // Grow the page as soon as typing starts to run past its bottom edge.
      const el = textRefs.current.get(blockId);
      const curPage = presentRef.current?.pages[idx];
      if (el && curPage) {
        const block = curPage.blocks.find((item) => item.id === blockId);
        if (block && block.type === 'text') {
          const bottom = block.y + el.offsetHeight;
          if (bottom > curPage.height - 2) {
            commit((d) => {
              const p = d.pages[idx];
              if (p) p.height = Math.ceil(bottom + 48);
            }, false);
          }
        }
      }
    },
    [commit, pushPast],
  );

  const handleTextBlur = useCallback(
    (blockId: string, el: HTMLDivElement) => {
      const idx = pageIndexRef.current;
      const clean = sanitizeEditorHtml(el.innerHTML);
      editSessionRef.current = { blockId: null, recorded: false };
      commit((d) => {
        const p = d.pages[idx];
        const block = p?.blocks.find((item) => item.id === blockId);
        if (block && block.type === 'text') block.html = clean;
        syncPagesHeights(d.pages, d.pdfMode, idx);
      }, false);
    },
    [commit],
  );

  const registerTextRef = useCallback((id: string, el: HTMLDivElement) => {
    textRefs.current.set(id, el);
  }, []);
  const unregisterTextRef = useCallback((id: string) => {
    textRefs.current.delete(id);
  }, []);

  const startBlockDrag = useCallback(
    (event: ReactPointerEvent, block: DocBlock, mode: 'move' | 'resize') => {
      if (exporting) return;
      event.preventDefault();
      event.stopPropagation();
      setSelection({ kind: 'block', id: block.id });
      setAutoFocusNoteId(null);
      const idx = pageIndexRef.current;
      const startX = event.clientX;
      const startY = event.clientY;
      const origX = block.x;
      const origY = block.y;
      const origW = block.w;
      const origH = block.type === 'image' ? block.h : 0;
      let recorded = false;

      const onMove = (ev: PointerEvent) => {
        const sc = scaleRef.current || 1;
        const dx = (ev.clientX - startX) / sc;
        const dy = (ev.clientY - startY) / sc;
        if (!recorded) {
          if (Math.hypot(dx, dy) < 2) return;
          pushPast();
          recorded = true;
        }
        commit((d) => {
          const p = d.pages[idx];
          if (!p) return;
          const target = p.blocks.find((item) => item.id === block.id);
          if (!target) return;
          if (mode === 'move') {
            target.x = Math.round(clamp(origX + dx, 0, Math.max(0, p.width - target.w)));
            target.y = Math.round(clamp(origY + dy, 0, 30000));
          } else if (target.type === 'image' && origW > 0) {
            const nextW = clamp(origW + dx, 48, Math.max(48, p.width - origX));
            target.w = Math.round(nextW);
            target.h = Math.round(nextW * (origH / origW));
          }
        }, false);
      };

      const finish = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        if (recorded) syncCurrentPage(idx);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [commit, exporting, pushPast, syncCurrentPage],
  );

  /* ------------------------------ Selection actions ------------------------------ */

  const removeSelected = useCallback(() => {
    if (!selection) return;
    const idx = pageIndexRef.current;
    const { kind, id } = selection;
    commit((d) => {
      const p = d.pages[idx];
      if (!p) return;
      if (kind === 'block') p.blocks = p.blocks.filter((block) => block.id !== id);
      else p.annotations = p.annotations.filter((annotation) => annotation.id !== id);
      syncPagesHeights(d.pages, d.pdfMode, idx);
    }, true);
    setSelection(null);
    setDraft(null);
  }, [commit, selection]);

  const removeAnnotationById = useCallback(
    (id: string) => {
      const idx = pageIndexRef.current;
      commit((d) => {
        const p = d.pages[idx];
        if (!p) return;
        p.annotations = p.annotations.filter((annotation) => annotation.id !== id);
        syncPagesHeights(d.pages, d.pdfMode, idx);
      }, true);
      setSelection((sel) => (sel?.kind === 'annotation' && sel.id === id ? null : sel));
    },
    [commit],
  );

  const updateSelectedStyle = useCallback(
    (patch: Partial<TextStyle>, record = true) => {
      if (!selection || selection.kind !== 'block') return;
      const idx = pageIndexRef.current;
      const id = selection.id;
      commit((d) => {
        const p = d.pages[idx];
        const block = p?.blocks.find((item) => item.id === id);
        if (block && block.type === 'text') {
          Object.assign(block.style, patch);
          syncPagesHeights(d.pages, d.pdfMode, idx);
        }
      }, record);
    },
    [commit, selection],
  );

  const updateAnnotation = useCallback(
    (id: string, mutate: (annotation: DocAnnotation) => void, record = true) => {
      const idx = pageIndexRef.current;
      commit((d) => {
        const p = d.pages[idx];
        const annotation = p?.annotations.find((item) => item.id === id);
        if (annotation) mutate(annotation);
      }, record);
    },
    [commit],
  );

  /* ------------------------------ Page structure ------------------------------ */

  const addTextBlock = useCallback(() => {
    if (annotateMode || exporting) return;
    const idx = pageIndexRef.current;
    const cur = presentRef.current;
    const pg = cur?.pages[idx];
    if (!pg) return;
    const bottom = contentBottomForPage(pg);
    const emptyPage = pg.blocks.length === 0 && pg.annotations.length === 0;
    const y = Math.round(emptyPage ? 64 : bottom + 26);
    const block: TextBlock = {
      id: uid('bl'),
      type: 'text',
      html: '',
      x: 64,
      y,
      w: Math.max(160, pg.width - 128),
      style: { ...DEFAULT_TEXT_STYLE },
    };
    commit((d) => {
      const p = d.pages[idx];
      if (!p) return;
      p.blocks.push(block);
      syncPagesHeights(d.pages, d.pdfMode, idx);
    }, true);
    setTool('select');
    setSelection({ kind: 'block', id: block.id });
    setFocusBlockId(block.id);
    setAutoFocusNoteId(null);
  }, [annotateMode, commit, exporting]);

  const addBlankPage = useCallback(() => {
    if (annotateMode || exporting) return;
    const idx = pages.length;
    commit((d) => {
      d.pages.push(createBlankPage());
    }, true);
    setCurrent(idx);
    setSelection(null);
    setDraft(null);
    setTool('select');
  }, [annotateMode, commit, exporting, pages.length]);

  const handleImageFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      try {
        const dataUrl = await blobToDataUrl(file);
        const dims = await loadImageSize(dataUrl);
        const idx = pageIndexRef.current;
        const pg = presentRef.current?.pages[idx];
        if (!pg) return;
        const bottom = contentBottomForPage(pg);
        const emptyPage = pg.blocks.length === 0 && pg.annotations.length === 0;
        const width = Math.round(Math.min(380, Math.max(120, dims.width), pg.width - 96));
        const height = Math.max(24, Math.round((width * dims.height) / Math.max(1, dims.width)));
        const block: ImageBlock = {
          id: uid('bl'),
          type: 'image',
          src: dataUrl,
          alt: file.name,
          x: Math.round((pg.width - width) / 2),
          y: Math.round(emptyPage ? 64 : bottom + 26),
          w: width,
          h: height,
        };
        commit((d) => {
          const p = d.pages[idx];
          if (!p) return;
          p.blocks.push(block);
          syncPagesHeights(d.pages, d.pdfMode, idx);
        }, true);
        setTool('select');
        setSelection({ kind: 'block', id: block.id });
        setAutoFocusNoteId(null);
        pushToast(`${file.name} added to page ${idx + 1}.`, 'success');
      } catch (error) {
        pushToast(errorMessage(error), 'error');
      }
    },
    [commit, pushToast],
  );

  const goToPage = useCallback((idx: number) => {
    if (idx === pageIndexRef.current) return;
    if (idx < 0 || idx >= (presentRef.current?.pages.length ?? 0)) return;
    setCurrent(idx);
    setSelection(null);
    setDraft(null);
    setAutoFocusNoteId(null);
    editSessionRef.current = { blockId: null, recorded: false };
  }, []);

  const switchPdfMode = useCallback(
    (mode: PdfEditMode) => {
      if (exporting) return;
      const cur = presentRef.current;
      if (!cur || cur.pdfMode === mode) return;
      setTool('select');
      setSelection(null);
      setDraft(null);
      setAutoFocusNoteId(null);
      commit((d) => {
        d.pdfMode = mode;
        syncPagesHeights(d.pages, mode);
      }, true);
    },
    [commit, exporting],
  );

  /* ------------------------------ Markup tools ------------------------------ */

  const pointOnPage = useCallback((pg: DocPage, clientX: number, clientY: number) => {
    const rect = pageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const sc = scaleRef.current || 1;
    return {
      x: clamp((clientX - rect.left) / sc, 0, pg.width),
      y: clamp((clientY - rect.top) / sc, 0, pg.height),
    };
  }, []);

  const addNoteAt = useCallback(
    (idx: number, start: { x: number; y: number }) => {
      const cur = presentRef.current;
      const pg = cur?.pages[idx];
      if (!pg) return;
      const w = Math.min(210, pg.width - 12);
      const h = Math.min(118, Math.max(48, pg.height - 12));
      const x = clamp(start.x - 12, 6, Math.max(6, pg.width - w - 6));
      const y = clamp(start.y - 14, 6, Math.max(6, pg.height - h - 6));
      const note: DocAnnotation = { id: uid('an'), type: 'note', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), text: '', color: noteColor };
      commit((d) => {
        const p = d.pages[idx];
        if (p) p.annotations.push(note);
      }, true);
      setSelection({ kind: 'annotation', id: note.id });
      setAutoFocusNoteId(note.id);
      setTool('select');
    },
    [commit, noteColor],
  );

  const handleOverlayPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (tool === 'select' || exporting) return;
      const idx = pageIndexRef.current;
      const cur = presentRef.current;
      const pg = cur?.pages[idx];
      if (!pg) return;
      event.preventDefault();
      event.stopPropagation();
      const start = pointOnPage(pg, event.clientX, event.clientY);

      if (tool === 'note') {
        addNoteAt(idx, start);
        return;
      }

      if (tool === 'highlight') {
        const color = highlightColor;
        setDraft({ type: 'highlight', x0: start.x, y0: start.y, x1: start.x, y1: start.y });
        let last = start;
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
        };
        const onMove = (ev: PointerEvent) => {
          last = pointOnPage(pg, ev.clientX, ev.clientY);
          setDraft({ type: 'highlight', x0: start.x, y0: start.y, x1: last.x, y1: last.y });
        };
        const onCancel = () => {
          cleanup();
          setDraft(null);
        };
        const onUp = () => {
          cleanup();
          setDraft(null);
          const x = Math.min(start.x, last.x);
          const y = Math.min(start.y, last.y);
          const w = Math.abs(last.x - start.x);
          const h = Math.abs(last.y - start.y);
          if (w < 6 || h < 5) return;
          const annotation: DocAnnotation = {
            id: uid('an'),
            type: 'highlight',
            x: Math.round(x),
            y: Math.round(y),
            w: Math.round(w),
            h: Math.round(h),
            color,
            opacity: 0.42,
          };
          commit((d) => {
            const p = d.pages[idx];
            if (p) p.annotations.push(annotation);
          }, true);
          setSelection({ kind: 'annotation', id: annotation.id });
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
        return;
      }

      if (tool === 'draw') {
        const color = penColor;
        const width = penWidth;
        const points: [number, number][] = [[Math.round(start.x * 10) / 10, Math.round(start.y * 10) / 10]];
        setDraft({ type: 'draw', points: [[points[0][0], points[0][1]]] });
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
        };
        const onMove = (ev: PointerEvent) => {
          const pt = pointOnPage(pg, ev.clientX, ev.clientY);
          const prev = points[points.length - 1];
          if (Math.hypot(pt.x - prev[0], pt.y - prev[1]) < 1.8) return;
          points.push([Math.round(pt.x * 10) / 10, Math.round(pt.y * 10) / 10]);
          setDraft({ type: 'draw', points: points.map((p) => [p[0], p[1]] as [number, number]) });
        };
        const onCancel = () => {
          cleanup();
          setDraft(null);
        };
        const onUp = () => {
          cleanup();
          setDraft(null);
          if (points.length === 0) return;
          const annotation: DocAnnotation = { id: uid('an'), type: 'draw', points, color, width };
          commit((d) => {
            const p = d.pages[idx];
            if (p) p.annotations.push(annotation);
          }, true);
          setSelection({ kind: 'annotation', id: annotation.id });
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
      }
    },
    [addNoteAt, commit, exporting, highlightColor, penColor, penWidth, pointOnPage, tool],
  );

  const chooseTool = useCallback((next: Tool) => {
    setTool(next);
    setDraft(null);
    if (next !== 'select') {
      setSelection(null);
      setAutoFocusNoteId(null);
    }
  }, []);

  /* ------------------------------ Keyboard shortcuts ------------------------------ */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (event.key === 'Escape' && !typing) {
        setTool('select');
        setDraft(null);
        return;
      }
      if (typing) return;
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (!selection) return;
      const block = selection.kind === 'block' ? page.blocks.find((item) => item.id === selection.id) : null;
      if (selection.kind === 'annotation' || (selectedBlock && block?.type === 'image')) {
        event.preventDefault();
        removeSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page.blocks, removeSelected, selectedBlock, selection]);

  /* ------------------------------ Export ------------------------------ */

  const exportBaseName = stripExt(model.sourceName) || 'docforge-document';

  const exportPdf = useCallback(async () => {
    if (exporting) return;
    setExporting('pdf');
    const base = stripExt(model.sourceName) || 'docforge-document';
    const outputName = `${base}-edited.pdf`;
    const jobId = addJob({
      inputName: model.sourceName,
      inputSize: 0,
      module: 'docforge',
      toolId: 'docforge-export-pdf',
      toolLabel: 'Export PDF',
    });
    updateJob(jobId, { status: 'processing', progress: 35 });
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 40));
      const cur = presentRef.current;
      if (!cur) throw new Error('The document is not ready.');
      const exportPages = clonePages(cur.pages);
      syncPagesHeights(exportPages, cur.pdfMode);
      const annotateOriginal = model.sourceKind === 'pdf' && cur.pdfMode === 'annotate' && Boolean(model.pdfBytes);
      const blob = await buildDocPdf({
        pages: exportPages,
        title: base,
        pdfBytes: annotateOriginal ? model.pdfBytes : undefined,
        annotateOriginal,
      });
      completeJob(jobId, { name: outputName, mime: 'application/pdf', blob });
      pushToast(`${outputName} is ready. Save it from the queue or Recent exports.`, 'success');
    } catch (error) {
      const message = friendlyToolError(error, 'The PDF could not be exported.');
      failJob(jobId, message);
      pushToast(message, 'error');
    } finally {
      setExporting(null);
    }
  }, [addJob, completeJob, exporting, failJob, model.pdfBytes, model.sourceKind, model.sourceName, pushToast, updateJob]);

  const exportHtml = useCallback(async () => {
    if (exporting) return;
    setExporting('html');
    const base = stripExt(model.sourceName) || 'docforge-document';
    const outputName = `${base}-edited.html`;
    const jobId = addJob({
      inputName: model.sourceName,
      inputSize: 0,
      module: 'docforge',
      toolId: 'docforge-export-html',
      toolLabel: 'Export HTML',
    });
    updateJob(jobId, { status: 'processing', progress: 35 });
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 40));
      const cur = presentRef.current;
      if (!cur) throw new Error('The document is not ready.');
      const exportPages = clonePages(cur.pages);
      syncPagesHeights(exportPages, cur.pdfMode);
      const annotateOriginal = model.sourceKind === 'pdf' && cur.pdfMode === 'annotate' && Boolean(model.pdfBytes);
      const blob = await buildDocHtml({ pages: exportPages, title: base, annotateOriginal });
      completeJob(jobId, { name: outputName, mime: 'text/html', blob });
      pushToast(`${outputName} is ready. Save it from the queue or Recent exports.`, 'success');
    } catch (error) {
      const message = friendlyToolError(error, 'The HTML file could not be exported.');
      failJob(jobId, message);
      pushToast(message, 'error');
    } finally {
      setExporting(null);
    }
  }, [addJob, completeJob, exporting, failJob, model.pdfBytes, model.sourceKind, model.sourceName, pushToast, updateJob]);

  /* ------------------------------ Derived UI data ------------------------------ */

  const pageAnnotations = page.annotations;
  const selectionIsBlock = selection?.kind === 'block' && Boolean(selectedBlock);
  const selectionIsAnnotation = selection?.kind === 'annotation' && Boolean(selectedAnnotation);
  const hasSelection = selectionIsBlock || selectionIsAnnotation;
  const canUndo = pastRef.current.length > 0;
  const canRedo = futureRef.current.length > 0;

  const textSizeOptions = selectedText
    ? FONT_SIZES.includes(selectedText.style.fontSize)
      ? FONT_SIZES
      : [...FONT_SIZES, selectedText.style.fontSize].sort((a, b) => a - b)
    : FONT_SIZES;
  const lineHeightOptions = selectedText
    ? LINE_HEIGHTS.includes(selectedText.style.lineHeight)
      ? LINE_HEIGHTS
      : [...LINE_HEIGHTS, selectedText.style.lineHeight].sort((a, b) => a - b)
    : LINE_HEIGHTS;

  const wrapperWidth = Math.round(page.width * scale);
  const wrapperHeight = Math.round(page.height * scale) + HANDLE_GAP;
  /* ------------------------------ Render ------------------------------ */

  return (
    <div className="animate-page-in space-y-4" style={{ ['--accent' as string]: '#a99bff' }}>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif"
        className="hidden"
        onChange={handleImageFile}
      />

      {/* Editor top bar */}
      <div className="glass rounded-[24px] p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onClose} className="icon-btn h-9 w-9 shrink-0 rounded-xl" aria-label="Back to DocForge start" title="Open another document" disabled={exporting !== null}>
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0 flex-1 basis-[160px]">
            <p className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-mist">{model.sourceName}</p>
            <p className="mt-0.5 truncate text-[10.5px] text-fog/60">
              {SOURCE_LABEL[model.sourceKind]} · {pages.length} {pages.length === 1 ? 'page' : 'pages'}
              {totalMarks > 0 ? ` · ${totalMarks} ${totalMarks === 1 ? 'mark' : 'marks'}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-1">
            <button type="button" onClick={undo} disabled={!canUndo || exporting !== null} className="icon-btn h-9 w-9 rounded-xl" aria-label="Undo" title="Undo">
              <Undo2 size={15} />
            </button>
            <button type="button" onClick={redo} disabled={!canRedo || exporting !== null} className="icon-btn h-9 w-9 rounded-xl" aria-label="Redo" title="Redo">
              <Redo2 size={15} />
            </button>
          </div>

          <div className="hidden items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 sm:flex">
            <button type="button" className="icon-btn h-7 w-7 rounded-lg" aria-label="Zoom out" title="Zoom out" onClick={() => setZoom(clamp(scale - 0.1, 0.3, 2))}>
              <Minus size={13} />
            </button>
            <span className="w-10 text-center text-[11px] font-semibold tabular-nums text-fog/80">{Math.round(scale * 100)}%</span>
            <button type="button" className="icon-btn h-7 w-7 rounded-lg" aria-label="Zoom in" title="Zoom in" onClick={() => setZoom(clamp(scale + 0.1, 0.3, 2))}>
              <Plus size={13} />
            </button>
            <button type="button" className="icon-btn h-7 w-7 rounded-lg" aria-label="Fit page to width" title="Fit to width" onClick={() => setZoom(null)}>
              <Maximize2 size={12} />
            </button>
          </div>

          <span className="chip hidden border-aqua/25 text-aqua lg:inline-flex">
            <ShieldCheck size={12} /> Stays in this tab
          </span>

          <button type="button" className="btn btn-soft btn-sm min-h-[36px]" onClick={() => void exportHtml()} disabled={exporting !== null}>
            {exporting === 'html' ? <LoaderCircle size={14} className="animate-spin" /> : <FileCode size={14} />}
            <span className="hidden sm:inline">{exporting === 'html' ? 'Building HTML…' : 'Export HTML'}</span>
            <span className="sm:hidden">HTML</span>
          </button>
          <button type="button" className="btn btn-accent btn-sm min-h-[36px]" onClick={() => void exportPdf()} disabled={exporting !== null}>
            {exporting === 'pdf' ? <LoaderCircle size={14} className="animate-spin" /> : <FileDown size={14} />}
            <span className="hidden sm:inline">{exporting === 'pdf' ? 'Building PDF…' : 'Export PDF'}</span>
            <span className="sm:hidden">PDF</span>
          </button>
        </div>

        {isPdf ? (
          <div className="mt-3 flex flex-col gap-2.5 rounded-[16px] border border-white/[0.07] bg-white/[0.025] p-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex w-fit shrink-0 rounded-xl border border-white/[0.08] bg-black/25 p-1">
              {(
                [
                  { id: 'edit' as const, label: 'Rebuild text', Icon: Type },
                  { id: 'annotate' as const, label: 'Annotate original', Icon: PenLine },
                ]
              ).map((mode) => {
                const active = pdfMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    disabled={exporting !== null}
                    aria-pressed={active}
                    onClick={() => switchPdfMode(mode.id)}
                    className={`inline-flex items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-[11.5px] font-bold transition-colors disabled:opacity-50 ${
                      active ? 'bg-[#a99bff] text-[#1d1338]' : 'text-fog/75 hover:text-mist'
                    }`}
                  >
                    <mode.Icon size={12} />
                    {mode.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11.5px] leading-relaxed text-fog/72">
              {pdfMode === 'edit'
                ? 'Editable text blocks replace the page. Export builds a fresh PDF from these blocks and your marks.'
                : 'The original PDF page stays untouched. Highlights, ink, and notes are drawn onto the original pages at export.'}
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-4 xl:flex-row">
        {/* Thumbnails */}
        <aside className="min-w-0 xl:w-[108px] xl:shrink-0">
          <div className="mb-2 hidden items-center justify-between xl:flex">
            <p className="eyebrow !text-[10px] !tracking-[0.16em]">Pages</p>
            <span className="text-[10px] font-semibold text-fog/55">{pages.length}</span>
          </div>
          <div className="scroll-slim flex gap-2 overflow-x-auto pb-1 xl:max-h-[calc(100vh-190px)] xl:flex-col xl:overflow-x-hidden xl:overflow-y-auto xl:pb-0 xl:pr-1">
            {pages.map((thumbPage, index) => {
              const width = 86;
              const heightCap = 190;
              const s = Math.min(width / thumbPage.width, heightCap / thumbPage.height);
              const tw = Math.round(thumbPage.width * s);
              const th = Math.round(thumbPage.height * s);
              const active = index === pageIndex;
              return (
                <button
                  key={thumbPage.id}
                  type="button"
                  onClick={() => goToPage(index)}
                  aria-label={`Go to page ${index + 1}`}
                  aria-current={active ? 'page' : undefined}
                  className={`group relative flex w-[86px] shrink-0 flex-col items-center rounded-[12px] border-2 p-1 transition-all ${
                    active
                      ? 'border-[#a99bff] bg-[#a99bff]/[0.09] shadow-[0_0_0_3px_rgba(169,155,255,0.14)]'
                      : 'border-white/[0.08] bg-white/[0.025] hover:border-white/[0.22]'
                  }`}
                >
                  <span className="relative block overflow-hidden rounded-[6px] bg-[#fcfaf4] shadow-[0_3px_10px_rgba(0,0,0,0.35)]" style={{ width: tw, height: th }}>
                    <span
                      className="doc-page pointer-events-none absolute left-0 top-0 block overflow-hidden"
                      style={{ width: thumbPage.width, height: thumbPage.height, transform: `scale(${s})`, transformOrigin: 'top left' }}
                    >
                      <StaticPagePreview page={thumbPage} annotateOriginal={isPdf && pdfMode === 'annotate'} />
                    </span>
                  </span>
                  <span className={`mt-1 text-[10px] font-bold ${active ? 'text-[#cfc6ff]' : 'text-fog/55'}`}>{index + 1}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={addBlankPage}
              disabled={annotateMode || exporting !== null}
              title={annotateMode ? 'Switch to Rebuild text to add pages' : 'Add a blank page'}
              aria-label="Add a blank page"
              className="flex min-h-[64px] w-[86px] shrink-0 flex-col items-center justify-center gap-1 rounded-[12px] border border-dashed border-white/[0.16] bg-white/[0.02] text-fog/60 transition-colors hover:border-[#a99bff]/50 hover:text-[#cfc6ff] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Plus size={16} />
              <span className="text-[10px] font-semibold">Page</span>
            </button>
          </div>
        </aside>

        {/* Canvas column */}
        <div className="min-w-0 flex-1">
          {/* Markup toolbar */}
          <div className="glass mb-3 rounded-[20px] p-2 sm:p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {TOOL_BUTTONS.map((item) => {
                const active = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    disabled={exporting !== null}
                    onClick={() => chooseTool(item.id)}
                    title={
                      item.id === 'select'
                        ? 'Select and edit text, move blocks'
                        : item.id === 'highlight'
                          ? 'Drag across the page to highlight'
                          : item.id === 'note'
                            ? 'Click the page to place a sticky note'
                            : 'Draw freehand ink on the page'
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11.5px] font-bold transition-all disabled:opacity-50 ${
                      active
                        ? 'border-[#a99bff] bg-[#a99bff] text-[#1d1338]'
                        : 'border-white/[0.09] bg-white/[0.03] text-fog/80 hover:border-white/[0.22] hover:text-mist'
                    }`}
                  >
                    <item.Icon size={14} />
                    {item.label}
                  </button>
                );
              })}
              <span className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />
              {tool === 'select' ? (
                <span className="hidden text-[11px] leading-snug text-fog/60 lg:inline">Click text to edit · drag the grip to move blocks</span>
              ) : null}
              {tool === 'highlight' ? <ColorDots colors={HIGHLIGHT_COLORS} value={highlightColor} onChange={setHighlightColor} /> : null}
              {tool === 'note' ? <ColorDots colors={NOTE_COLORS} value={noteColor} onChange={setNoteColor} /> : null}
              {tool === 'draw' ? (
                <>
                  <ColorDots colors={PEN_COLORS.map((color) => ({ value: color, label: 'Ink' }))} value={penColor} onChange={setPenColor} />
                  <label className="flex items-center gap-1.5 text-[11px] text-fog/70">
                    Size
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={0.5}
                      value={penWidth}
                      onChange={(event) => setPenWidth(Number(event.target.value))}
                      className="w-20 accent-[#a99bff]"
                      aria-label="Pen size"
                    />
                    <span className="w-6 tabular-nums text-fog/80">{penWidth}</span>
                  </label>
                </>
              ) : null}
              <span className="ml-auto hidden text-[11px] text-fog/55 sm:inline">
                {tool === 'highlight' ? 'Drag a rectangle on the page' : tool === 'note' ? 'Click a spot on the page' : tool === 'draw' ? 'Drag to draw · Esc to stop' : `Page ${pageIndex + 1} of ${pages.length}`}
              </span>
            </div>
          </div>

          {/* Stage */}
          <div
            ref={stageRef}
            className="scroll-slim relative flex min-h-[420px] justify-center overflow-auto rounded-[26px] border border-white/[0.08] bg-[#07110f]/75 p-4 sm:p-5"
          >
            <div className="relative shrink-0" style={{ width: wrapperWidth, height: wrapperHeight }}>
              <div
                ref={pageRef}
                className="doc-page absolute left-0 overflow-visible rounded-[3px] shadow-[0_28px_60px_-18px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.08)]"
                style={{
                  top: HANDLE_GAP,
                  width: page.width,
                  height: page.height,
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                }}
                onPointerDown={(event) => {
                  if (event.target === event.currentTarget) setSelection(null);
                }}
              >
                {annotateMode ? (
                  page.sourceImage ? (
                    <img src={page.sourceImage} alt="" className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill" draggable={false} />
                  ) : null
                ) : (
                  page.blocks.map((block) =>
                    block.type === 'image' ? (
                      <div
                        key={block.id}
                        className="group absolute select-none"
                        style={{
                          left: block.x,
                          top: block.y,
                          width: block.w,
                          height: block.h,
                          zIndex: selection?.kind === 'block' && selection.id === block.id ? 35 : 5,
                          borderRadius: 2,
                          cursor: editingEnabled ? 'grab' : 'default',
                          boxShadow: selection?.kind === 'block' && selection.id === block.id ? '0 0 0 1.8px rgba(169,155,255,0.92), 0 0 0 6px rgba(169,155,255,0.10)' : undefined,
                        }}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          if (!editingEnabled) return;
                          setSelection({ kind: 'block', id: block.id });
                          setAutoFocusNoteId(null);
                          startBlockDrag(event, block, 'move');
                        }}
                      >
                        <img src={block.src} alt={block.alt ?? ''} className="pointer-events-none h-full w-full object-fill" draggable={false} />
                        {editingEnabled ? (
                          <>
                            <button
                              type="button"
                              aria-label="Drag to move this image"
                              title="Drag to move"
                              onPointerDown={(event) => startBlockDrag(event, block, 'move')}
                              className={`absolute -top-7 left-0 z-40 flex h-6 w-7 touch-none items-center justify-center rounded-lg border border-[#a99bff]/60 bg-[#1b1530] text-[#d4cbff] shadow-[0_4px_12px_rgba(0,0,0,0.35)] transition-opacity ${
                                selection?.kind === 'block' && selection.id === block.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              <GripVertical size={13} />
                            </button>
                            {selection?.kind === 'block' && selection.id === block.id ? (
                              <button
                                type="button"
                                aria-label="Drag to resize this image"
                                title="Drag to resize (keeps aspect ratio)"
                                onPointerDown={(event) => startBlockDrag(event, block, 'resize')}
                                className="absolute -bottom-2 -right-2 z-40 h-5 w-5 touch-none rounded-full border-2 border-[#171126] shadow-[0_3px_10px_rgba(0,0,0,0.4)]"
                                style={{ background: '#a99bff', cursor: 'nwse-resize' }}
                              />
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    ) : (
                      <TextBlockView
                        key={block.id}
                        block={block}
                        editable={editingEnabled}
                        selected={selection?.kind === 'block' && selection.id === block.id}
                        autoFocus={focusBlockId === block.id}
                        register={registerTextRef}
                        unregister={unregisterTextRef}
                        onFocusBlock={handleBlockFocus}
                        onInputBlock={handleTextInput}
                        onBlurBlock={handleTextBlur}
                        onHandlePointerDown={startBlockDrag}
                      />
                    ),
                  )
                )}

                {/* Annotations layer */}
                <div className="pointer-events-none absolute inset-0" style={{ zIndex: 20 }}>
                  {pageAnnotations.map((annotation) => {
                    if (annotation.type === 'highlight') {
                      return (
                        <div
                          key={annotation.id}
                          className="absolute rounded-[2px]"
                          style={{
                            left: annotation.x,
                            top: annotation.y,
                            width: annotation.w,
                            height: annotation.h,
                            background: annotation.color,
                            opacity: annotation.opacity,
                            mixBlendMode: 'multiply',
                            boxShadow: selectedAnnotationId === annotation.id ? '0 0 0 2px rgba(74,52,140,0.55)' : undefined,
                          }}
                        />
                      );
                    }
                    if (annotation.type === 'note') {
                      const active = selectedAnnotationId === annotation.id;
                      return (
                        <div
                          key={annotation.id}
                          className="absolute overflow-hidden rounded-[4px] border p-2 text-[12px] leading-[1.42] text-[#2b2410]"
                          style={{
                            left: annotation.x,
                            top: annotation.y,
                            width: annotation.w,
                            height: annotation.h,
                            background: annotation.color,
                            borderColor: 'rgba(48, 38, 14, 0.24)',
                            pointerEvents: tool === 'select' && !exporting ? 'auto' : 'none',
                            cursor: 'pointer',
                            boxShadow: active ? '0 0 0 2px #a99bff, 0 5px 16px rgba(40,32,8,0.24)' : '0 5px 16px rgba(40,32,8,0.22)',
                          }}
                          onPointerDown={(event) => {
                            if (tool !== 'select' || exporting) return;
                            event.stopPropagation();
                            setSelection({ kind: 'annotation', id: annotation.id });
                            setAutoFocusNoteId(annotation.id);
                          }}
                        >
                          <span className="block whitespace-pre-wrap break-words">
                            {annotation.text || <span className="italic opacity-55">Write a note in the inspector…</span>}
                          </span>
                        </div>
                      );
                    }
                    if (annotation.points.length === 0) return null;
                    return (
                      <svg
                        key={annotation.id}
                        className="pointer-events-none absolute left-0 top-0 overflow-visible"
                        width={page.width}
                        height={page.height}
                        viewBox={`0 0 ${page.width} ${page.height}`}
                      >
                        {annotation.points.length === 1 ? (
                          <circle cx={annotation.points[0][0]} cy={annotation.points[0][1]} r={annotation.width / 2} fill={annotation.color} />
                        ) : (
                          <polyline
                            points={annotation.points.map((p) => `${p[0]},${p[1]}`).join(' ')}
                            fill="none"
                            stroke={annotation.color}
                            strokeWidth={annotation.width}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={0.94}
                          />
                        )}
                      </svg>
                    );
                  })}
                  {draft?.type === 'highlight' ? (
                    <div
                      className="absolute rounded-[2px] border border-dashed"
                      style={{
                        left: Math.min(draft.x0, draft.x1),
                        top: Math.min(draft.y0, draft.y1),
                        width: Math.abs(draft.x1 - draft.x0),
                        height: Math.abs(draft.y1 - draft.y0),
                        background: highlightColor,
                        opacity: 0.4,
                        borderColor: 'rgba(40,32,10,0.45)',
                        mixBlendMode: 'multiply',
                      }}
                    />
                  ) : null}
                  {draft?.type === 'draw' && draft.points.length > 0 ? (
                    <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={page.width} height={page.height} viewBox={`0 0 ${page.width} ${page.height}`}>
                      {draft.points.length === 1 ? (
                        <circle cx={draft.points[0][0]} cy={draft.points[0][1]} r={penWidth / 2} fill={penColor} />
                      ) : (
                        <polyline
                          points={draft.points.map((p) => `${p[0]},${p[1]}`).join(' ')}
                          fill="none"
                          stroke={penColor}
                          strokeWidth={penWidth}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={0.94}
                        />
                      )}
                    </svg>
                  ) : null}
                </div>

                {/* Empty page prompt */}
                {!annotateMode && page.blocks.length === 0 && page.annotations.length === 0 && tool === 'select' && !exporting ? (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-8 text-center" style={{ zIndex: 25 }}>
                    <p className="font-display text-[24px] font-medium tracking-[-0.03em] text-[#2c3732]">Blank page</p>
                    <p className="max-w-[300px] text-[12.5px] leading-relaxed text-[#68736d]">
                      {isPdf && page.sourceImage
                        ? 'No editable text was found on this page. Switch to Annotate original to keep the scan and mark it up, or add your own text.'
                        : 'Add a text block or an image, or use the markup tools above.'}
                    </p>
                    <button
                      type="button"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={addTextBlock}
                      className="pointer-events-auto mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[#221a3b] px-3.5 py-2 text-[12px] font-bold text-[#e9e3ff] shadow-sm transition-transform hover:-translate-y-0.5"
                    >
                      <Type size={13} /> Add a text block
                    </button>
                  </div>
                ) : null}

                {/* Markup interaction surface */}
                {tool !== 'select' && !exporting ? (
                  <div
                    aria-label="Markup surface"
                    className="absolute inset-0 touch-none"
                    style={{ zIndex: 50, cursor: tool === 'note' ? 'copy' : 'crosshair' }}
                    onPointerDown={handleOverlayPointerDown}
                  />
                ) : null}
              </div>
            </div>
          </div>

          <p className="mt-2.5 px-1 text-[11px] leading-relaxed text-fog/55">
            {isPdf && pdfMode === 'annotate'
              ? 'Annotating original pages. Select a mark from the inspector list or click a note to edit it. Press Delete to remove the selected mark.'
              : 'Everything runs in this tab. Undo covers edits, moves, and marks for this session.'}
          </p>
        </div>

        {/* Inspector */}
        <aside className="glass flex min-w-0 flex-col gap-4 rounded-[24px] p-4 xl:w-[292px] xl:shrink-0">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow !text-[10px] !tracking-[0.16em]">Inspector</p>
            <span className="chip !px-2 !py-1 !text-[10px]">
              Page {pageIndex + 1} / {pages.length}
            </span>
          </div>

          {!hasSelection ? (
            <div className="glass-soft rounded-[16px] p-3.5">
              <p className="text-[12.5px] font-semibold text-mist">Nothing selected</p>
              <p className="mt-1 text-[12px] leading-relaxed text-fog/75">
                {annotateMode
                  ? 'Pick Highlight, Note, or Draw above the page. Click a note or choose a mark below to edit it.'
                  : 'Click a text block to edit it, then use these controls for type. Drag the grip above a block to move it. Drag an image corner to resize it.'}
              </p>
            </div>
          ) : null}

          {/* Text block controls */}
          {selectedText ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow !text-[10px] !tracking-[0.16em]">Text block</p>
                <span className="text-[10px] tabular-nums text-fog/50">
                  x {Math.round(selectedText.x)} · y {Math.round(selectedText.y)}
                </span>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Typeface</span>
                <select
                  className="field !min-h-[38px] !py-2 !text-[12.5px]"
                  value={selectedText.style.fontFamily}
                  onChange={(event) => updateSelectedStyle({ fontFamily: event.target.value as FontId })}
                >
                  {DOC_FONTS.map((font) => (
                    <option key={font.id} value={font.id}>
                      {font.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Size</span>
                  <select
                    className="field !min-h-[38px] !py-2 !text-[12.5px]"
                    value={selectedText.style.fontSize}
                    onChange={(event) => updateSelectedStyle({ fontSize: Number(event.target.value) })}
                  >
                    {textSizeOptions.map((size) => (
                      <option key={size} value={size}>
                        {size} px
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Line height</span>
                  <select
                    className="field !min-h-[38px] !py-2 !text-[12.5px]"
                    value={selectedText.style.lineHeight}
                    onChange={(event) => updateSelectedStyle({ lineHeight: Number(event.target.value) })}
                  >
                    {lineHeightOptions.map((height) => (
                      <option key={height} value={height}>
                        {height.toFixed(2)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Weight</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {WEIGHTS.map((weight) => {
                    const active = selectedText.style.fontWeight === weight.value;
                    return (
                      <button
                        key={weight.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateSelectedStyle({ fontWeight: weight.value })}
                        className={`rounded-[10px] border px-1 py-1.5 text-[11px] transition-colors ${
                          active
                            ? 'border-[#a99bff]/60 bg-[#a99bff]/[0.16] text-mist'
                            : 'border-white/[0.08] bg-white/[0.025] text-fog/70 hover:border-white/[0.2] hover:text-mist'
                        }`}
                        style={{ fontWeight: weight.value }}
                      >
                        {weight.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Alignment</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {ALIGNMENTS.map((option) => {
                    const active = selectedText.style.align === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-label={option.label}
                        aria-pressed={active}
                        title={option.label}
                        onClick={() => updateSelectedStyle({ align: option.value })}
                        className={`flex items-center justify-center rounded-[10px] border py-1.5 transition-colors ${
                          active
                            ? 'border-[#a99bff]/60 bg-[#a99bff]/[0.16] text-[#d9d1ff]'
                            : 'border-white/[0.08] bg-white/[0.025] text-fog/65 hover:border-white/[0.2] hover:text-mist'
                        }`}
                      >
                        <option.Icon size={14} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Ink color</span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="color"
                    aria-label="Custom text color"
                    value={/^#[0-9a-f]{6}$/i.test(selectedText.style.color) ? selectedText.style.color : '#1a2421'}
                    onChange={(event) => updateSelectedStyle({ color: event.target.value })}
                    className="h-8 w-10 cursor-pointer rounded-lg border border-white/[0.12] bg-transparent p-0.5"
                  />
                  {TEXT_SWATCHES.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Text color ${color}`}
                      onClick={() => updateSelectedStyle({ color })}
                      className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${
                        selectedText.style.color.toLowerCase() === color ? 'scale-110 border-white' : 'border-white/20'
                      }`}
                      style={{ background: color }}
                    />
                  ))}
                </div>
              </div>

              <button type="button" onClick={removeSelected} className="btn btn-soft btn-sm w-full !text-[#ffb9ad]">
                <Trash2 size={13} /> Delete text block
              </button>
            </div>
          ) : null}

          {/* Image controls */}
          {selectedImage ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow !text-[10px] !tracking-[0.16em]">Image</p>
                <span className="text-[10px] tabular-nums text-fog/50">
                  {Math.round(selectedImage.w)} × {Math.round(selectedImage.h)} px
                </span>
              </div>
              <p className="text-[12px] leading-relaxed text-fog/72">
                Drag the image or its top grip to move it. Drag the round corner handle to resize it. The aspect ratio
                stays locked.
              </p>
              {selectedImage.alt ? (
                <p className="truncate rounded-[10px] border border-white/[0.07] bg-white/[0.025] px-2.5 py-2 text-[11px] text-fog/65">
                  {selectedImage.alt}
                </p>
              ) : null}
              <button type="button" onClick={removeSelected} className="btn btn-soft btn-sm w-full !text-[#ffb9ad]">
                <Trash2 size={13} /> Delete image
              </button>
            </div>
          ) : null}

          {/* Annotation controls */}
          {selectedAnnotation?.type === 'highlight' ? (
            <div className="space-y-3">
              <p className="eyebrow !text-[10px] !tracking-[0.16em]">Highlight</p>
              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Marker color</span>
                <ColorDots
                  colors={HIGHLIGHT_COLORS}
                  value={selectedAnnotation.color}
                  onChange={(color) => updateAnnotation(selectedAnnotation.id, (a) => { if (a.type === 'highlight') a.color = color; })}
                />
              </div>
              <label className="block">
                <span className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-fog/75">
                  Strength
                  <span className="font-normal tabular-nums text-fog/55">{Math.round(selectedAnnotation.opacity * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0.15}
                  max={0.7}
                  step={0.05}
                  value={selectedAnnotation.opacity}
                  onChange={(event) => updateAnnotation(selectedAnnotation.id, (a) => { if (a.type === 'highlight') a.opacity = Number(event.target.value); })}
                  className="w-full accent-[#a99bff]"
                />
              </label>
              <button type="button" onClick={removeSelected} className="btn btn-soft btn-sm w-full !text-[#ffb9ad]">
                <Trash2 size={13} /> Delete highlight
              </button>
            </div>
          ) : null}

          {selectedAnnotation?.type === 'note' ? (
            <div className="space-y-3">
              <p className="eyebrow !text-[10px] !tracking-[0.16em]">Sticky note</p>
              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Paper color</span>
                <ColorDots
                  colors={NOTE_COLORS}
                  value={selectedAnnotation.color}
                  onChange={(color) => updateAnnotation(selectedAnnotation.id, (a) => { if (a.type === 'note') a.color = color; })}
                />
              </div>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Note text</span>
                <textarea
                  key={selectedAnnotation.id}
                  className="field !min-h-[110px] !resize-y !text-[12.5px] !leading-relaxed"
                  placeholder="Type your note…"
                  value={selectedAnnotation.text}
                  autoFocus={autoFocusNoteId === selectedAnnotation.id}
                  onFocus={() => {
                    noteSessionRef.current = false;
                    if (autoFocusNoteId) setAutoFocusNoteId(null);
                  }}
                  onBlur={() => {
                    noteSessionRef.current = false;
                  }}
                  onChange={(event) => {
                    const first = !noteSessionRef.current;
                    noteSessionRef.current = true;
                    const value = event.target.value;
                    updateAnnotation(selectedAnnotation.id, (a) => { if (a.type === 'note') a.text = value; }, first);
                  }}
                />
              </label>
              <button type="button" onClick={removeSelected} className="btn btn-soft btn-sm w-full !text-[#ffb9ad]">
                <Trash2 size={13} /> Delete note
              </button>
            </div>
          ) : null}

          {selectedAnnotation?.type === 'draw' ? (
            <div className="space-y-3">
              <p className="eyebrow !text-[10px] !tracking-[0.16em]">Ink stroke</p>
              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-fog/75">Ink color</span>
                <ColorDots
                  colors={PEN_COLORS.map((color) => ({ value: color, label: 'Ink' }))}
                  value={selectedAnnotation.color}
                  onChange={(color) => updateAnnotation(selectedAnnotation.id, (a) => { if (a.type === 'draw') a.color = color; })}
                />
              </div>
              <label className="block">
                <span className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-fog/75">
                  Stroke width
                  <span className="font-normal tabular-nums text-fog/55">{selectedAnnotation.width} px</span>
                </span>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={0.5}
                  value={selectedAnnotation.width}
                  onChange={(event) => updateAnnotation(selectedAnnotation.id, (a) => { if (a.type === 'draw') a.width = Number(event.target.value); })}
                  className="w-full accent-[#a99bff]"
                />
              </label>
              <button type="button" onClick={removeSelected} className="btn btn-soft btn-sm w-full !text-[#ffb9ad]">
                <Trash2 size={13} /> Delete stroke
              </button>
            </div>
          ) : null}

          {/* Marks on this page */}
          {pageAnnotations.length > 0 ? (
            <div className="space-y-1.5 border-t border-white/[0.07] pt-3.5">
              <p className="eyebrow !text-[10px] !tracking-[0.16em]">Marks on this page</p>
              <div className="scroll-slim max-h-[168px] space-y-1.5 overflow-y-auto pr-0.5">
                {pageAnnotations.map((annotation, index) => {
                  const active = selectedAnnotationId === annotation.id;
                  const label =
                    annotation.type === 'highlight'
                      ? `Highlight ${index + 1}`
                      : annotation.type === 'draw'
                        ? `Ink stroke ${index + 1}`
                        : annotation.text.trim() || 'Sticky note';
                  return (
                    <div
                      key={annotation.id}
                      className={`flex items-center gap-2 rounded-[11px] border px-2 py-1.5 transition-colors ${
                        active ? 'border-[#a99bff]/55 bg-[#a99bff]/[0.09]' : 'border-white/[0.07] bg-white/[0.025]'
                      }`}
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        onClick={() => {
                          if (annotation.type === 'note') {
                            setTool('select');
                            setSelection({ kind: 'annotation', id: annotation.id });
                            setAutoFocusNoteId(annotation.id);
                          } else {
                            setSelection({ kind: 'annotation', id: annotation.id });
                            setAutoFocusNoteId(null);
                          }
                        }}
                      >
                        <span className="h-3 w-3 shrink-0 rounded-[4px] border border-black/25" style={{ background: annotation.color }} />
                        <span className="truncate text-[11.5px] text-mist/85">{label}</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Delete mark"
                        title="Delete mark"
                        onClick={() => removeAnnotationById(annotation.id)}
                        className="icon-btn h-6 w-6 shrink-0 rounded-md"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Page actions */}
          <div className="space-y-2 border-t border-white/[0.07] pt-3.5">
            <p className="eyebrow !text-[10px] !tracking-[0.16em]">This page</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-soft btn-sm min-h-[36px]" onClick={addTextBlock} disabled={annotateMode || exporting !== null}>
                <Type size={13} /> Add text
              </button>
              <button
                type="button"
                className="btn btn-soft btn-sm min-h-[36px]"
                onClick={() => imageInputRef.current?.click()}
                disabled={annotateMode || exporting !== null}
              >
                <ImagePlus size={13} /> Add image
              </button>
            </div>
            <button type="button" className="btn btn-soft btn-sm min-h-[36px] w-full" onClick={addBlankPage} disabled={annotateMode || exporting !== null}>
              <Plus size={13} /> Add blank page
            </button>
            {annotateMode ? (
              <p className="text-[11px] leading-relaxed text-fog/55">Switch to Rebuild text to add blocks or pages.</p>
            ) : (
              <p className="text-[11px] leading-relaxed text-fog/55">
                Export name: <span className="text-fog/75">{exportBaseName}-edited.pdf</span> / <span className="text-fog/75">.html</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 rounded-[12px] border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-[10.5px] leading-relaxed text-fog/55">
            <ShieldCheck size={13} className="shrink-0 text-aqua" />
            Files stay in memory. Nothing is sent anywhere.
          </div>
        </aside>
      </div>
    </div>
  );
}
