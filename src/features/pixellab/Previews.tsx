import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Info,
  LoaderCircle,
  Minimize2,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useImagePreview } from '../../hooks/useImagePreview';
import { extensionForMime } from '../../lib/imageEngine';
import type { ImageTransform, ImageWatermarkSource } from '../../lib/imageOps';
import { openPdf, renderPdfPageDataUrl, type PDFDocumentProxy } from '../../lib/pdf';
import {
  buildImageTransform,
  optionsCacheKey,
  watermarkSourceFromOptions,
} from '../../lib/tools';
import type { ToolOptions } from '../../lib/toolTypes';
import {
  clamp,
  extOf,
  formatBytes,
  friendlyToolError,
  hexToRgb,
} from '../../lib/files';
import type { CompressMode } from '../../lib/pdfTools';
import { estimateCompressedSize } from '../../lib/pdfTools';

/* ------------------------------ Compress PDF ------------------------------ */

const COMPRESS_MODES: {
  id: CompressMode;
  title: string;
  tag?: string;
  desc: string;
  icon: typeof Minimize2;
}[] = [
  {
    id: 'small',
    title: 'Small size',
    tag: 'Smallest',
    desc: '100 dpi JPEG pages. Best for email and forms where flattened text is fine.',
    icon: Minimize2,
  },
  {
    id: 'balanced',
    title: 'Balanced',
    tag: 'Suggested',
    desc: '144 dpi JPEG pages. Clear on screen with strong file-size savings.',
    icon: SlidersHorizontal,
  },
  {
    id: 'lossless',
    title: 'Lossless',
    desc: 'Rebuilds the PDF structure. Text, links, and vectors stay selectable. Savings vary.',
    icon: ShieldCheck,
  },
];

