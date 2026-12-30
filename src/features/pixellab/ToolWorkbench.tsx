import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronLeft,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { FileDrop } from '../../components/FileDrop';
import { FileGlyph } from '../../components/FileGlyph';
import { ToolResults } from '../../components/JobList';
import {
  acceptAttr,
  clamp,
  extOf,
  formatBytes,
  friendlyToolError,
  IMAGE_EXTS,
  matchesExts,
} from '../../lib/files';
import {
  hasLiveImagePreview,
  initialToolOptions,
  runToolBatch,
  watermarkSourceFromOptions,
  type ToolDef,
  type ToolOptions,
} from '../../lib/tools';
import type { CompressMode } from '../../lib/pdfTools';
import { useJobStore } from '../../store/useJobStore';
import { useToastStore } from '../../store/useToastStore';
import type { HandoffState } from '../../types';
import { OptionsForm, OptionHint } from './OptionsForm';
import { ImagesToPdfManager, MergePdfManager } from './PageManagers';
import { SignaturePad } from './SignaturePad';
import {
  CompressPdfPanel,
  ContactSheetPreview,
  LiveImagePreview,
  PdfPagePreview,
  SourcePreview,
} from './Previews';

const RUN_LABEL: Record<string, string> = {
  'merge-pdf': 'Merge PDFs',
  'split-pdf': 'Split PDF',
  'compress-pdf': 'Compress PDF',
  'rotate-pdf': 'Rotate PDF',
  'delete-pages': 'Delete pages',
  'extract-pages': 'Extract pages',
  'pdf-to-images': 'Convert to images',
  'images-to-pdf': 'Build PDF',
  'pdf-to-text': 'Extract text',
  'add-page-numbers': 'Add page numbers',
  'crop-pdf': 'Crop PDF margins',
  'resize-images': 'Resize images',
  'compress-images': 'Compress images',
  'favicon-kit': 'Build favicon kit',
  'convert-images': 'Convert images',
  'image-base64': 'Make snippet',
  'contact-sheet': 'Build contact sheet',
  'split-image': 'Split into tiles',
  'pdf-metadata': 'Save metadata',
  'watermark': 'Apply watermark',
  'sign-pdf': 'Sign PDF',
  'crop-image': 'Crop images',
  'rotate-flip-images': 'Rotate & flip',
  'image-filters': 'Apply filter',
  'image-border': 'Add frame',
  'pixelate-image': 'Pixelate images',
};

function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function acceptForTool(tool: ToolDef): string {
  const list: string[] = [];
  if (tool.accepts.includes('pdf')) list.push('.pdf');
  if (tool.accepts.includes('image')) list.push(acceptAttr(IMAGE_EXTS));
  return list.join(',');
}

function acceptLabel(tool: ToolDef): string {
  if (tool.accepts.includes('pdf') && tool.accepts.includes('image')) return 'PDF + images';
  return tool.accepts.includes('pdf') ? 'PDF' : 'Images';
}

function EmptyPreview({
  tool,
  onFiles,
}: {
  tool: ToolDef;
  onFiles: (files: File[]) => void;
}) {
  const isImage = tool.accepts.includes('image') && !tool.accepts.includes('pdf');
  return (
    <div className="mt-4">
      <FileDrop
        onFiles={onFiles}
        accept={acceptForTool(tool)}
        multiple={tool.multi}
        title={isImage ? 'Drop images here to begin' : 'Drop PDFs here to begin'}
        hint={
          tool.multi
            ? 'or click to browse. You can add more files once the first one is loaded.'
            : 'or click to browse. This tool works on one file at a time.'
        }
        className="min-h-[220px] sm:min-h-[250px] [&>div]:flex-col [&>div]:gap-4 [&>div]:text-center"
      />
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="chip">{acceptLabel(tool)}</span>
        {tool.multi ? <span className="chip">Accepts multiple files</span> : <span className="chip">Single file</span>}
        {tool.accepts.includes('image') ? <span className="chip">PNG · JPG · WebP · GIF · BMP · AVIF</span> : null}
        <span className="chip border-aqua/20 text-aqua">Stays in this tab</span>
      </div>
      {tool.tip ? (
        <p className="mt-3.5 rounded-[14px] border border-butter/15 bg-butter/[0.045] px-3.5 py-3 text-[12px] leading-relaxed text-fog/80">
          {tool.tip}
        </p>
      ) : null}
    </div>
  );
}

