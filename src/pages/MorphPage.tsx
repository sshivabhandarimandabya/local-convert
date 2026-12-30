import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Archive,
  ArrowRight,
  Check,
  Code2,
  Copy,
  FileText,
  Film,
  Image as ImageIcon,
  LoaderCircle,
  Lock,
  Music2,
  Plus,
  ShieldCheck,
  Table2,
  Volume2,
  X,
} from 'lucide-react';
import { FileDrop } from '../components/FileDrop';
import { FileGlyph, fileKindStyle } from '../components/FileGlyph';
import { ToolResults } from '../components/JobList';
import { useImagePreview } from '../hooks/useImagePreview';
import {
  convertMorphFile,
  DEFAULT_MORPH_SETTINGS,
  documentChoices,
  FLOW_META,
  flowForFile,
  MORPH_ACCEPT,
  MORPH_FLOW_ORDER,
  recommendedAudioFormat,
  recommendedImageFormat,
  recommendedSpreadsheetFormat,
  repackArchive,
  smartSettingsFor,
  type MorphFlow,
  type MorphSettings,
  type UnpackedArchive,
} from '../lib/morph';
import {
  classifyName,
  copyToClipboard,
  errorMessage,
  extOf,
  formatBytes,
  friendlyToolError,
  kindLabel,
} from '../lib/files';
import {
  CODE_LANGUAGE_LABEL,
  formatCode,
  highlightCode,
  codeLanguageForFile,
  type CodeLanguage,
} from '../lib/code';
import {
  previewDocument,
  wrapHtmlDocument,
  type DocumentPreview,
} from '../lib/documents';
import {
  readSpreadsheet,
  type Grid,
} from '../lib/spreadsheet';
import type { AudioFormat } from '../lib/audio';
import type { DocumentOutputFormat } from '../lib/documents';
import { useJobStore } from '../store/useJobStore';
import { useToastStore } from '../store/useToastStore';
import type { HandoffState } from '../types';

const FLOW_ICON: Record<MorphFlow, typeof ImageIcon> = {
  image: ImageIcon,
  document: FileText,
  spreadsheet: Table2,
  audio: Music2,
  video: Film,
  code: Code2,
  archive: Archive,
};

function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
  recommended?: boolean;
}

function ChoiceCards<T extends string>({
  choices,
  value,
  onChange,
  columns = 'grid-cols-2 sm:grid-cols-3',
}: {
  choices: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  columns?: string;
}) {
  return (
    <div className={`grid gap-2 ${columns}`}>
      {choices.map((choice) => {
        const active = choice.value === value;
        return (
          <button
            key={choice.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(choice.value)}
            className={`relative min-w-0 rounded-[14px] border px-3 py-2.5 text-left transition-all duration-160 ${
              active
                ? 'border-coral/55 bg-coral/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                : 'border-white/[0.09] bg-white/[0.028] hover:border-white/[0.2] hover:bg-white/[0.05]'
            }`}
          >
            <span className="flex items-center justify-between gap-1.5">
              <span className={`truncate text-[12.5px] font-bold ${active ? 'text-mist' : 'text-mist/85'}`}>{choice.label}</span>
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  active ? 'border-coral bg-coral text-[#25100a]' : 'border-white/20'
                }`}
              >
                {active ? <Check size={10} strokeWidth={3} /> : null}
              </span>
            </span>
            {choice.hint ? <span className="mt-1 block text-[10.5px] leading-snug text-fog/70">{choice.hint}</span> : null}
            {choice.recommended && !active ? (
              <span className="mt-1.5 inline-block rounded-full border border-coral/25 bg-coral/[0.08] px-1.5 py-0.5 text-[9.5px] font-bold text-coral">
                Suggested
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  onChange,
  accent = '#ff8a64',
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
  accent?: string;
}) {
  const fill = `${((value - min) / (max - min)) * 100}%`;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="text-[12px] font-semibold text-mist/85">{label}</span>
        <span className="rounded-md border border-white/[0.08] bg-black/20 px-1.5 py-0.5 font-mono text-[10.5px] text-fog">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ ['--range-fill' as string]: fill, ['--accent' as string]: accent }}
        aria-label={label}
      />
    </div>
  );
}

function Toggle({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-[13px] border border-white/[0.07] bg-white/[0.022] px-3 py-2.5">
      <span className="min-w-0">
        <span className="block text-[12.5px] font-semibold text-mist/90">{label}</span>
        {help ? <span className="mt-0.5 block text-[10.5px] leading-snug text-fog/70">{help}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-[22px] w-[38px] shrink-0 rounded-full border transition-colors ${
          checked ? 'border-coral/60 bg-coral' : 'border-white/15 bg-white/[0.07]'
        }`}
      >
        <span
          className={`absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-white shadow transition-all ${
            checked ? 'left-[18px]' : 'left-[3px]'
          }`}
        />
      </button>
    </label>
  );
}

const WAVE_BARS = [18, 34, 26, 48, 62, 40, 54, 78, 58, 42, 66, 86, 52, 38, 70, 60, 46, 74, 56, 32, 44, 64, 50, 28, 40, 22];

function AudioPreview({ file, url }: { file: File; url: string }) {
  const ext = extOf(file.name).toUpperCase();
  return (
    <div className="w-full max-w-[560px] px-1 py-3">
      <div className="relative mb-5 flex h-[112px] items-center justify-center gap-[3px] overflow-hidden rounded-[18px] border border-white/[0.08] bg-black/20 px-5">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_120%_at_50%_50%,rgba(255,138,100,0.18),transparent_70%)]" />
        {WAVE_BARS.map((h, i) => (
          <span
            key={i}
            className="relative w-[4px] shrink-0 rounded-full bg-gradient-to-t from-coral/35 via-coral to-butter/85"
            style={{ height: `${h}%`, opacity: 0.45 + (i % 5) * 0.11 }}
          />
        ))}
        <span className="absolute right-3 top-3 rounded-full border border-white/10 bg-black/35 px-2 py-0.5 text-[10px] font-bold text-mist/85">
          {ext || 'AUDIO'}
        </span>
      </div>
      <p className="mb-2 truncate text-center text-[12.5px] font-semibold text-mist/90">{file.name}</p>
      <audio controls src={url} className="w-full" preload="metadata" />
    </div>
  );
}

