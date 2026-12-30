import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, GripVertical, LoaderCircle, X } from 'lucide-react';
import { FileGlyph } from '../../components/FileGlyph';
import { friendlyToolError, formatBytes } from '../../lib/files';
import { openPdf, renderPdfPageDataUrl, type PDFDocumentProxy } from '../../lib/pdf';

interface ManagedPage {
  id: string;
  fileIndex: number;
  pageIndex: number;
  pageNo: number;
  fileName: string;
  thumb: string | null;
}

interface ManagerProps {
  files: File[];
  setOption: (key: string, value: unknown) => void;
}

/* ------------------------------ Merge PDFs ------------------------------ */

export function MergePdfManager({
  files,
  setOption,
  onRemoveFile,
}: ManagerProps & { onRemoveFile: (file: File) => void }) {
  const [pages, setPages] = useState<ManagedPage[]>([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const syncOrder = useCallback(
    (list: ManagedPage[]) => {
      setOption(
        '_pages',
        list.map((page) => ({ fileIndex: page.fileIndex, pageIndex: page.pageIndex })),
      );
    },
    [setOption],
  );

  useEffect(() => {
    let cancelled = false;
    const docs: { fileIndex: number; pdf: PDFDocumentProxy }[] = [];
    setPages([]);
    setError(null);
    setDragIndex(null);
    setOverIndex(null);
    syncOrder([]);

    if (files.length === 0) {
      setStatus('');
      return;
    }

    (async () => {
      try {
        const placeholders: ManagedPage[] = [];
        let total = 0;
        for (let i = 0; i < files.length; i += 1) {
          if (cancelled) return;
          setStatus(`Reading ${files[i].name}…`);
          try {
            const pdf = await openPdf(files[i]);
            docs.push({ fileIndex: i, pdf });
            for (let p = 1; p <= pdf.numPages; p += 1) {
              placeholders.push({
                id: `${i}:${p}`,
                fileIndex: i,
                pageIndex: p - 1,
                pageNo: p,
                fileName: files[i].name,
                thumb: null,
              });
              total += 1;
            }
          } catch (err) {
            if (!cancelled) {
              setError(
                (prev) =>
                  prev ??
                  `${files[i].name}: ${friendlyToolError(err, 'This PDF could not be read. It may be damaged or password-protected.')}`,
              );
            }
          }
        }
        if (cancelled) return;
        setPages(placeholders);
        syncOrder(placeholders);
        if (total === 0) {
          setStatus('');
          return;
        }
        let done = 0;
        setStatus(`Building page previews · 0 / ${total}`);
        for (const { fileIndex, pdf } of docs) {
          for (let p = 1; p <= pdf.numPages; p += 1) {
            if (cancelled) return;
            try {
              const image = await renderPdfPageDataUrl(pdf, p, 168, 'image/jpeg', 0.72);
              setPages((prev) =>
                prev.map((page) => (page.id === `${fileIndex}:${p}` ? { ...page, thumb: image.dataUrl } : page)),
              );
            } catch {
              // Leave the loading placeholder for a page that cannot be rendered.
            }
            done += 1;
            setStatus(`Building page previews · ${done} / ${total}`);
          }
        }
        setStatus('');
      } finally {
        for (const item of docs) {
          item.pdf.loadingTask.destroy().catch(() => undefined);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [files, syncOrder]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setPages(next);
    syncOrder(next);
  };

  const removePage = (index: number) => {
    const next = pages.filter((_, i) => i !== index);
    setPages(next);
    syncOrder(next);
  };

  const loading = status !== '';
  const totalSize = files.reduce((sum, file) => sum + file.size, 0);

  return (
    <div className="min-w-0">
      {files.length > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {files.map((file, index) => (
            <span
              key={`${file.name}-${file.size}-${index}`}
              className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.035] py-1 pl-1.5 pr-1 text-[11.5px] text-fog"
            >
              <FileGlyph name={file.name} size="sm" className="!h-6 !w-6 !rounded-lg" />
              <span className="max-w-[160px] truncate py-0.5 text-mist/90">{file.name}</span>
              <button
                type="button"
                onClick={() => onRemoveFile(file)}
                className="flex h-5 w-5 items-center justify-center rounded-full text-fog/60 transition-colors hover:bg-white/10 hover:text-mist"
                aria-label={`Remove ${file.name}`}
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-[11.5px] text-fog/75">
          {loading ? <LoaderCircle size={13} className="animate-spin text-butter" /> : null}
          <span>
            {loading
              ? status
              : pages.length > 0
                ? `${files.length} PDF${files.length === 1 ? '' : 's'} · ${pages.length} page${pages.length === 1 ? '' : 's'} · ${formatBytes(totalSize)}`
                : error
                  ? 'No readable pages yet'
                  : 'Add two or more PDFs to combine'}
          </span>
        </div>
        {pages.length > 0 ? <span className="text-[10.5px] text-fog/55">Drag cards or use the arrows to reorder</span> : null}
      </div>

      {error ? (
        <div className="mt-2.5 rounded-[12px] border border-rose/20 bg-rose/[0.07] px-3 py-2.5 text-[11.5px] leading-relaxed text-[#ffc0ca]">
          {error}
        </div>
      ) : null}

      <div className="glass-inset scroll-slim mt-2.5 max-h-[600px] overflow-y-auto rounded-[20px] p-2.5 sm:p-3">
        {pages.length === 0 ? (
          loading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="rounded-[14px] border border-white/[0.06] bg-white/[0.025] p-1.5">
                  <div className="mb-1.5 h-4 w-14 animate-pulse rounded bg-white/[0.07]" />
                  <div className="aspect-[3/4] animate-pulse rounded-[9px] bg-white/[0.055]" />
                </div>
              ))}
            </div>
          ) : (
            <div className="flex min-h-[180px] flex-col items-center justify-center px-4 text-center">
              <p className="font-display text-[17px] font-medium text-mist">No pages to arrange yet</p>
              <p className="mt-1.5 max-w-[42ch] text-[12px] leading-relaxed text-fog/75">
                {error ? 'Remove the unreadable file and add a PDF that opens normally.' : 'Add PDF files above. Every page then appears here as a card you can move or remove.'}
              </p>
            </div>
          )
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
            {pages.map((page, index) => {
              const isDragging = dragIndex === index;
              const isOver = dragIndex !== null && overIndex === index && dragIndex !== index;
              return (
                <div
                  key={page.id}
                  draggable
                  onDragStart={(event) => {
                    setDragIndex(index);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', page.id);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    if (overIndex !== index) setOverIndex(index);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragIndex !== null) move(dragIndex, index);
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  className={`group relative cursor-grab rounded-[14px] border p-1.5 transition-all duration-150 active:cursor-grabbing ${
                    isDragging ? 'scale-[0.97] opacity-40' : ''
                  } ${
                    isOver
                      ? 'border-butter/70 bg-butter/[0.09] shadow-[0_0_0_3px_rgba(240,206,122,0.12)]'
                      : 'border-white/[0.08] bg-white/[0.028] hover:border-white/[0.2] hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 px-0.5 pb-1.5">
                    <span className="inline-flex min-w-0 items-center gap-1 rounded-md border border-butter/20 bg-butter/[0.08] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-butter">
                      <GripVertical size={10} className="shrink-0 opacity-60" />
                      {index + 1}
                      <span className="font-normal text-fog/65">· p.{page.pageNo}</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => move(index, index - 1)}
                        disabled={index === 0}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-fog/65 transition-colors hover:bg-white/10 hover:text-mist disabled:opacity-25"
                        aria-label={`Move page ${index + 1} earlier`}
                      >
                        <ChevronLeft size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(index, index + 1)}
                        disabled={index === pages.length - 1}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-fog/65 transition-colors hover:bg-white/10 hover:text-mist disabled:opacity-25"
                        aria-label={`Move page ${index + 1} later`}
                      >
                        <ChevronRight size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removePage(index)}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-fog/65 transition-colors hover:bg-rose/15 hover:text-rose"
                        aria-label={`Remove page ${index + 1}`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                  <div className="relative aspect-[3/4] overflow-hidden rounded-[9px] border border-black/25 bg-[#f7f5ef]">
                    {page.thumb ? (
                      <img
                        src={page.thumb}
                        alt={`${page.fileName}, page ${page.pageNo}`}
                        className="h-full w-full object-contain object-top"
                        draggable={false}
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-1.5 text-[#75847f]">
                        <LoaderCircle size={15} className="animate-spin" />
                        <span className="text-[9.5px] font-semibold">p.{page.pageNo}</span>
                      </div>
                    )}
                  </div>
                  <p className="mt-1.5 truncate px-0.5 text-[10.5px] text-fog/75" title={page.fileName}>
                    {page.fileName}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ Images to PDF ------------------------------ */

export function ImagesToPdfManager({ files, setOption, onRemoveFile }: ManagerProps & { onRemoveFile: (file: File) => void }) {
  const urls = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(
    () => () => {
      for (const url of urls) URL.revokeObjectURL(url);
    },
    [urls],
  );

  const [order, setOrder] = useState<number[]>(() => files.map((_, i) => i));
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  useEffect(() => {
    const initial = files.map((_, i) => i);
    setOrder(initial);
    setOption('_order', initial);
  }, [files, setOption]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setOrder(next);
    setOption('_order', next);
  };

  const remove = (index: number) => {
    const file = files[order[index]];
    if (file) onRemoveFile(file);
  };

  if (files.length === 0) return null;

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-[11.5px] text-fog/75">
          {files.length} image{files.length === 1 ? '' : 's'} · {formatBytes(files.reduce((sum, file) => sum + file.size, 0))}
          {' '}· page 1 is first
        </span>
        <span className="text-[10.5px] text-fog/55">Drag to reorder, or use the arrows</span>
      </div>

      <div className="glass-inset scroll-slim mt-2.5 max-h-[600px] overflow-y-auto rounded-[20px] p-2.5 sm:p-3">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
          {order.map((fileIndex, index) => {
            const file = files[fileIndex];
            if (!file) return null;
            const isDragging = dragIndex === index;
            const isOver = dragIndex !== null && overIndex === index && dragIndex !== index;
            return (
              <div
                key={`${fileIndex}-${file.name}-${file.size}`}
                draggable
                onDragStart={(event) => {
                  setDragIndex(index);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', String(fileIndex));
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  if (overIndex !== index) setOverIndex(index);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragIndex !== null) move(dragIndex, index);
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                className={`group relative cursor-grab rounded-[14px] border p-1.5 transition-all duration-150 active:cursor-grabbing ${
                  isDragging ? 'scale-[0.97] opacity-40' : ''
                } ${
                  isOver
                    ? 'border-butter/70 bg-butter/[0.09] shadow-[0_0_0_3px_rgba(240,206,122,0.12)]'
                    : 'border-white/[0.08] bg-white/[0.028] hover:border-white/[0.2] hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 px-0.5 pb-1.5">
                  <span className="inline-flex items-center gap-1 rounded-md border border-butter/20 bg-butter/[0.08] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-butter">
                    <GripVertical size={10} className="shrink-0 opacity-60" />
                    {index + 1}
                  </span>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => move(index, index - 1)}
                      disabled={index === 0}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-fog/65 transition-colors hover:bg-white/10 hover:text-mist disabled:opacity-25"
                      aria-label={`Move image ${index + 1} earlier`}
                    >
                      <ChevronLeft size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(index, index + 1)}
                      disabled={index === order.length - 1}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-fog/65 transition-colors hover:bg-white/10 hover:text-mist disabled:opacity-25"
                      aria-label={`Move image ${index + 1} later`}
                    >
                      <ChevronRight size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(index)}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-fog/65 transition-colors hover:bg-rose/15 hover:text-rose"
                      aria-label={`Remove ${file.name}`}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
                <div className="relative aspect-[3/4] overflow-hidden rounded-[9px] border border-white/[0.07] bg-black/25">
                  <img
                    src={urls[fileIndex]}
                    alt={`${file.name}, page ${index + 1}`}
                    className="h-full w-full object-contain"
                    draggable={false}
                  />
                </div>
                <p className="mt-1.5 truncate px-0.5 text-[10.5px] text-fog/75" title={file.name}>
                  {file.name}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