export function ToolWorkbench({ tool, onBack }: { tool: ToolDef; onBack: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);
  const jobs = useJobStore((s) => s.jobs);

  const [files, setFiles] = useState<File[]>([]);
  const [options, setOptions] = useState<ToolOptions>(() => ({
    ...initialToolOptions(tool),
    ...(tool.id === 'merge-pdf' ? { _pages: [] } : {}),
  }));
  const [previewIndex, setPreviewIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const handledNonce = useRef<number | null>(null);

  const setOption = useCallback((key: string, value: unknown) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
  }, []);

  const addFiles = (incoming: File[]) => {
    const accepted = incoming.filter((file) => matchesExts(file, tool.accepts));
    const rejected = incoming.length - accepted.length;
    if (rejected > 0) {
      pushToast(
        `${rejected} ${rejected === 1 ? 'file was' : 'files were'} skipped. ${tool.name} accepts ${acceptLabel(tool).toLowerCase()}${tool.accepts.includes('image') ? ' (PNG, JPG, WebP, GIF, BMP, AVIF)' : ''}.`,
        'info',
      );
    }
    if (accepted.length === 0) return;
    if (!tool.multi) {
      if (accepted.length > 1) pushToast('This tool works on one file at a time. The first file was loaded.', 'info');
      setFiles([accepted[0]]);
      setPreviewIndex(0);
      return;
    }
    const existing = new Set(files.map(fileKey));
    const fresh = accepted.filter((file) => !existing.has(fileKey(file)));
    if (fresh.length === 0) {
      pushToast('Those files are already loaded.', 'info');
      return;
    }
    if (tool.id === 'merge-pdf') setOption('_pages', []);
    if (tool.id === 'images-to-pdf') setOption('_order', []);
    setFiles((prev) => [...prev, ...fresh]);
  };

  // Files handed off from the dashboard or another studio.
  useEffect(() => {
    const state = location.state as HandoffState | null;
    if (state?.files?.length && handledNonce.current !== state.nonce) {
      handledNonce.current = state.nonce;
      addFiles(state.files);
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const removeFile = (file: File) => {
    setFiles((prev) => prev.filter((item) => item !== file));
    setPreviewIndex(0);
    if (tool.id === 'merge-pdf') setOption('_pages', []);
    if (tool.id === 'images-to-pdf') setOption('_order', []);
  };

  const removeAt = (index: number) => {
    const target = files[index];
    if (target) removeFile(target);
  };

  const startOver = () => {
    setFiles([]);
    setOptions(initialToolOptions(tool));
    setPreviewIndex(0);
    handledNonce.current = null;
    pushToast('Cleared the files and reset the settings.', 'info');
  };

  const previewIndexSafe = Math.min(previewIndex, Math.max(0, files.length - 1));
  const previewFile = files[previewIndexSafe] ?? null;
  const previewExt = previewFile ? extOf(previewFile.name) : '';

  const isPageManaged = tool.id === 'merge-pdf' || tool.id === 'images-to-pdf';
  const isSign = tool.id === 'sign-pdf';
  const isCompress = tool.id === 'compress-pdf';

  const toolJobs = useMemo(
    () => jobs.filter((job) => job.module === 'pixellab' && job.toolId === tool.id),
    [jobs, tool.id],
  );

  /* ------------------------------ Readiness ------------------------------ */
  const pagesReady =
    tool.id === 'merge-pdf'
      ? Array.isArray(options._pages) && options._pages.length > 0
      : tool.id === 'images-to-pdf'
        ? Array.isArray(options._order) && options._order.length === files.length && files.length > 0
        : true;
  const signatureReady =
    !isSign || (options._signature instanceof Uint8Array && options._signature.byteLength > 0);
  const watermarkReady =
    tool.id !== 'watermark' ||
    (options.watermarkKind === 'image'
      ? options._watermarkImage instanceof File
      : String(options.text ?? '').trim().length > 0);
  const contactReady = tool.id !== 'contact-sheet' || files.length >= 2;
  const canRun = files.length > 0 && pagesReady && signatureReady && watermarkReady && contactReady && !busy;

  let disabledNote = '';
  if (!canRun && !busy) {
    if (files.length === 0) disabledNote = 'Add a file to begin.';
    else if (!pagesReady) {
      disabledNote = tool.id === 'merge-pdf' ? 'Waiting for page previews to load…' : 'Preparing the page order…';
    } else if (!signatureReady) disabledNote = 'Add a signature in the panel on the left first.';
    else if (!watermarkReady) {
      disabledNote =
        options.watermarkKind === 'image' ? 'Add a watermark image in the settings.' : 'Enter watermark text in the settings.';
    } else if (!contactReady) disabledNote = 'Add at least two images to build a contact sheet.';
  }

  const run = async () => {
    if (!canRun) return;
    setBusy(true);
    const before = new Set(useJobStore.getState().jobs.map((job) => job.id));
    try {
      await runToolBatch(tool, files, options);
    } catch (error) {
      pushToast(friendlyToolError(error, 'The tool could not run.'), 'error');
    } finally {
      setBusy(false);
    }
    const created = useJobStore.getState().jobs.filter((job) => !before.has(job.id));
    const failed = created.filter((job) => job.status === 'error').length;
    const ok = created.length - failed;
    if (created.length === 0) return;
    if (failed === 0) {
      pushToast(`${ok} ${ok === 1 ? 'result is' : 'results are'} ready. Save ${ok === 1 ? 'it' : 'them'} under Results or in the queue.`, 'success');
    } else if (ok === 0) {
      pushToast('That did not work. Read the exact reason under Results.', 'error');
    } else {
      pushToast(`${ok} finished and ${failed} failed. Details are under Results.`, 'info');
    }
  };

  /* ------------------------------ Left panel preview ------------------------------ */
  const livePreview = hasLiveImagePreview(tool, previewFile);
  const showContactMock = tool.id === 'contact-sheet' && files.length > 0;
  const showSignaturePad = isSign;

  let previewNode: ReactNode = null;
  if (showSignaturePad) {
    previewNode = (
      <div className="mx-auto w-full max-w-[560px]">
        <SignaturePad
          value={(options._signature as Uint8Array | undefined) ?? null}
          onChange={(png) => setOption('_signature', png)}
        />
        <p className="mt-3 px-0.5 text-[11px] leading-relaxed text-fog/65">
          The signature is applied to {files.length === 1 ? 'the uploaded PDF' : `all ${files.length} PDFs in this run`} using the
          placement settings on the right. Every finished PDF gets its own download.
        </p>
      </div>
    );
  } else if (previewFile) {
    if (showContactMock) {
      previewNode = <ContactSheetPreview files={files} options={options} />;
    } else if (tool.id === 'watermark' && previewExt === 'pdf') {
      previewNode = (
        <div>
          <PdfPagePreview file={previewFile} watermark={watermarkSourceFromOptions(options)} />
          <p className="mt-2.5 px-0.5 text-[11px] leading-relaxed text-fog/65">
            Page 1 updates with your opacity, rotation, size, and position settings. The final PDF applies the same
            watermark to every page.
          </p>
        </div>
      );
    } else if (livePreview) {
      previewNode = <LiveImagePreview file={previewFile} toolId={tool.id} options={options} />;
    } else if (previewExt === 'pdf') {
      previewNode = <PdfPagePreview file={previewFile} />;
    } else {
      previewNode = (
        <SourcePreview
          file={previewFile}
          gridOverlay={
            tool.id === 'split-image'
              ? {
                  rows: clamp(Math.round(Number(options.rows) || 2), 1, 12),
                  cols: clamp(Math.round(Number(options.cols) || 2), 1, 12),
                }
              : null
          }
        />
      );
    }
  }

  const filesPanel =
    files.length > 0 && !isPageManaged ? (
      <div className="min-w-0">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <span className="text-[11.5px] font-semibold text-fog/80">
            Loaded files · {files.length}
          </span>
          {files.length > 1 ? <span className="text-[10.5px] text-fog/55">Click to preview</span> : null}
        </div>
        <div className="scroll-slim grid max-h-[292px] gap-1.5 overflow-y-auto pr-1">
          {files.map((file, index) => {
            const active = index === previewIndexSafe;
            return (
              <div
                key={`${fileKey(file)}-${index}`}
                className={`flex items-center gap-2 rounded-[14px] border p-1.5 pr-1 transition-all ${
                  active ? 'border-butter/45 bg-butter/[0.08]' : 'border-white/[0.07] bg-white/[0.022] hover:border-white/[0.16]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setPreviewIndex(index)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  aria-pressed={active}
                >
                  <FileGlyph name={file.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-semibold text-mist/95">{file.name}</span>
                    <span className="mt-0.5 block text-[10.5px] text-fog/65">
                      {formatBytes(file.size)} · {previewExt === 'pdf' ? 'PDF' : extOf(file.name).toUpperCase() || 'Image'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => removeAt(index)}
                  className="icon-btn h-7 w-7 rounded-lg opacity-60 transition-opacity hover:opacity-100"
                  aria-label={`Remove ${file.name}`}
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="mt-3">
          <FileDrop
            onFiles={addFiles}
            accept={acceptForTool(tool)}
            multiple={tool.multi}
            compact
            title={tool.multi ? 'Add or drop more files' : 'Replace this file'}
            hint={tool.multi ? 'Settings apply to every file in the list.' : 'Drop or click to choose another file.'}
          />
        </div>
        {files.length > 1 ? (
          <p className="mt-2.5 px-0.5 text-[10.5px] leading-relaxed text-fog/60">
            Preview shows {files[previewIndexSafe].name}. The run applies to all {files.length} files.
          </p>
        ) : null}
      </div>
    ) : null;

  const sourceChip = isPageManaged
    ? 'Visual page manager'
    : isSign
      ? 'Signature pad'
      : livePreview
        ? 'Real-time preview'
        : previewExt === 'pdf'
          ? 'Page preview'
          : 'Local preview';

  return (
    <div
      className="animate-page-in"
      style={{ ['--accent' as string]: '#f0ce7a', ['--accent-ink' as string]: '#2a2008' }}
    >
      <button type="button" onClick={onBack} className="btn btn-ghost btn-sm -ml-2.5 mb-3 text-fog">
        <ChevronLeft size={15} />
        All PixelLab tools
      </button>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span className="flex h-13 w-13 shrink-0 items-center justify-center rounded-[17px] border border-butter/25 bg-butter/[0.1] p-3.5 text-butter">
            <tool.icon size={23} strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <p className="eyebrow">
              <span className="h-1.5 w-1.5 rounded-full bg-butter" />
              {tool.category} · PixelLab
            </p>
            <h1 className="mt-1.5 font-display text-[31px] text-mist sm:text-[38px]">{tool.name}</h1>
            <p className="mt-2 max-w-[68ch] text-[13.5px] leading-relaxed text-fog/85">{tool.blurb}</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:pt-1">
          <span className="chip">{acceptLabel(tool)}</span>
          {tool.multi && tool.batchMode === 'perFile' ? <span className="chip border-butter/25 text-butter">Batch</span> : null}
          <span className="chip">
            <ShieldCheck size={12} className="text-aqua" /> On-device
          </span>
        </div>
      </div>

      <div className="mt-5 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Left: files, boards, previews */}
        <div className="min-w-0 space-y-4">
          <section className="glass overflow-hidden rounded-[26px] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="eyebrow">
                  <span className="h-1.5 w-1.5 rounded-full bg-butter" />
                  Source &amp; preview
                </p>
                <h2 className="mt-1.5 text-[22px] text-mist">
                  {isPageManaged
                    ? tool.id === 'merge-pdf'
                      ? 'Arrange the page board'
                      : 'Order the pages of your PDF'
                    : isSign
                      ? 'Draw, type, or upload'
                      : 'Preview & files'}
                </h2>
              </div>
              <span className="chip">{sourceChip}</span>
            </div>

            {files.length === 0 ? (
              <EmptyPreview tool={tool} onFiles={addFiles} />
            ) : isPageManaged ? (
              <div className="mt-4 space-y-3">
                <FileDrop
                  onFiles={addFiles}
                  accept={acceptForTool(tool)}
                  multiple
                  compact
                  title={tool.id === 'merge-pdf' ? 'Add more PDFs to the board' : 'Add more images'}
                  hint={
                    tool.id === 'merge-pdf'
                      ? 'New files add their pages; the board order resets when files change.'
                      : 'New images appear at the end of the PDF order.'
                  }
                />
                {tool.id === 'merge-pdf' ? (
                  <MergePdfManager files={files} setOption={setOption} onRemoveFile={removeFile} />
                ) : (
                  <ImagesToPdfManager files={files} setOption={setOption} onRemoveFile={removeFile} />
                )}
              </div>
            ) : (
              <div className={`mt-4 grid gap-4 ${filesPanel ? 'lg:grid-cols-[minmax(0,1fr)_244px]' : ''}`}>
                <div className="min-w-0">{previewNode}</div>
                {filesPanel}
              </div>
            )}
          </section>
        </div>

        {/* Right: settings + run */}
        <aside className="min-w-0 space-y-4 xl:sticky xl:top-[84px]">
          <section className="glass rounded-[26px] p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="eyebrow">
                  <span className="h-1.5 w-1.5 rounded-full bg-butter" />
                  Output
                </p>
                <h2 className="mt-1.5 text-[21px] text-mist">Tool settings</h2>
              </div>
              <button
                type="button"
                onClick={startOver}
                className="btn btn-ghost btn-sm min-h-[32px] px-2 text-[11px]"
                title="Clear files and reset settings"
              >
                <RotateCcw size={12} />
                Start over
              </button>
            </div>

            <div className="mt-4">
              {isCompress ? (
                <CompressPdfPanel
                  file={previewFile}
                  mode={(options.mode as CompressMode) ?? 'balanced'}
                  onMode={(mode) => setOption('mode', mode)}
                />
              ) : tool.fields && tool.fields.length > 0 ? (
                <OptionsForm fields={tool.fields} options={options} onChange={setOption} />
              ) : (
                <div className="space-y-2.5">
                  {tool.id === 'merge-pdf' ? (
                    <>
                      {[
                        'Add two or more PDFs with the drop zone on the left.',
                        'Drag page cards or use the arrows to set the final order. Remove any page you do not need.',
                        'Press Merge PDFs. The result is saved as merged.pdf with exactly the pages on the board.',
                      ].map((line, index) => (
                        <div key={line} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-fog/80">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-butter/25 bg-butter/[0.08] font-mono text-[10px] font-bold text-butter">
                            {index + 1}
                          </span>
                          <span>{line}</span>
                        </div>
                      ))}
                    </>
                  ) : tool.id === 'favicon-kit' ? (
                    <>
                      <p className="text-[12.5px] leading-relaxed text-fog/80">
                        This tool turns one image into a complete favicon bundle. Square crops are taken from the center.
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {['16×16', '32×32', '48×48', '64×64', '180×180', '192×192', '512×512'].map((size) => (
                          <span key={size} className="chip">
                            {size} PNG
                          </span>
                        ))}
                        <span className="chip">site.webmanifest</span>
                        <span className="chip">head-snippet.html</span>
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              {tool.tip && tool.id !== 'merge-pdf' && tool.id !== 'compress-pdf' && tool.id !== 'sign-pdf' ? (
                <div className="mt-4">
                  <OptionHint>{tool.tip}</OptionHint>
                </div>
              ) : null}

              {isSign ? (
                <div className="mt-4">
                  <OptionHint>
                    Signatures are embedded as transparent PNGs. Placements apply to each PDF in the batch; nothing is uploaded for verification.
                  </OptionHint>
                </div>
              ) : null}
            </div>

            <div className="mt-5 border-t border-white/[0.07] pt-4">
              <button type="button" onClick={run} disabled={!canRun} className="btn btn-accent btn-lg w-full">
                {busy ? (
                  <>
                    <LoaderCircle size={18} className="animate-spin" />
                    Working locally…
                  </>
                ) : (
                  <>
                    {RUN_LABEL[tool.id] ?? tool.name}
                    <tool.icon size={16} />
                  </>
                )}
              </button>
              <p className="mt-2.5 flex items-start justify-center gap-1.5 text-center text-[11px] leading-relaxed text-fog/65">
                <ShieldCheck size={13} className="mt-0.5 shrink-0 text-aqua" />
                <span>
                  {disabledNote
                    ? disabledNote
                    : files.length > 1 && tool.batchMode === 'perFile'
                      ? `Runs ${files.length} jobs one after another through the shared queue. Switch tools while they work.`
                      : tool.batchMode === 'single'
                        ? 'One job is added to the shared queue. Save the result here or from the queue.'
                        : 'The job lands in the shared queue with a Save button. Keep working while it runs.'}
                </span>
              </p>
              {files.length > 0 && tool.batchMode === 'single' && tool.id !== 'merge-pdf' && tool.id !== 'images-to-pdf' ? (
                <p className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] text-fog/55">
                  <Check size={12} className="text-aqua" />
                  {files.length === 1 ? files[0].name : `${files.length} ${tool.accepts[0] === 'image' ? 'images' : 'files'} in this run`}
                </p>
              ) : null}
            </div>
          </section>

          {toolJobs.length > 0 ? (
            <section className="glass rounded-[24px] p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[18px] text-mist">Results</h2>
                <span className="chip">{toolJobs.length} in queue</span>
              </div>
              <ToolResults jobs={toolJobs} max={4} />
            </section>
          ) : null}

          <div className="glass-soft hidden rounded-[20px] p-4 xl:block">
            <p className="text-[11.5px] leading-relaxed text-fog/70">
              <span className="font-semibold text-mist/85">Nothing uploads.</span> Every page preview, signature stroke, and
              compression sample on this screen is computed inside this browser tab. Close the tab and the working files are gone.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