function ArchivePanel({
  unpacked,
  format,
  onFormat,
  password,
  onPassword,
  repackBusy,
  onRepack,
}: {
  unpacked: UnpackedArchive | null;
  format: 'zip' | 'tar';
  onFormat: (format: 'zip' | 'tar') => void;
  password: string;
  onPassword: (value: string) => void;
  repackBusy: boolean;
  onRepack: () => void;
}) {
  if (!unpacked) {
    return (
      <div className="flex w-full max-w-[540px] flex-col items-center px-4 py-8 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-[20px] border border-white/[0.1] bg-white/[0.04] text-fog">
          <Archive size={24} strokeWidth={1.6} />
        </span>
        <p className="mt-4 font-display text-[19px] font-medium text-mist">Unpack to see what’s inside</p>
        <p className="mt-2 max-w-[42ch] text-[12.5px] leading-relaxed text-fog/80">
          Enter the archive password in the Output panel if it has one, then press Unpack. Every file is
          extracted in this tab and bundled as a ZIP you can save. From there you can repack as ZIP or TAR,
          with optional AES-256 encryption for ZIP.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-1.5">
          <span className="chip">ZIP · password support</span>
          <span className="chip">RAR · password support</span>
          <span className="chip">TAR · no native passwords</span>
        </div>
      </div>
    );
  }

  const totalSize = unpacked.entries.reduce((sum, entry) => sum + entry.size, 0);
  return (
    <div className="grid w-full gap-3 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-aqua/20 bg-aqua/[0.06] px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-[12.5px] font-semibold text-mist">{unpacked.sourceName}</p>
          <p className="mt-0.5 text-[11px] text-fog/80">
            {unpacked.entries.length} files · {formatBytes(totalSize)} extracted from {unpacked.format.toUpperCase()}
          </p>
        </div>
        <span className="chip border-aqua/25 text-aqua">
          <Check size={11} /> Unpacked
        </span>
      </div>

      <div className="glass-inset scroll-slim max-h-[230px] overflow-y-auto rounded-[16px] p-1.5">
        {unpacked.entries.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12px] text-fog/75">This archive had no files inside.</p>
        ) : (
          unpacked.entries.map((entry, index) => (
            <div
              key={`${entry.path}-${index}`}
              className="flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 transition-colors hover:bg-white/[0.04]"
            >
              <FileGlyph name={entry.path} size="sm" />
              <span className="min-w-0 flex-1 truncate text-[12px] text-mist/90" title={entry.path}>
                {entry.path}
              </span>
              <span className="shrink-0 font-mono text-[10.5px] text-fog/65">{formatBytes(entry.size)}</span>
            </div>
          ))
        )}
      </div>

      <div className="rounded-[16px] border border-white/[0.08] bg-black/15 p-3.5">
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-[130px] flex-1">
            <span className="mb-1.5 block text-[11.5px] font-semibold text-fog/85">Repack as</span>
            <div className="grid grid-cols-2 gap-1.5 rounded-[11px] border border-white/[0.09] bg-black/20 p-1">
              {(['zip', 'tar'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => onFormat(item)}
                  className={`rounded-lg px-2 py-1.5 text-[11.5px] font-bold transition-colors ${
                    format === item ? 'bg-coral text-[#28120a]' : 'text-fog hover:text-mist'
                  }`}
                >
                  {item.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="min-w-[170px] flex-[1.3]">
            <span className="mb-1.5 block text-[11.5px] font-semibold text-fog/85">
              {format === 'zip' ? 'New ZIP password (optional)' : 'Password unavailable for TAR'}
            </span>
            <input
              type="password"
              className="field !min-h-[36px] !py-1.5 text-[12px]"
              placeholder={format === 'zip' ? 'Leave empty for no encryption' : 'Use ZIP to encrypt'}
              value={password}
              disabled={format !== 'zip'}
              autoComplete="new-password"
              onChange={(event) => onPassword(event.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={onRepack}
            disabled={repackBusy || unpacked.entries.length === 0}
            className="btn btn-accent min-h-[36px] px-3.5 text-[12px]"
          >
            {repackBusy ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowRight size={14} />}
            Repack
          </button>
        </div>
      </div>

      <details className="group rounded-[14px] border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5">
        <summary className="cursor-pointer list-none text-[11.5px] font-semibold text-fog/80 transition-colors hover:text-mist">
          Archive format details
        </summary>
        <p className="mt-2 text-[11.5px] leading-relaxed text-fog/75">
          ZIP output with a password uses AES-256 encryption. TAR keeps the archive unencrypted, as the format
          has no built-in password support. RAR and TAR inputs are unpacked, then repacked into your chosen
          format — the original RAR archive is never modified.
        </p>
      </details>
    </div>
  );
}

export function MorphPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);
  const jobs = useJobStore((s) => s.jobs);
  const addJob = useJobStore((s) => s.addJob);
  const updateJob = useJobStore((s) => s.updateJob);
  const completeJob = useJobStore((s) => s.completeJob);
  const failJob = useJobStore((s) => s.failJob);

  const [files, setFiles] = useState<File[]>([]);
  const [activeFlow, setActiveFlow] = useState<MorphFlow | null>(null);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [settings, setSettings] = useState<MorphSettings>(DEFAULT_MORPH_SETTINGS);
  const touchedRef = useRef<Set<MorphFlow>>(new Set());
  const handledNonce = useRef<number | null>(null);
  const [runningFlows, setRunningFlows] = useState<MorphFlow[]>([]);
  const [unpacked, setUnpacked] = useState<UnpackedArchive | null>(null);
  const [repackBusy, setRepackBusy] = useState(false);
  const [imageView, setImageView] = useState<'output' | 'source'>('output');
  const [docPreview, setDocPreview] = useState<DocumentPreview | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [codePreview, setCodePreview] = useState<{
    html: string;
    raw: string;
    formatted: boolean;
    error: string | null;
  } | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);
  const [sheetPreview, setSheetPreview] = useState<{
    rows: Grid;
    totalRows: number;
    totalCols: number;
    error: string | null;
  } | null>(null);

  const addFiles = (incoming: File[]) => {
    const accepted = incoming.filter((file) => flowForFile(file) !== null);
    const rejected = incoming.length - accepted.length;
    if (rejected > 0) {
      pushToast(`${rejected} ${rejected === 1 ? 'file was' : 'files were'} skipped because Morph does not handle that type yet.`, 'info');
    }
    if (accepted.length === 0) return;
    const existing = new Set(files.map(fileKey));
    const fresh = accepted.filter((file) => !existing.has(fileKey(file)));
    if (fresh.length === 0) {
      pushToast('Those files are already on the bench.', 'info');
      return;
    }
    setFiles((prev) => [...prev, ...fresh]);

    setSettings((prev) => {
      let next = prev;
      const seen = new Set<MorphFlow>();
      for (const file of fresh) {
        const flow = flowForFile(file);
        if (!flow || seen.has(flow)) continue;
        seen.add(flow);
        if (!touchedRef.current.has(flow)) next = smartSettingsFor(flow, file, next);
      }
      return next;
    });

    if (!activeFlow) {
      const firstFlow = flowForFile(fresh[0]);
      if (firstFlow) {
        setActiveFlow(firstFlow);
        setSelectedKey(fileKey(fresh[0]));
      }
    }
  };

  // Receive handoffs from the dashboard or PixelLab.
  useEffect(() => {
    const state = location.state as HandoffState | null;
    if (state?.files?.length && handledNonce.current !== state.nonce) {
      handledNonce.current = state.nonce;
      addFiles(state.files);
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const flowCounts = useMemo(() => {
    const counts = new Map<MorphFlow, number>();
    for (const file of files) {
      const flow = flowForFile(file);
      if (flow) counts.set(flow, (counts.get(flow) ?? 0) + 1);
    }
    return counts;
  }, [files]);

  const presentFlows = useMemo(
    () => MORPH_FLOW_ORDER.filter((flow) => (flowCounts.get(flow) ?? 0) > 0),
    [flowCounts],
  );

  const flowFiles = useMemo(
    () => (activeFlow ? files.filter((file) => flowForFile(file) === activeFlow) : []),
    [files, activeFlow],
  );

  const selectedFile = useMemo(() => {
    if (!flowFiles.length) return null;
    return flowFiles.find((file) => fileKey(file) === selectedKey) ?? flowFiles[0];
  }, [flowFiles, selectedKey]);

  const switchFlow = (flow: MorphFlow) => {
    setActiveFlow(flow);
    const first = files.find((file) => flowForFile(file) === flow);
    setSelectedKey(first ? fileKey(first) : '');
    setImageView('output');
  };

  const removeFile = (target: File) => {
    const remaining = files.filter((file) => fileKey(file) !== fileKey(target));
    setFiles(remaining);
    if (activeFlow) {
      const stillHere = remaining.filter((file) => flowForFile(file) === activeFlow);
      if (stillHere.length === 0) {
        const nextFile = remaining[0] ?? null;
        const nextFlow = nextFile ? flowForFile(nextFile) : null;
        setActiveFlow(nextFlow);
        setSelectedKey(nextFile ? fileKey(nextFile) : '');
      }
    }
  };

  const patchFlow = (flow: MorphFlow, patch: Record<string, unknown>) => {
    touchedRef.current.add(flow);
    setSettings((prev) => ({ ...prev, [flow]: { ...(prev[flow] as object), ...patch } }));
  };

  /* ------------------------------ Preview data ------------------------------ */

  const sourceUrl = useMemo(() => {
    if (!selectedFile || !activeFlow) return null;
    if (activeFlow === 'image' || activeFlow === 'audio' || activeFlow === 'video') {
      return URL.createObjectURL(selectedFile);
    }
    return null;
  }, [selectedFile, activeFlow]);

  useEffect(
    () => () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    },
    [sourceUrl],
  );

  const imageFile = activeFlow === 'image' ? selectedFile : null;
  const imagePayload = useMemo(
    () =>
      imageFile
        ? {
            transform: {
              format: settings.image.format,
              quality: settings.image.quality / 100,
            },
          }
        : null,
    [imageFile, settings.image.format, settings.image.quality],
  );
  const imagePreview = useImagePreview(
    imageFile,
    imagePayload,
    `${settings.image.format}:${settings.image.quality}:${imageFile?.name ?? ''}`,
    Boolean(imageFile),
  );

  useEffect(() => {
    setImageView('output');
  }, [selectedKey]);

  useEffect(() => {
    if (activeFlow !== 'document' || !selectedFile) {
      setDocPreview(null);
      setDocError(null);
      setDocLoading(false);
      return;
    }
    let cancelled = false;
    setDocLoading(true);
    setDocError(null);
    setDocPreview(null);
    previewDocument(selectedFile)
      .then((preview) => {
        if (!cancelled) setDocPreview(preview);
      })
      .catch((error) => {
        if (!cancelled) setDocError(friendlyToolError(error, 'This document could not be previewed.'));
      })
      .finally(() => {
        if (!cancelled) setDocLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeFlow, selectedFile]);

  const codeCfg = settings.code;
  useEffect(() => {
    if (activeFlow !== 'code' || !selectedFile) {
      setCodePreview(null);
      setCodeLoading(false);
      return;
    }
    let cancelled = false;
    setCodeLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const language = codeCfg.language === 'auto' ? codeLanguageForFile(selectedFile.name) : codeCfg.language;
        const original = await selectedFile.text();
        let output = original;
        let formatted = false;
        if (codeCfg.format) {
          if (!language) {
            if (!cancelled) {
              setCodePreview({
                html: '',
                raw: original,
                formatted: false,
                error: 'Prettier does not support this file type. Turn formatting off or pick a language to preview it.',
              });
            }
            return;
          }
          output = await formatCode(original, language, {
            singleQuote: codeCfg.singleQuote,
            semi: codeCfg.semi,
            printWidth: codeCfg.printWidth,
          });
          formatted = true;
        }
        const html = highlightCode(output, language ?? 'babel');
        if (!cancelled) setCodePreview({ html, raw: output, formatted, error: null });
      } catch (error) {
        if (!cancelled) {
          setCodePreview({
            html: highlightCode(await selectedFile.text().catch(() => ''), 'babel'),
            raw: '',
            formatted: false,
            error: errorMessage(error),
          });
        }
      } finally {
        if (!cancelled) setCodeLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeFlow, selectedFile, codeCfg]);

  useEffect(() => {
    if (activeFlow !== 'spreadsheet' || !selectedFile) {
      setSheetPreview(null);
      return;
    }
    let cancelled = false;
    setSheetPreview(null);
    readSpreadsheet(selectedFile)
      .then(({ rows }) => {
        if (cancelled) return;
        setSheetPreview({
          rows: rows.slice(0, 7).map((row) => row.slice(0, 8)),
          totalRows: rows.length,
          totalCols: rows.reduce((max, row) => Math.max(max, row.length), 0),
          error: null,
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setSheetPreview({ rows: [['']], totalRows: 0, totalCols: 0, error: friendlyToolError(error, 'This spreadsheet could not be previewed.') });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeFlow, selectedFile]);

  /* ------------------------------ Actions ------------------------------ */

  const morphJobs = useMemo(() => jobs.filter((job) => job.module === 'morph'), [jobs]);
  const isRunning = activeFlow ? runningFlows.includes(activeFlow) : false;

  const handleConvert = async () => {
    if (!activeFlow || !flowFiles.length || isRunning) return;
    const flow = activeFlow;
    const batch = [...flowFiles];
    const snapshot = settings;
    setRunningFlows((prev) => [...prev, flow]);
    let ok = 0;
    let failed = 0;
    const labelBase = FLOW_META[flow].plural;
    const toolLabel =
      flow === 'archive'
        ? 'Archive unpacker'
        : flow === 'code'
          ? 'Code formatter'
          : `${labelBase} converter`;
    for (const file of batch) {
      const jobId = addJob({
        inputName: file.name,
        inputSize: file.size,
        module: 'morph',
        toolId: `morph-${flow}`,
        toolLabel,
      });
      updateJob(jobId, { status: 'processing', progress: 2 });
      try {
        const output = await convertMorphFile(flow, file, snapshot, (pct) => {
          updateJob(jobId, { progress: Math.max(2, Math.min(99, Math.round(pct))) });
        }, {
          onArchiveEntries: (result) => setUnpacked(result),
        });
        completeJob(jobId, output);
        ok += 1;
      } catch (error) {
        failJob(jobId, friendlyToolError(error, 'This file could not be converted.'));
        failed += 1;
      }
    }
    setRunningFlows((prev) => prev.filter((item) => item !== flow));
    if (failed === 0) {
      pushToast(`${ok} ${ok === 1 ? 'export is' : 'exports are'} ready. Save ${ok === 1 ? 'it' : 'them'} from the queue or Recent exports.`, 'success');
    } else if (ok === 0) {
      pushToast('That did not work. Open the queue to read the exact reason.', 'error');
    } else {
      pushToast(`${ok} finished and ${failed} failed. Details are in the queue.`, 'info');
    }
  };

  const handleRepack = async () => {
    if (!unpacked || repackBusy) return;
    setRepackBusy(true);
    const jobId = addJob({
      inputName: unpacked.sourceName,
      inputSize: unpacked.entries.reduce((sum, entry) => sum + entry.size, 0),
      module: 'morph',
      toolId: 'morph-archive-repack',
      toolLabel: 'Archive packer',
    });
    updateJob(jobId, { status: 'processing', progress: 30 });
    try {
      const output = await repackArchive(unpacked, settings.archive.repackFormat, settings.archive.repackPassword);
      updateJob(jobId, { progress: 92 });
      completeJob(jobId, output);
      pushToast(`${output.name} is ready to save.`, 'success');
    } catch (error) {
      failJob(jobId, friendlyToolError(error, 'The archive could not be repacked.'));
      pushToast('The archive could not be repacked. Open the queue for details.', 'error');
    } finally {
      setRepackBusy(false);
    }
  };

  const copyCode = async () => {
    if (!codePreview?.raw) return;
    const done = await copyToClipboard(codePreview.raw);
    pushToast(done ? 'Formatted code copied.' : 'Copy was blocked by the browser. Select the text instead.', done ? 'success' : 'info');
  };

  /* ------------------------------ Render ------------------------------ */

  const selectedKind = selectedFile ? classifyName(selectedFile.name) : 'other';
  const accent = activeFlow ? FLOW_META[activeFlow].accent : '#ff8a64';

  const heading = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-coral" />
          Converter
        </p>
        <h1 className="mt-2 font-display text-[34px] text-mist sm:text-[42px]">Universal Morph</h1>
        <p className="mt-2 max-w-[68ch] text-[13.5px] leading-relaxed text-fog/85">
          One converter for images, documents, spreadsheets, audio, video frames, code, and archives. Pick a
          file, and Morph suggests the output that fits it best.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip">
          <ShieldCheck size={12} className="text-aqua" /> On-device
        </span>
        <span className="chip">7 file families</span>
        <span className="chip">Batch ready</span>
      </div>
    </div>
  );

  if (!files.length || !activeFlow) {
    const lanes: { from: string; to: string; color: string }[] = [
      { from: '.docx', to: '.pdf', color: '#a99bff' },
      { from: '.md', to: '.html', color: '#a99bff' },
      { from: '.csv', to: '.xlsx', color: '#f0ce7a' },
      { from: '.wav', to: '.mp3', color: '#ff8a64' },
    ];
    return (
      <div className="animate-page-in space-y-5" style={{ ['--accent' as string]: '#ff8a64', ['--accent-ink' as string]: '#25100a' }}>
        {heading}
        <section className="glass rounded-[28px] p-5 sm:p-7 lg:p-8">
          <div className="grid gap-6 lg:grid-cols-[1.08fr_0.92fr] lg:gap-9">
            <div className="min-w-0">
              <FileDrop
                onFiles={addFiles}
                accept={MORPH_ACCEPT}
                multiple
                title="Drop files to start converting"
                hint="or click to browse. Mix types freely — Morph sorts them into batches."
                className="min-h-[260px] sm:min-h-[300px] [&>div]:flex-col [&>div]:gap-4 [&>div]:text-center"
              />
              <div className="mt-4 flex flex-wrap gap-1.5">
                {MORPH_FLOW_ORDER.map((flow) => (
                  <span key={flow} className="chip">
                    {FLOW_META[flow].plural}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex min-w-0 flex-col justify-center">
              <p className="eyebrow">
                <span className="h-1.5 w-1.5 rounded-full bg-coral" />
                Smart by default
              </p>
              <h2 className="mt-2 text-[25px] text-mist sm:text-[30px]">The first format guess is usually right.</h2>
              <p className="mt-2 max-w-[48ch] text-[13px] leading-relaxed text-fog/80">
                Morph reads the file extension, picks a practical output, and previews the actual result.
                Change anything before you convert.
              </p>
              <div className="glass-inset mt-5 grid gap-2 rounded-[20px] p-3.5">
                {lanes.map((lane) => (
                  <div key={lane.from} className="flex items-center gap-3">
                    <span
                      className="inline-flex h-8 w-[76px] items-center justify-center rounded-[10px] border font-mono text-[11px] font-semibold"
                      style={{ color: lane.color, borderColor: `${lane.color}30`, background: `${lane.color}10` }}
                    >
                      {lane.from}
                    </span>
                    <span className="relative h-px flex-1 bg-gradient-to-r from-white/10 via-white/25 to-white/10">
                      <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: lane.color }} />
                    </span>
                    <ArrowRight size={13} className="text-fog/45" />
                    <span
                      className="inline-flex h-8 w-[76px] items-center justify-center rounded-[10px] border font-mono text-[11px] font-semibold"
                      style={{ color: '#eef5ef', borderColor: `${lane.color}30`, background: `${lane.color}14` }}
                    >
                      {lane.to}
                    </span>
                  </div>
                ))}
              </div>
              <ul className="mt-4 grid gap-2 text-[12px] text-fog/80">
                {[
                  'Drop several files of one kind to batch them under the same settings.',
                  'Audio volume leveling and video frame grabs run through FFmpeg WebAssembly.',
                  'ZIP, RAR, and TAR open in memory. Repack with AES-256 for ZIP.',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <Check size={13} className="mt-0.5 shrink-0 text-coral" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const fileCount = flowFiles.length;
  const selectedExt = selectedFile ? extOf(selectedFile.name) : '';
  const outMeta = FLOW_META[activeFlow];

  const formatChoices: Choice<string>[] =
    activeFlow === 'image'
      ? (['png', 'jpeg', 'webp'] as const).map((format) => ({
          value: format,
          label: format === 'jpeg' ? 'JPG' : format.toUpperCase(),
          hint: format === 'png' ? 'Lossless + transparency' : format === 'jpeg' ? 'Small, universal photo' : 'Small, modern, transparent',
          recommended: format === recommendedImageFormat(selectedExt),
        }))
      : activeFlow === 'audio'
        ? (['mp3', 'wav', 'ogg'] as const).map((format) => ({
            value: format,
            label: format === 'wav' ? 'WAV' : format.toUpperCase(),
            hint: format === 'mp3' ? 'Small, plays everywhere' : format === 'wav' ? 'Uncompressed PCM' : 'Open, efficient format',
            recommended: format === recommendedAudioFormat(selectedExt),
          }))
        : activeFlow === 'document' && selectedFile
          ? documentChoices(selectedFile).map((choice) => ({
              value: choice.value,
              label: choice.label,
              hint:
                choice.value === 'pdf'
                  ? 'Clean text layout'
                  : choice.value === 'html'
                    ? 'Styled web page'
                    : choice.value === 'markdown'
                      ? 'Portable Markdown'
                      : 'Plain text',
              recommended: choice.recommended,
            }))
          : activeFlow === 'spreadsheet'
            ? (['xlsx', 'csv', 'json', 'tsv'] as const).map((format) => ({
                value: format,
                label: format === 'xlsx' ? 'XLSX' : format === 'json' ? 'JSON' : format.toUpperCase(),
                hint: format === 'xlsx' ? 'Excel workbook' : format === 'json' ? 'Rows as records' : format === 'csv' ? 'Comma-separated' : 'Tab-separated',
                recommended: format === recommendedSpreadsheetFormat(selectedExt),
              }))
            : [];

  const actionLabel =
    activeFlow === 'image'
      ? `Convert ${fileCount} image${fileCount > 1 ? 's' : ''}`
      : activeFlow === 'audio'
        ? `Convert ${fileCount} audio file${fileCount > 1 ? 's' : ''}`
        : activeFlow === 'video'
          ? `Extract from ${fileCount} video${fileCount > 1 ? 's' : ''}`
          : activeFlow === 'document'
            ? `Convert ${fileCount} document${fileCount > 1 ? 's' : ''}`
            : activeFlow === 'spreadsheet'
              ? `Convert ${fileCount} spreadsheet${fileCount > 1 ? 's' : ''}`
              : activeFlow === 'code'
                ? `Format & export ${fileCount} file${fileCount > 1 ? 's' : ''}`
                : `Unpack ${fileCount} archive${fileCount > 1 ? 's' : ''}`;

  const mediaEngineHint = activeFlow === 'audio' || activeFlow === 'video';

  return (
    <div className="animate-page-in space-y-5" style={{ ['--accent' as string]: '#ff8a64', ['--accent-ink' as string]: '#25100a' }}>
      {heading}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Left: source + preview */}
        <div className="min-w-0 space-y-4">
          <section className="glass overflow-hidden rounded-[26px] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="eyebrow">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
                  Source &amp; preview
                </p>
                <h2 className="mt-1.5 text-[22px] text-mist">
                  {fileCount} {fileCount === 1 ? outMeta.label.toLowerCase() : outMeta.plural.toLowerCase()} on the bench
                </h2>
              </div>
              <span className="chip">{outMeta.hint}</span>
            </div>

            {/* Flow tabs */}
            <div className="scroll-slim -mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="File types">
              {presentFlows.map((flow) => {
                const Icon = FLOW_ICON[flow];
                const active = flow === activeFlow;
                const count = flowCounts.get(flow) ?? 0;
                return (
                  <button
                    key={flow}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => switchFlow(flow)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-[12px] border px-3 py-2 text-[12px] font-semibold transition-all ${
                      active
                        ? 'border-coral/45 bg-coral/[0.12] text-mist'
                        : 'border-white/[0.07] bg-white/[0.025] text-fog hover:border-white/[0.16] hover:text-mist'
                    }`}
                  >
                    <Icon size={14} style={{ color: active ? FLOW_META[flow].accent : undefined }} />
                    {FLOW_META[flow].plural}
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${active ? 'bg-coral text-[#28120a]' : 'bg-white/[0.07] text-fog/80'}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_248px]">
              {/* Preview frame */}
              <div className="min-w-0">
                <div className="glass-inset relative flex min-h-[320px] items-center justify-center overflow-hidden rounded-[20px] p-3 sm:p-4">
                  <div
                    className="pointer-events-none absolute inset-0 opacity-60"
                    style={{
                      backgroundImage: 'radial-gradient(rgba(226,243,234,0.12) 0.7px, transparent 0.7px)',
                      backgroundSize: '16px 16px',
                    }}
                  />
                  {!selectedFile ? null : activeFlow === 'image' ? (
                    imagePreview.error ? (
                      <div className="relative px-6 py-10 text-center">
                        <p className="text-[13px] font-semibold text-mist">Preview unavailable</p>
                        <p className="mt-1 text-[12px] text-fog/80">{imagePreview.error}</p>
                      </div>
                    ) : (
                      <div className="relative flex w-full flex-col items-center">
                        {imagePreview.loading && imageView === 'output' ? (
                          <span className="absolute right-1 top-1 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-2.5 py-1 text-[10.5px] text-fog backdrop-blur">
                            <LoaderCircle size={12} className="animate-spin" /> Rendering preview
                          </span>
                        ) : null}
                        <img
                          src={imageView === 'source' ? (sourceUrl ?? '') : (imagePreview.url ?? sourceUrl ?? '')}
                          alt={imageView === 'source' ? `Original ${selectedFile.name}` : `Converted preview of ${selectedFile.name}`}
                          className="max-h-[360px] w-auto max-w-full rounded-[12px] object-contain shadow-[0_22px_45px_-24px_rgba(0,0,0,0.9)]"
                        />
                        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                          <div className="inline-flex rounded-full border border-white/[0.09] bg-black/25 p-0.5">
                            {(['output', 'source'] as const).map((view) => (
                              <button
                                key={view}
                                type="button"
                                onClick={() => setImageView(view)}
                                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                                  imageView === view ? 'bg-white/[0.12] text-mist' : 'text-fog/75 hover:text-mist'
                                }`}
                              >
                                {view === 'output' ? 'Converted' : 'Original'}
                              </button>
                            ))}
                          </div>
                          {imageView === 'output' && imagePreview.url ? (
                            <>
                              <span className="chip">
                                {imagePreview.width} × {imagePreview.height}
                              </span>
                              <span className="chip border-coral/25 text-coral">
                                {formatBytes(imagePreview.size)}
                                {imagePreview.size !== selectedFile.size ? (
                                  <span className="opacity-80">
                                    {' '}
                                    ({imagePreview.size < selectedFile.size ? '−' : '+'}
                                    {Math.abs(Math.round((1 - imagePreview.size / selectedFile.size) * 100))}%)
                                  </span>
                                ) : null}
                              </span>
                            </>
                          ) : (
                            <span className="chip">{formatBytes(selectedFile.size)} · {selectedFile.type || selectedExt.toUpperCase()}</span>
                          )}
                        </div>
                      </div>
                    )
                  ) : activeFlow === 'audio' && sourceUrl ? (
                    <AudioPreview file={selectedFile} url={sourceUrl} />
                  ) : activeFlow === 'video' && sourceUrl ? (
                    <div className="relative w-full max-w-[600px] py-1">
                      <video controls src={sourceUrl} className="max-h-[340px] w-full rounded-[14px] bg-black shadow-2xl" preload="metadata" />
                      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                        {(settings.video.action === 'frame-png' || settings.video.action === 'frame-jpeg') && (
                          <span className="chip border-coral/25 text-coral">Still frame at {settings.video.timestamp}s</span>
                        )}
                        <span className="chip">{selectedExt.toUpperCase()} source</span>
                      </div>
                    </div>
                  ) : activeFlow === 'document' ? (
                    <div className="relative flex h-[360px] w-full flex-col overflow-hidden rounded-[14px] border border-white/[0.1] bg-[#f4f1ea]">
                      {docLoading ? (
                        <div className="flex h-full flex-col items-center justify-center gap-2 text-[#3d4b47]">
                          <LoaderCircle size={20} className="animate-spin" />
                          <span className="text-[12px] font-medium">Reading {selectedExt.toUpperCase()}…</span>
                        </div>
                      ) : docError ? (
                        <div className="flex h-full items-center justify-center px-6 text-center text-[12.5px] text-[#5c3b37]">{docError}</div>
                      ) : docPreview ? (
                        <iframe
                          title={`Preview of ${selectedFile.name}`}
                          srcDoc={wrapHtmlDocument(docPreview.title, docPreview.bodyHtml)}
                          sandbox=""
                          className="h-full w-full border-0 bg-white"
                        />
                      ) : null}
                    </div>
                  ) : activeFlow === 'code' ? (
                    <div className="relative flex h-[360px] w-full flex-col overflow-hidden rounded-[14px] border border-white/[0.08] bg-[#05100e]/85">
                      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3.5 py-2">
                        <span className="inline-flex min-w-0 items-center gap-2 text-[11.5px] text-fog">
                          <Code2 size={13} className="text-iris" />
                          <span className="truncate">
                            {codeLoading
                              ? 'Formatting preview…'
                              : codePreview?.formatted
                                ? 'Formatted with Prettier'
                                : 'Original source'}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={copyCode}
                          disabled={!codePreview?.raw || codeLoading}
                          className="btn btn-ghost btn-sm min-h-[28px] px-2 text-[11px]"
                        >
                          <Copy size={12} /> Copy
                        </button>
                      </div>
                      {codePreview?.error ? (
                        <div className="border-b border-rose/15 bg-rose/[0.08] px-3.5 py-2 text-[11.5px] leading-relaxed text-[#ffc0ca]">
                          {codePreview.error}
                        </div>
                      ) : null}
                      <pre className={`hljs scroll-slim m-0 flex-1 overflow-auto p-4 font-mono text-[12px] leading-[1.65] ${codeLoading ? 'opacity-50' : ''}`}>
                        <code dangerouslySetInnerHTML={{ __html: codePreview?.html ?? '' }} />
                      </pre>
                    </div>
                  ) : activeFlow === 'spreadsheet' ? (
                    <div className="relative flex h-[360px] w-full flex-col overflow-hidden rounded-[14px] border border-white/[0.08] bg-[#061210]/70">
                      {!sheetPreview ? (
                        <div className="flex h-full items-center justify-center gap-2 text-[12px] text-fog">
                          <LoaderCircle size={16} className="animate-spin" /> Reading cells…
                        </div>
                      ) : sheetPreview.error ? (
                        <div className="flex h-full items-center justify-center px-6 text-center text-[12.5px] text-[#ffc0ca]">
                          {sheetPreview.error}
                        </div>
                      ) : (
                        <>
                          <div className="scroll-slim flex-1 overflow-auto">
                            <table className="w-full border-collapse text-left text-[11.5px]">
                              <thead className="sticky top-0 z-10 bg-[#0c1f1c]">
                                <tr>
                                  <th className="w-9 border-b border-r border-white/[0.08] px-2 py-2 text-center font-mono text-[10px] font-medium text-fog/50">#</th>
                                  {sheetPreview.rows[0]?.map((_, c) => (
                                    <th key={c} className="border-b border-r border-white/[0.08] px-3 py-2 font-mono text-[10px] font-semibold text-butter/85">
                                      {String.fromCharCode(65 + c)}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {sheetPreview.rows.map((row, r) => (
                                  <tr key={r} className="odd:bg-white/[0.015]">
                                    <td className="border-b border-r border-white/[0.06] px-2 py-2 text-center font-mono text-[10px] text-fog/45">{r + 1}</td>
                                    {row.map((cell, c) => (
                                      <td key={c} className="max-w-[180px] truncate border-b border-r border-white/[0.06] px-3 py-2 text-mist/85" title={cell}>
                                        {cell || <span className="text-fog/25">—</span>}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div className="flex items-center justify-between border-t border-white/[0.07] px-3.5 py-2 text-[10.5px] text-fog/65">
                            <span>
                              Showing {Math.min(7, sheetPreview.totalRows)} × {Math.min(8, sheetPreview.totalCols)} of {sheetPreview.totalRows} × {sheetPreview.totalCols} cells
                            </span>
                            <span className="font-mono">{selectedExt.toUpperCase()}</span>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="relative w-full">
                      <ArchivePanel
                        unpacked={unpacked}
                        format={settings.archive.repackFormat}
                        onFormat={(format) => patchFlow('archive', { repackFormat: format })}
                        password={settings.archive.repackPassword}
                        onPassword={(value) => patchFlow('archive', { repackPassword: value })}
                        repackBusy={repackBusy}
                        onRepack={handleRepack}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* File list */}
              <div className="min-w-0">
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <span className="text-[11.5px] font-semibold text-fog/80">Files in this batch</span>
                  <span className="text-[10.5px] text-fog/55">Click to preview</span>
                </div>
                <div className="scroll-slim grid max-h-[310px] gap-1.5 overflow-y-auto pr-1">
                  {flowFiles.map((file) => {
                    const active = selectedFile ? fileKey(file) === fileKey(selectedFile) : false;
                    return (
                      <div
                        key={fileKey(file)}
                        className={`group flex items-center gap-2 rounded-[14px] border p-1.5 pr-1 transition-all ${
                          active
                            ? 'border-coral/40 bg-coral/[0.09]'
                            : 'border-white/[0.07] bg-white/[0.022] hover:border-white/[0.16]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedKey(fileKey(file))}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          aria-pressed={active}
                        >
                          <FileGlyph name={file.name} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12px] font-semibold text-mist/95">{file.name}</span>
                            <span className="mt-0.5 block text-[10.5px] text-fog/65">
                              {formatBytes(file.size)} · {kindLabel(classifyName(file.name))}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFile(file)}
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
                    accept={MORPH_ACCEPT}
                    multiple
                    compact
                    title="Add or drop more files"
                    hint="Other file types open in their own tab."
                  />
                </div>

                {selectedFile ? (
                  <div className="glass-soft mt-3 hidden rounded-[14px] p-3 lg:block">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ color: fileKindStyle(selectedKind).color, background: fileKindStyle(selectedKind).bg }}>
                        {outMeta.label === 'Image' ? <ImageIcon size={14} /> : <FileText size={14} />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-semibold text-mist/90">{selectedFile.name}</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-fog/70">
                          {outMeta.label === 'Image'
                            ? 'Converted preview uses the real image worker, so size and dimensions match the export.'
                            : outMeta.label === 'Document'
                              ? 'Preview shows extracted text and structure. PDF export uses a clean text layout.'
                              : outMeta.label === 'Spreadsheet'
                                ? 'The first rows are shown. Grouping and order are preserved on export.'
                                : outMeta.label === 'Code'
                                  ? 'Preview updates as you change formatting. Export uses the same result.'
                                  : 'Preview shows the media file on this device.'}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          {morphJobs.length > 0 ? (
            <section className="glass rounded-[26px] p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="eyebrow">
                    <span className="h-1.5 w-1.5 rounded-full bg-aqua" />
                    Output
                  </p>
                  <h2 className="mt-1.5 text-[21px] text-mist">Recent exports</h2>
                </div>
                <span className="chip">{morphJobs.length} in queue</span>
              </div>
              <ToolResults jobs={morphJobs} max={4} />
            </section>
          ) : null}
        </div>

        {/* Right: output settings */}
        <aside className="min-w-0 space-y-4 xl:sticky xl:top-[84px]">
          <section className="glass rounded-[26px] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="eyebrow">
                  <span className="h-1.5 w-1.5 rounded-full bg-coral" />
                  Output
                </p>
                <h2 className="mt-1.5 text-[21px] text-mist">Shape the result</h2>
              </div>
              <span className="chip border-coral/25 text-coral">{outMeta.plural}</span>
            </div>

            <div className="mt-4 space-y-4">
              {/* Format cards / flow-specific options */}
              {activeFlow === 'image' ? (
                <>
                  <ChoiceCards choices={formatChoices} value={settings.image.format} onChange={(value) => patchFlow('image', { format: value })} />
                  {settings.image.format !== 'png' ? (
                    <Slider
                      label="Quality"
                      value={settings.image.quality}
                      min={40}
                      max={100}
                      step={1}
                      suffix="%"
                      onChange={(value) => patchFlow('image', { quality: value })}
                    />
                  ) : null}
                  <p className="rounded-[12px] border border-white/[0.07] bg-white/[0.022] px-3 py-2.5 text-[11.5px] leading-relaxed text-fog/75">
                    The preview above is the exact output for the selected file. Pixels never leave the tab.
                  </p>
                </>
              ) : null}

              {activeFlow === 'audio' ? (
                <>
                  <div>
                    <span className="mb-2 block text-[12px] font-semibold text-mist/85">Output format</span>
                    <ChoiceCards choices={formatChoices} value={settings.audio.format} onChange={(value) => patchFlow('audio', { format: value as AudioFormat })} />
                  </div>
                  {settings.audio.format !== 'wav' ? (
                    <div>
                      <span className="mb-2 block text-[12px] font-semibold text-mist/85">Bitrate</span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[128, 192, 256, 320].map((rate) => (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => patchFlow('audio', { bitrate: rate })}
                            className={`rounded-[11px] border px-2 py-2 text-[11.5px] font-bold transition-colors ${
                              settings.audio.bitrate === rate
                                ? 'border-coral/50 bg-coral/[0.12] text-mist'
                                : 'border-white/[0.08] bg-white/[0.025] text-fog hover:text-mist'
                            }`}
                          >
                            {rate}k
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-[11px] leading-relaxed text-fog/65">Higher bitrate keeps more detail and makes a larger file.</p>
                    </div>
                  ) : null}
                  <Toggle
                    label="Level the volume"
                    help="Loudness normalization to −16 LUFS evens out quiet and loud parts."
                    checked={settings.audio.normalize}
                    onChange={(value) => patchFlow('audio', { normalize: value })}
                  />
                  {mediaEngineHint ? (
                    <div className="flex items-start gap-2.5 rounded-[13px] border border-aqua/15 bg-aqua/[0.05] px-3 py-2.5 text-[11.5px] leading-relaxed text-fog/80">
                      <Volume2 size={15} className="mt-0.5 shrink-0 text-aqua" />
                      <span>Uses FFmpeg compiled to WebAssembly. The engine is cached locally with the app (about 34 MB), and audio and video jobs work offline.</span>
                    </div>
                  ) : null}
                </>
              ) : null}

              {activeFlow === 'video' ? (
                <>
                  <div>
                    <span className="mb-2 block text-[12px] font-semibold text-mist/85">What to pull out</span>
                    <ChoiceCards
                      columns="grid-cols-2 sm:grid-cols-3"
                      value={settings.video.action}
                      onChange={(value) => patchFlow('video', { action: value })}
                      choices={[
                        { value: 'frame-png', label: 'PNG frame', hint: 'Lossless still', recommended: true },
                        { value: 'frame-jpeg', label: 'JPG frame', hint: 'Smaller still' },
                        { value: 'mp3', label: 'MP3 audio', hint: 'Soundtrack' },
                        { value: 'wav', label: 'WAV audio', hint: 'Uncompressed' },
                        { value: 'ogg', label: 'OGG audio', hint: 'Open format' },
                      ]}
                    />
                  </div>
                  {settings.video.action === 'frame-png' || settings.video.action === 'frame-jpeg' ? (
                    <div>
                      <label className="mb-1.5 block text-[12px] font-semibold text-mist/85" htmlFor="morph-frame-time">
                        Frame time
                      </label>
                      <div className="relative">
                        <input
                          id="morph-frame-time"
                          type="number"
                          min={0}
                          step={0.1}
                          className="field pr-9 font-mono"
                          value={settings.video.timestamp}
                          onChange={(event) => patchFlow('video', { timestamp: Math.max(0, Number(event.target.value) || 0) })}
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11.5px] text-fog/60">sec</span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-fog/65">Seconds from the start of the clip. Scrub the preview above to choose.</p>
                    </div>
                  ) : (
                    <>
                      {settings.video.action !== 'wav' ? (
                        <div>
                          <span className="mb-2 block text-[12px] font-semibold text-mist/85">Audio bitrate</span>
                          <div className="grid grid-cols-4 gap-1.5">
                            {[128, 192, 256, 320].map((rate) => (
                              <button
                                key={rate}
                                type="button"
                                onClick={() => patchFlow('video', { bitrate: rate })}
                                className={`rounded-[11px] border px-2 py-2 text-[11.5px] font-bold transition-colors ${
                                  settings.video.bitrate === rate
                                    ? 'border-coral/50 bg-coral/[0.12] text-mist'
                                    : 'border-white/[0.08] bg-white/[0.025] text-fog hover:text-mist'
                                }`}
                              >
                                {rate}k
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      <Toggle
                        label="Level the volume"
                        help="Loudness normalization to −16 LUFS."
                        checked={settings.video.normalize}
                        onChange={(value) => patchFlow('video', { normalize: value })}
                      />
                    </>
                  )}
                  <div className="flex items-start gap-2.5 rounded-[13px] border border-aqua/15 bg-aqua/[0.05] px-3 py-2.5 text-[11.5px] leading-relaxed text-fog/80">
                    <Film size={15} className="mt-0.5 shrink-0 text-aqua" />
                    <span>Frame grabs and audio extraction run through FFmpeg WebAssembly inside this tab. First run loads the engine once.</span>
                  </div>
                </>
              ) : null}

              {activeFlow === 'document' ? (
                <>
                  <div>
                    <span className="mb-2 block text-[12px] font-semibold text-mist/85">Convert to</span>
                    <ChoiceCards choices={formatChoices} value={settings.document.format} onChange={(value) => patchFlow('document', { format: value as DocumentOutputFormat })} />
                  </div>
                  {selectedExt === 'pdf' ? (
                    <p className="rounded-[12px] border border-white/[0.07] bg-white/[0.022] px-3 py-2.5 text-[11.5px] leading-relaxed text-fog/75">
                      Text is extracted from each page and saved as plain text, with page markers. Use PixelLab’s PDF to images or DocForge for layouts.
                    </p>
                  ) : (
                    <p className="rounded-[12px] border border-white/[0.07] bg-white/[0.022] px-3 py-2.5 text-[11.5px] leading-relaxed text-fog/75">
                      {selectedExt === 'docx'
                        ? 'Word content is read with Mammoth. HTML keeps headings, lists, tables, and bold/italic. PDF uses a clean, readable text layout.'
                        : selectedExt === 'md' || selectedExt === 'markdown'
                          ? 'Markdown is rendered into styled HTML or a clean PDF. Suggested output for Markdown is HTML.'
                          : selectedExt === 'html' || selectedExt === 'htm'
                            ? 'HTML is cleaned before conversion. PDF and TXT keep the readable text and structure.'
                            : 'Text is wrapped into clean paragraphs for PDF, or rendered as simple HTML and Markdown.'}
                    </p>
                  )}
                </>
              ) : null}

              {activeFlow === 'spreadsheet' ? (
                <>
                  <div>
                    <span className="mb-2 block text-[12px] font-semibold text-mist/85">Convert to</span>
                    <ChoiceCards columns="grid-cols-2" choices={formatChoices} value={settings.spreadsheet.format} onChange={(value) => patchFlow('spreadsheet', { format: value })} />
                  </div>
                  <p className="rounded-[12px] border border-white/[0.07] bg-white/[0.022] px-3 py-2.5 text-[11.5px] leading-relaxed text-fog/75">
                    {settings.spreadsheet.format === 'json'
                      ? 'The first row becomes field names. Duplicate headers get numeric suffixes; blank rows are skipped.'
                      : settings.spreadsheet.format === 'xlsx'
                        ? 'Creates a real Excel workbook with a frozen header row, column widths, and inline values.'
                        : 'Quoted fields, embedded commas, quotes, and line breaks are preserved.'}
                  </p>
                </>
              ) : null}

              {activeFlow === 'code' ? (
                <>
                  <div>
                    <span className="mb-2 block text-[12px] font-semibold text-mist/85">Export as</span>
                    <ChoiceCards
                      columns="grid-cols-3"
                      value={settings.code.exportAs}
                      onChange={(value) => patchFlow('code', { exportAs: value as 'source' | 'html' | 'txt' })}
                      choices={[
                        { value: 'source', label: 'Source', hint: 'Same ext.' },
                        { value: 'html', label: 'HTML', hint: 'Highlighted' },
                        { value: 'txt', label: 'TXT', hint: 'Plain text' },
                      ]}
                    />
                  </div>
                  <Toggle
                    label="Format with Prettier"
                    help="Indentation, spacing, line wrapping, and quotes are normalized before export."
                    checked={settings.code.format}
                    onChange={(value) => patchFlow('code', { format: value })}
                  />
                  <div>
                    <label className="mb-1.5 block text-[12px] font-semibold text-mist/85" htmlFor="morph-code-language">
                      Language {settings.code.format ? 'for formatting' : 'for highlighting'}
                    </label>
                    <select
                      id="morph-code-language"
                      className="field"
                      value={settings.code.language}
                      onChange={(event) => patchFlow('code', { language: event.target.value as CodeLanguage | 'auto' })}
                    >
                      <option value="auto">Auto-detect from extension</option>
                      {(Object.keys(CODE_LANGUAGE_LABEL) as CodeLanguage[]).map((lang) => (
                        <option key={lang} value={lang}>
                          {CODE_LANGUAGE_LABEL[lang]}
                        </option>
                      ))}
                    </select>
                  </div>
                  {settings.code.format ? (
                    <div className="space-y-3 rounded-[15px] border border-white/[0.07] bg-white/[0.022] p-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => patchFlow('code', { singleQuote: !settings.code.singleQuote })}
                          className={`rounded-[10px] border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                            settings.code.singleQuote
                              ? 'border-coral/45 bg-coral/[0.12] text-mist'
                              : 'border-white/[0.09] bg-white/[0.03] text-fog hover:text-mist'
                          }`}
                          aria-pressed={settings.code.singleQuote}
                        >
                          Single quotes
                        </button>
                        <button
                          type="button"
                          onClick={() => patchFlow('code', { semi: !settings.code.semi })}
                          className={`rounded-[10px] border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                            settings.code.semi
                              ? 'border-coral/45 bg-coral/[0.12] text-mist'
                              : 'border-white/[0.09] bg-white/[0.03] text-fog hover:text-mist'
                          }`}
                          aria-pressed={settings.code.semi}
                        >
                          Semicolons
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[12px] font-semibold text-mist/80">Line width</span>
                        <div className="inline-flex rounded-[10px] border border-white/[0.09] bg-black/20 p-0.5">
                          {[80, 100, 120].map((width) => (
                            <button
                              key={width}
                              type="button"
                              onClick={() => patchFlow('code', { printWidth: width })}
                              className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                                settings.code.printWidth === width ? 'bg-white/[0.12] text-mist' : 'text-fog/70 hover:text-mist'
                              }`}
                            >
                              {width}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : null}

              {activeFlow === 'archive' ? (
                <>
                  <div>
                    <label className="mb-1.5 block text-[12px] font-semibold text-mist/85" htmlFor="morph-archive-password">
                      Archive password
                    </label>
                    <div className="relative">
                      <Lock size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fog/55" />
                      <input
                        id="morph-archive-password"
                        type="password"
                        className="field pl-9 text-[12.5px]"
                        placeholder="Leave empty if there is none"
                        autoComplete="off"
                        value={settings.archive.password}
                        onChange={(event) => patchFlow('archive', { password: event.target.value })}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-fog/65">
                      Used to open encrypted ZIP or RAR files. TAR archives cannot hold passwords. Passwords stay in memory.
                    </p>
                  </div>
                  <div className="grid gap-1.5">
                    {[
                      'ZIP files: extract with a password and repack with AES-256 encryption.',
                      'RAR files: extract (including password-protected RAR4/RAR5) and repack as ZIP or TAR.',
                      'TAR files: extract and repack. TAR has no built-in encryption.',
                    ].map((line) => (
                      <div key={line} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-fog/75">
                        <Check size={13} className="mt-0.5 shrink-0 text-coral" />
                        <span>{line}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>

            <div className="mt-5 border-t border-white/[0.07] pt-4">
              <button
                type="button"
                onClick={handleConvert}
                disabled={isRunning || !selectedFile}
                className="btn btn-accent btn-lg w-full"
              >
                {isRunning ? (
                  <>
                    <LoaderCircle size={18} className="animate-spin" />
                    Working locally…
                  </>
                ) : (
                  <>
                    {actionLabel}
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
              <p className="mt-2.5 flex items-start justify-center gap-1.5 text-center text-[11px] leading-relaxed text-fog/65">
                <ShieldCheck size={13} className="mt-0.5 shrink-0 text-aqua" />
                <span>
                  {fileCount > 1
                    ? `Runs ${fileCount} jobs one after another. You can switch tabs and queue work in another studio.`
                    : 'The export lands in the queue with a Save button. Keep working while it runs.'}
                </span>
              </p>
            </div>
          </section>

          <section className="glass-soft rounded-[22px] p-4">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-mist">
              <Plus size={14} className="text-coral" />
              Batch tip
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-fog/75">
              Files of different types live in separate tabs above. Add more files at any time — each type
              keeps its own settings, and every studio shares the same queue.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