export function CompressPdfPanel({
  file,
  mode,
  onMode,
}: {
  file: File | null;
  mode: CompressMode;
  onMode: (mode: CompressMode) => void;
}) {
  const [estimate, setEstimate] = useState<
    | { state: 'idle' }
    | { state: 'loading' }
    | { state: 'done'; bytes: number; exact: boolean }
    | { state: 'error'; error: string }
  >({ state: 'idle' });

  useEffect(() => {
    if (!file) {
      setEstimate({ state: 'idle' });
      return;
    }
    let cancelled = false;
    setEstimate({ state: 'loading' });
    const timer = window.setTimeout(async () => {
      try {
        const result = await estimateCompressedSize(file, mode);
        if (!cancelled) setEstimate({ state: 'done', bytes: result.bytes, exact: result.exact });
      } catch (error) {
        if (!cancelled) setEstimate({ state: 'error', error: friendlyToolError(error, 'Size estimation failed for this PDF.') });
      }
    }, 360);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [file, mode]);

  const original = file?.size ?? 0;
  const estimated = estimate.state === 'done' ? estimate.bytes : null;
  const maxBar = Math.max(original, estimated ?? 0, 1);
  const saved = estimated !== null ? original - estimated : 0;
  const savedPct = estimated !== null && original > 0 ? Math.round((saved / original) * 100) : 0;

  return (
    <div className="space-y-4">
      <div>
        <span className="mb-2 block text-[12px] font-semibold text-mist/85">Compression mode</span>
        <div className="grid gap-2" role="radiogroup" aria-label="Compression mode">
          {COMPRESS_MODES.map((item) => {
            const Icon = item.icon;
            const active = item.id === mode;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onMode(item.id)}
                className={`flex items-start gap-3 rounded-[15px] border p-3 text-left transition-all duration-150 ${
                  active
                    ? 'border-butter/55 bg-butter/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]'
                    : 'border-white/[0.08] bg-white/[0.025] hover:border-white/[0.18] hover:bg-white/[0.045]'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border ${
                    active ? 'border-butter/35 bg-butter/15 text-butter' : 'border-white/[0.08] bg-white/[0.04] text-fog'
                  }`}
                >
                  <Icon size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-bold text-mist">{item.title}</span>
                    {item.tag ? (
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold ${
                          active ? 'border-butter/35 bg-butter/15 text-butter' : 'border-white/[0.09] bg-white/[0.035] text-fog/75'
                        }`}
                      >
                        {item.tag}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-fog/72">{item.desc}</span>
                </span>
                <span
                  className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                    active ? 'border-butter bg-butter text-[#2a2008]' : 'border-white/20'
                  }`}
                >
                  {active ? <Check size={10} strokeWidth={3} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-[17px] border border-white/[0.08] bg-black/20 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-mist/85">Live size estimate</span>
          {estimate.state === 'done' ? (
            <span className="chip !px-2 !py-0.5 !text-[10px]">{estimate.exact ? 'Exact' : 'Approx.'}</span>
          ) : null}
        </div>

        {!file ? (
          <p className="mt-2 text-[11.5px] leading-relaxed text-fog/70">Add a PDF to see an estimate for each mode.</p>
        ) : estimate.state === 'loading' ? (
          <div className="mt-3">
            <div className="flex items-center gap-2 text-[11.5px] text-fog/80">
              <LoaderCircle size={13} className="animate-spin text-butter" />
              Measuring locally…
            </div>
            <div className="mt-3 space-y-2.5">
              <div className="h-2.5 w-full animate-pulse rounded-full bg-white/[0.08]" />
              <div className="h-2.5 w-[38%] animate-pulse rounded-full bg-butter/25" />
            </div>
          </div>
        ) : estimate.state === 'error' ? (
          <p className="mt-2 rounded-[10px] border border-rose/20 bg-rose/[0.08] px-2.5 py-2 text-[11.5px] leading-relaxed text-[#ffc0ca]">
            {estimate.error}
          </p>
        ) : estimate.state === 'done' ? (
          <>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="text-[10.5px] text-fog/60">Original</p>
                <p className="mt-0.5 font-display text-[17px] font-medium text-fog">{formatBytes(original)}</p>
              </div>
              <ArrowRight size={15} className="mb-2 text-fog/45" />
              <div className="text-right">
                <p className="text-[10.5px] text-fog/60">Estimated output</p>
                <p className={`mt-0.5 font-display text-[25px] font-medium leading-none ${saved > 0 ? 'text-butter' : 'text-mist'}`}>
                  {formatBytes(estimate.bytes)}
                </p>
              </div>
            </div>
            <div className="mt-3.5 space-y-2">
              <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]">
                <div className="h-full rounded-full bg-white/25" style={{ width: `${(original / maxBar) * 100}%` }} />
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-butter via-butter to-coral transition-[width] duration-500"
                  style={{ width: `${Math.max(3, (estimate.bytes / maxBar) * 100)}%` }}
                />
              </div>
            </div>
            <p className={`mt-3 text-[11.5px] font-semibold ${saved > 0 ? 'text-butter' : 'text-fog/80'}`}>
              {saved > 0
                ? `${formatBytes(saved)} lighter · ${savedPct}% smaller`
                : estimate.bytes > original
                  ? `${formatBytes(estimate.bytes - original)} larger than the original. Try another mode.`
                  : 'About the same size as the original.'}
            </p>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-fog/60">
              {estimate.exact
                ? 'Measured from a full lossless rebuild of this file.'
                : 'Estimated by sampling the first and last pages. Final size can differ slightly.'}
              {mode !== 'lossless' ? ' Raster output flattens pages, so selectable text is removed.' : ''}
            </p>
          </>
        ) : null}
      </div>

      <div className="flex items-start gap-2 rounded-[13px] border border-butter/15 bg-butter/[0.045] px-3 py-2.5 text-[11.5px] leading-relaxed text-fog/80">
        <Info size={14} className="mt-0.5 shrink-0 text-butter" />
        <span>The estimate updates when you change files or modes. In a batch, it always describes the first PDF.</span>
      </div>
    </div>
  );
}

/* ------------------------------ Live image preview ------------------------------ */

export function LiveImagePreview({
  file,
  toolId,
  options,
}: {
  file: File;
  toolId: string;
  options: ToolOptions;
}) {
  const [view, setView] = useState<'output' | 'source'>('output');

  const transform: ImageTransform = useMemo(() => buildImageTransform(toolId, options), [toolId, options]);
  const watermark: ImageWatermarkSource | null = useMemo(
    () => (toolId === 'watermark' ? watermarkSourceFromOptions(options) : null),
    [toolId, options],
  );
  const cacheKey = optionsCacheKey(toolId, options);
  const preview = useImagePreview(file, { transform, watermark }, `${cacheKey}:${file.name}:${file.size}:${file.lastModified}`, true);
  const sourceUrl = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(
    () => () => {
      URL.revokeObjectURL(sourceUrl);
    },
    [sourceUrl],
  );
  useEffect(() => {
    setView('output');
  }, [file, cacheKey]);

  const showingOutput = view === 'output' && Boolean(preview.url);
  const imageSrc = showingOutput ? preview.url : sourceUrl;
  const deltaPct = preview.size && file.size ? Math.round((1 - preview.size / file.size) * 100) : 0;
  const formatLabel = preview.mime ? extensionForMime(preview.mime, 'img').toUpperCase() : '';

  return (
    <div className="w-full">
      <div className="glass-inset relative flex min-h-[300px] items-center justify-center overflow-hidden rounded-[20px] p-3 sm:p-5">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage: 'radial-gradient(rgba(226,243,234,0.12) 0.7px, transparent 0.7px)',
            backgroundSize: '16px 16px',
          }}
        />
        <span className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-black/35 px-2.5 py-1 text-[10.5px] font-semibold text-fog backdrop-blur">
          <span className={`h-1.5 w-1.5 rounded-full ${showingOutput ? 'bg-butter' : 'bg-fog/50'}`} />
          {showingOutput ? 'Live output · worker preview' : 'Original image'}
        </span>
        {preview.loading && view === 'output' ? (
          <span className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-black/35 px-2.5 py-1 text-[10.5px] text-fog backdrop-blur">
            <LoaderCircle size={12} className="animate-spin text-butter" /> Rendering
          </span>
        ) : null}
        <img
          src={imageSrc ?? undefined}
          alt={showingOutput ? 'Live output preview' : 'Original image'}
          className={`relative max-h-[420px] w-auto max-w-full rounded-[10px] object-contain shadow-[0_24px_48px_-26px_rgba(0,0,0,0.95)] transition-opacity duration-200 ${
            preview.loading && view === 'output' ? 'opacity-65' : 'opacity-100'
          }`}
        />
      </div>

      {preview.error && showingOutput === false ? (
        <div className="mt-3 flex items-start gap-2 rounded-[13px] border border-rose/20 bg-rose/[0.07] px-3 py-2.5 text-[11.5px] leading-relaxed text-[#ffc0ca]">
          <Info size={14} className="mt-0.5 shrink-0" />
          <span>{preview.error}</span>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {preview.url ? (
            <div className="inline-flex rounded-full border border-white/[0.09] bg-black/25 p-0.5">
              {(['output', 'source'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setView(item)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                    view === item ? 'bg-white/[0.12] text-mist' : 'text-fog/75 hover:text-mist'
                  }`}
                >
                  {item === 'output' ? 'Output' : 'Original'}
                </button>
              ))}
            </div>
          ) : null}
          {showingOutput && preview.width > 0 ? (
            <>
              <span className="chip">
                {preview.width} × {preview.height}
              </span>
              <span className="chip border-butter/25 text-butter">{formatBytes(preview.size)}</span>
              {formatLabel ? <span className="chip">{formatLabel}</span> : null}
              {Math.abs(deltaPct) >= 1 ? (
                <span className={`chip ${deltaPct > 0 ? 'text-aqua' : 'text-fog'}`}>
                  {deltaPct > 0 ? `${deltaPct}% smaller` : `${Math.abs(deltaPct)}% larger`}
                </span>
              ) : null}
            </>
          ) : (
            <span className="chip">{file.type || extOf(file.name).toUpperCase() || 'Image'}</span>
          )}
        </div>
      </div>
      <p className="mt-2.5 px-0.5 text-[11px] leading-relaxed text-fog/65">
        This is the real worker output for the previewed file, so dimensions and size match the export. The
        rest of the batch uses the same settings.
      </p>
    </div>
  );
}

/* ------------------------------ PDF first page ------------------------------ */

/** Approximate CSS overlay that mirrors pdf-lib watermark geometry on the rendered first page. */
function WatermarkPreviewOverlay({ watermark }: { watermark: ImageWatermarkSource }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const imageBlob = watermark.kind === 'image' ? watermark.image?.blob ?? null : null;
  const imageUrl = useMemo(() => (imageBlob ? URL.createObjectURL(imageBlob) : null), [imageBlob]);
  useEffect(
    () => () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    },
    [imageUrl],
  );

  const opacity = Math.min(1, Math.max(0, watermark.opacity));
  const rotation = watermark.rotation;
  const scale = Math.min(40, Math.max(1, watermark.scale));
  const text = watermark.text.trim();
  const ready = size.w > 0 && size.h > 0 && (watermark.kind === 'text' ? text.length > 0 : Boolean(imageUrl));
  if (!ready) {
    return <div ref={rootRef} className="pointer-events-none absolute inset-0 select-none overflow-hidden" style={{ opacity }} />;
  }

  // pdf-lib measures text and margins against the shorter page side, in points.
  const short = Math.min(size.w, size.h);
  const fontPx = Math.max(6, (short * scale) / 100);
  const edge = short * 0.04;
  const imageWidth = (size.w * scale) / 100;
  const family =
    watermark.fontFamily === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : '"Helvetica Neue", Helvetica, Arial, sans-serif';
  const markStyle = {
    color: watermark.color,
    fontFamily: family,
    fontSize: fontPx,
    fontWeight: watermark.fontFamily === 'display' ? 800 : 700,
    lineHeight: 1,
    whiteSpace: 'nowrap' as const,
  };
  const imageStyle = { width: imageWidth, height: 'auto', maxWidth: 'none' };
  const renderMark = (key: number | string) =>
    watermark.kind === 'text' ? (
      <span key={key} style={markStyle}>
        {text}
      </span>
    ) : (
      <img key={key} src={imageUrl ?? undefined} alt="" style={imageStyle} />
    );

  if (watermark.position === 'tile') {
    const markWidth = watermark.kind === 'text' ? Math.max(fontPx, text.length * fontPx * 0.62) : imageWidth;
    const gapX = Math.max(markWidth * 0.75, short * 0.065);
    const gapY = Math.max(fontPx * 1.7, short * 0.065);
    return (
      <div
        ref={rootRef}
        className="pointer-events-none absolute inset-0 flex select-none items-center justify-center overflow-hidden"
        style={{ opacity }}
      >
        <div
          className="grid"
          style={{
            transform: `rotate(${rotation}deg)`,
            gridTemplateColumns: 'repeat(3, max-content)',
            columnGap: gapX,
            rowGap: gapY,
          }}
        >
          {Array.from({ length: 15 }, (_, index) => renderMark(index))}
        </div>
      </div>
    );
  }

  const horizontal =
    watermark.position === 'center' ? 'center' : watermark.position.endsWith('left') ? 'flex-start' : 'flex-end';
  const vertical =
    watermark.position === 'center' ? 'center' : watermark.position.startsWith('top') ? 'flex-start' : 'flex-end';

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 select-none overflow-hidden" style={{ opacity }}>
      <div className="absolute flex" style={{ inset: edge, justifyContent: horizontal, alignItems: vertical }}>
        <div style={{ transform: `rotate(${rotation}deg)` }}>{renderMark('single')}</div>
      </div>
    </div>
  );
}

export function PdfPagePreview({
  file,
  watermark = null,
}: {
  file: File;
  watermark?: ImageWatermarkSource | null;
}) {
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'ready'; dataUrl: string; pageCount: number }
    | { status: 'error'; error: string }
  >({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let pdf: PDFDocumentProxy | null = null;
    setState({ status: 'loading' });
    (async () => {
      try {
        pdf = await openPdf(file);
        const image = await renderPdfPageDataUrl(pdf, 1, 620, 'image/jpeg', 0.84);
        const pageCount = pdf.numPages;
        if (!cancelled) setState({ status: 'ready', dataUrl: image.dataUrl, pageCount });
      } catch (error) {
        if (!cancelled) setState({ status: 'error', error: friendlyToolError(error, 'This PDF could not be previewed.') });
      } finally {
        if (pdf) await pdf.loadingTask.destroy().catch(() => undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file]);

  if (state.status === 'loading') {
    return (
      <div className="glass-inset relative flex min-h-[320px] w-full items-center justify-center rounded-[20px] p-5">
        <div className="w-full max-w-[300px]">
          <div className="mx-auto aspect-[3/4] w-[220px] animate-pulse rounded-[8px] bg-white/[0.08]" />
          <p className="mt-4 flex items-center justify-center gap-2 text-[12px] text-fog/75">
            <LoaderCircle size={14} className="animate-spin text-butter" />
            Rendering the first page locally…
          </p>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="glass-inset flex min-h-[320px] w-full flex-col items-center justify-center rounded-[20px] px-6 py-10 text-center">
        <p className="font-display text-[18px] font-medium text-mist">Preview unavailable</p>
        <p className="mt-2 max-w-[42ch] text-[12px] leading-relaxed text-fog/75">{state.error}</p>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="glass-inset relative flex min-h-[320px] items-center justify-center overflow-hidden rounded-[20px] p-4 sm:p-6">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage: 'radial-gradient(rgba(226,243,234,0.12) 0.7px, transparent 0.7px)',
            backgroundSize: '16px 16px',
          }}
        />
        <div className="relative inline-block max-w-full">
          <img
            src={state.dataUrl}
            alt={`First page of ${file.name}`}
            className="relative block max-h-[300px] w-auto max-w-full rounded-[6px] bg-white shadow-[0_26px_55px_-26px_rgba(0,0,0,0.95)] sm:max-h-[430px]"
          />
          {watermark ? <WatermarkPreviewOverlay watermark={watermark} /> : null}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="chip border-butter/25 text-butter">Page 1 of {state.pageCount}</span>
        <span className="chip">{formatBytes(file.size)}</span>
        <span className="chip">{watermark ? 'Live watermark preview' : 'First-page preview'}</span>
      </div>
    </div>
  );
}

/* ------------------------------ Source image / PDF ------------------------------ */

export function SourcePreview({
  file,
  gridOverlay,
}: {
  file: File;
  gridOverlay?: { rows: number; cols: number } | null;
}) {
  const ext = extOf(file.name);
  const isPdf = ext === 'pdf';
  const url = useMemo(() => (isPdf ? null : URL.createObjectURL(file)), [file, isPdf]);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setDims(null);
    setFailed(false);
  }, [file]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  if (isPdf) return <PdfPagePreview file={file} />;

  return (
    <div className="w-full">
      <div className="glass-inset relative flex min-h-[300px] items-center justify-center overflow-hidden rounded-[20px] p-4 sm:p-5">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage: 'radial-gradient(rgba(226,243,234,0.12) 0.7px, transparent 0.7px)',
            backgroundSize: '16px 16px',
          }}
        />
        {url && !failed ? (
          <div className="relative inline-block max-w-full">
            <img
              src={url}
              alt={`Preview of ${file.name}`}
              onLoad={(event) => setDims({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
              onError={() => setFailed(true)}
              className="relative max-h-[420px] w-auto max-w-full rounded-[10px] object-contain shadow-[0_24px_48px_-26px_rgba(0,0,0,0.95)]"
            />
            {gridOverlay ? (
              <div
                className="pointer-events-none absolute inset-0 rounded-[10px]"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.9) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.9) 1px, transparent 1px)',
                  backgroundSize: `${100 / Math.max(1, gridOverlay.cols)}% ${100 / Math.max(1, gridOverlay.rows)}%`,
                  boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.85)',
                }}
              />
            ) : null}
          </div>
        ) : (
          <div className="relative px-6 py-12 text-center">
            <p className="text-[13px] font-semibold text-mist">This image cannot be displayed</p>
            <p className="mt-1.5 text-[12px] text-fog/75">It may use a format this browser cannot decode. Try PNG, JPG, or WebP.</p>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="chip border-butter/25 text-butter">{ext.toUpperCase() || 'IMAGE'}</span>
        {dims ? (
          <span className="chip">
            {dims.w} × {dims.h}
          </span>
        ) : null}
        <span className="chip">{formatBytes(file.size)}</span>
        {gridOverlay ? <span className="chip">Grid {gridOverlay.rows} × {gridOverlay.cols}</span> : null}
      </div>
    </div>
  );
}

/* ------------------------------ Contact sheet mock ------------------------------ */

export function ContactSheetPreview({ files, options }: { files: File[]; options: ToolOptions }) {
  const columns = clamp(Math.round(Number(options.columns) || 3), 1, 6);
  const gap = clamp(Math.round(Number(options.gap) || 12), 0, 28);
  const labels = options.labels !== false;
  const background = String(options.background ?? '#0f1c1a');
  const maxTiles = columns * 3;
  const shown = useMemo(() => files.slice(0, maxTiles), [files, maxTiles]);
  const urls = useMemo(() => shown.map((file) => URL.createObjectURL(file)), [shown]);
  useEffect(
    () => () => {
      for (const url of urls) URL.revokeObjectURL(url);
    },
    [urls],
  );
  const rgb = hexToRgb(background);
  const lightBg = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b > 150;
  const textColor = lightBg ? 'rgba(15,25,22,0.72)' : 'rgba(232,244,238,0.74)';

  if (files.length === 0) return null;

  return (
    <div className="w-full">
      <div className="glass-inset overflow-hidden rounded-[20px] p-3 sm:p-4">
        <div
          className="mx-auto max-w-[720px] rounded-[12px] shadow-[0_24px_50px_-28px_rgba(0,0,0,0.95)]"
          style={{ backgroundColor: background, padding: gap }}
        >
          <div className="grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap }}>
            {shown.map((file, index) => (
              <div key={`${file.name}-${index}`} className="min-w-0">
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-[7px]" style={{ backgroundColor: lightBg ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)' }}>
                  <img src={urls[index]} alt="" className="h-full w-full object-contain" />
                </div>
                {labels ? (
                  <p className="mt-1 truncate px-0.5 text-[10px] font-semibold" style={{ color: textColor }}>
                    {file.name}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="chip border-butter/25 text-butter">Layout preview</span>
        <span className="chip">
          {columns} column{columns === 1 ? '' : 's'}
        </span>
        <span className="chip">{options.cellSize ?? 280}px cells</span>
        {files.length > maxTiles ? (
          <span className="chip">
            First {maxTiles} of {files.length} images shown
          </span>
        ) : null}
      </div>
      <p className="mt-2.5 px-0.5 text-[11px] leading-relaxed text-fog/65">
        The final sheet is rendered at full resolution with {options.cellSize ?? 280}px square cells. This
        lightweight preview shows order, columns, spacing, and labels.
      </p>
    </div>
  );
}
