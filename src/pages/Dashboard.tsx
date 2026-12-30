import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Braces,
  Check,
  FileText,
  ShieldCheck,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { DropOrbit } from '../components/DropOrbit';
import { FileGlyph } from '../components/FileGlyph';
import { buildSuggestions, type FileSuggestion } from '../lib/suggest';
import { formatBytes, kindLabel } from '../lib/files';

// Kept as plain copy so the dashboard does not pull the tool engines into the
// first bundle. Update this number with the catalog in src/lib/tools.ts.
const TOOL_TOTAL = 26;
import type { HandoffState } from '../types';

function SuggestionRow({
  suggestion,
  onOpen,
}: {
  suggestion: FileSuggestion;
  onOpen: (to: string, files: File[]) => void;
}) {
  const total = suggestion.files.reduce((sum, f) => sum + f.size, 0);
  return (
    <div
      className="glass-soft animate-pop-in relative overflow-hidden rounded-[20px] p-4 sm:p-5"
      style={{ ['--accent' as string]: suggestion.accent }}
    >
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-1"
        style={{ background: `linear-gradient(180deg, transparent, ${suggestion.accent}, transparent)` }}
      />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <div className="relative shrink-0">
            <FileGlyph name={suggestion.files[0].name} size="lg" />
            {suggestion.files.length > 1 ? (
              <span className="absolute -bottom-1.5 -right-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-white/15 bg-ink-800 px-1 text-[10px] font-bold text-mist">
                {suggestion.files.length}
              </span>
            ) : null}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <p className="max-w-full truncate font-display text-[16px] font-medium tracking-[-0.02em] text-mist">
                {suggestion.title}
              </p>
              <span className="chip" style={{ color: suggestion.accent, borderColor: `${suggestion.accent}30` }}>
                {suggestion.files.length > 1
                  ? `${suggestion.files.length} ${kindLabel(suggestion.kind).toLowerCase()}s`
                  : kindLabel(suggestion.kind)}
              </span>
            </div>
            <p className="mt-1 text-[12px] text-fog/75">
              {formatBytes(suggestion.files.length > 1 ? total : suggestion.files[0].size)} · {suggestion.note}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
          <button
            type="button"
            onClick={() => onOpen(suggestion.primary.to, suggestion.primary.files)}
            className="btn btn-accent btn-sm min-h-[38px] px-3.5"
          >
            {suggestion.primary.label}
            <ArrowRight size={14} />
          </button>
          {suggestion.secondary ? (
            <button
              type="button"
              onClick={() => onOpen(suggestion.secondary!.to, suggestion.secondary!.files)}
              className="btn btn-soft btn-sm min-h-[38px] px-3.5"
            >
              {suggestion.secondary.label}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function MorphVisual() {
  const lanes = [
    { from: 'DOCX', to: 'PDF', fromColor: '#b7abff', toColor: '#ff9a78' },
    { from: 'WAV', to: 'MP3', fromColor: '#74dcc8', toColor: '#f0ce7a' },
    { from: 'CSV', to: 'XLSX', fromColor: '#f0ce7a', toColor: '#a8e4c1' },
  ];
  return (
    <div className="glass-inset relative mt-6 overflow-hidden rounded-[22px] p-4 sm:p-5">
      <div className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-coral/15 blur-3xl" />
      <div className="mb-3.5 flex items-center justify-between text-[11px] text-fog/70">
        <span>Live conversion lanes</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="live-dot" />
          local
        </span>
      </div>
      <div className="grid gap-2.5">
        {lanes.map((lane) => (
          <div key={lane.from} className="flex items-center gap-2.5">
            <span
              className="inline-flex h-8 min-w-[62px] items-center justify-center rounded-[10px] border px-2.5 text-[11px] font-bold tracking-[0.04em]"
              style={{ color: lane.fromColor, borderColor: `${lane.fromColor}2a`, background: `${lane.fromColor}12` }}
            >
              {lane.from}
            </span>
            <span className="relative h-px flex-1 bg-gradient-to-r from-white/15 via-coral/45 to-white/15">
              <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-coral shadow-[0_0_10px_rgba(255,138,100,0.9)]" />
            </span>
            <ArrowRight size={13} className="shrink-0 text-fog/50" />
            <span
              className="inline-flex h-8 min-w-[62px] items-center justify-center rounded-[10px] border px-2.5 text-[11px] font-bold tracking-[0.04em]"
              style={{ color: lane.toColor, borderColor: `${lane.toColor}2a`, background: `${lane.toColor}12` }}
            >
              {lane.to}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5 border-t border-white/[0.07] pt-3.5 text-[10.5px] text-fog/75">
        <span className="chip">Audio leveling</span>
        <span className="chip">Video frames</span>
        <span className="chip">ZIP · RAR · TAR</span>
        <span className="chip">Prettier code</span>
      </div>
    </div>
  );
}

function DocForgeVisual() {
  return (
    <div className="glass-inset relative mt-6 h-[236px] overflow-hidden rounded-[22px]">
      <div className="pointer-events-none absolute -left-10 -top-14 h-44 w-44 rounded-full bg-iris/20 blur-3xl" />
      {/* Paper sheet */}
      <div className="absolute left-1/2 top-7 h-[250px] w-[196px] -translate-x-1/2 rotate-[-3deg] rounded-[10px] bg-[#fbf8f1] p-4 shadow-[0_26px_40px_-18px_rgba(0,0,0,0.7)]">
        <div className="h-2 w-14 rounded-full bg-iris/70" />
        <div className="mt-3 h-3.5 w-[82%] rounded bg-[#1b2522]/85" />
        <div className="mt-2 h-2 w-[62%] rounded bg-[#1b2522]/20" />
        <div className="mt-4 space-y-1.5">
          <div className="h-1.5 w-full rounded bg-[#1b2522]/14" />
          <div className="h-1.5 w-[92%] rounded bg-[#1b2522]/14" />
          <div className="h-1.5 w-[65%] rounded bg-[#1b2522]/14" />
        </div>
        <div className="relative mt-4 rounded-md border border-iris/40 bg-iris/[0.08] p-1.5">
          <div className="h-1.5 w-[86%] rounded bg-iris/50" />
          <div className="mt-1.5 h-1.5 w-[54%] rounded bg-iris/35" />
          <span className="absolute -right-2 -top-2.5 h-3 w-3 rounded-full border-2 border-white bg-iris shadow" />
        </div>
        <div className="mt-4 space-y-1.5">
          <div className="h-1.5 w-[94%] rounded bg-[#1b2522]/12" />
          <div className="h-1.5 w-[78%] rounded bg-[#1b2522]/12" />
          <div className="h-1.5 w-[88%] rounded bg-[#1b2522]/12" />
          <div className="h-1.5 w-[52%] rounded bg-[#1b2522]/12" />
        </div>
      </div>
      {/* Floating text chip */}
      <div className="glass animate-float absolute left-3 top-[54%] rounded-xl border-white/15 bg-[#0c1e1b]/90 px-2.5 py-2 text-[10.5px] font-semibold text-mist shadow-xl [animation-delay:-1.6s] [--tilt:-2deg]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-iris" />
          Drag any block
        </span>
      </div>
      {/* Sticky note */}
      <div className="absolute right-3 top-7 w-[92px] rotate-[5deg] rounded-[6px] bg-[#f6dc84] p-2.5 text-[10px] leading-snug text-[#3f3311] shadow-[0_14px_24px_-10px_rgba(0,0,0,0.6)]">
        <span className="font-semibold">Review note</span>
        <br />
        Move this paragraph up.
      </div>
      {/* Annotation stroke */}
      <svg className="pointer-events-none absolute bottom-5 right-2 h-16 w-24 rotate-[-8deg]" viewBox="0 0 96 64" fill="none">
        <path d="M8 44c22-18 48-27 78-28" stroke="#a99bff" strokeWidth="3" strokeLinecap="round" />
        <path d="M70 8l18 8-12 15" stroke="#a99bff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {/* Toolbar chip */}
      <div className="glass absolute bottom-3.5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border-white/15 bg-[#0a1917]/90 px-2 py-1.5 shadow-xl">
        {['B', 'I', 'U'].map((l) => (
          <span key={l} className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.07] text-[10px] font-bold text-mist">
            {l}
          </span>
        ))}
        <span className="mx-1 h-3 w-px bg-white/10" />
        <span className="inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold text-iris">
          <span className="h-2 w-2 rounded-full bg-iris" />
          Highlight
        </span>
      </div>
    </div>
  );
}

function PixelLabVisual() {
  return (
    <div className="grid h-full grid-cols-2 gap-2.5">
      {/* Compression tile */}
      <div className="glass-inset col-span-2 flex items-center gap-4 rounded-[20px] p-4 sm:col-span-1 sm:flex-col sm:items-stretch">
        <div className="flex flex-1 items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-fog/80">Compress PDF</span>
          <span className="font-mono text-[10.5px] text-butter">-72%</span>
        </div>
        <div className="mt-0 flex flex-1 flex-col gap-2 sm:mt-2">
          <div className="h-8 rounded-[9px] border border-white/[0.09] bg-white/[0.05] p-1.5">
            <div className="h-full w-[86%] rounded-md bg-gradient-to-r from-coral/75 to-butter/70" />
          </div>
          <div className="relative h-8 rounded-[9px] border border-butter/25 bg-butter/[0.07] p-1.5">
            <div className="h-full w-[24%] rounded-md bg-butter" />
            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9.5px] font-bold text-butter">1.9 MB</span>
          </div>
        </div>
      </div>
      {/* Signature tile */}
      <div className="glass-soft relative flex flex-col justify-between overflow-hidden rounded-[20px] p-3.5">
        <span className="text-[10.5px] font-semibold text-fog/75">Sign PDF</span>
        <svg viewBox="0 0 140 46" className="mt-3 h-12 w-full" fill="none" aria-hidden="true">
          <path
            d="M6 34c9-17 15-22 19-20 5 3 1 20 7 20 8 0 11-24 19-24 6 0 3 17 9 17 7 0 10-12 16-12 5 0 5 9 11 9 8 0 13-15 22-15 7 0 8 9 14 9 6 0 9-5 14-9"
            stroke="#f0ce7a"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path d="M22 41c28 3 60 2 98-1" stroke="#f0ce7a" strokeOpacity="0.45" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        <span className="mt-1 text-[10px] text-fog/60">Drawn, typed, or uploaded</span>
      </div>
      {/* Watermark / image tile */}
      <div className="glass-soft relative flex flex-col justify-between overflow-hidden rounded-[20px] p-3.5">
        <span className="text-[10.5px] font-semibold text-fog/75">Watermark &amp; frames</span>
        <div className="relative mt-3 h-[66px] overflow-hidden rounded-[12px] bg-gradient-to-br from-[#ff9d78] via-[#e8b57a] to-[#62c9b8]">
          <div className="absolute left-2 top-2 h-7 w-7 rounded-full bg-[#0a1a17]/35 backdrop-blur-sm" />
          <div className="absolute bottom-0 right-0 h-8 w-12 rounded-tl-[20px] bg-[#0a1a17]/25" />
          <span className="absolute inset-0 flex rotate-[-16deg] items-center justify-center text-[11px] font-extrabold tracking-[0.12em] text-white/65">
            DRAFT
          </span>
        </div>
        <div className="mt-2.5 flex items-center gap-1.5 text-[10px] text-fog/65">
          <span className="chip !px-2 !py-0.5 !text-[9.5px]">{TOOL_TOTAL} tools</span>
          <span>PDF + image</span>
        </div>
      </div>
    </div>
  );
}

export function Dashboard() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dropped, setDropped] = useState<File[]>([]);
  const suggestions = useMemo(() => buildSuggestions(dropped), [dropped]);

  const addFiles = (incoming: File[]) => {
    if (!incoming.length) return;
    setDropped((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}:${f.lastModified}`));
      const fresh = incoming.filter((f) => !seen.has(`${f.name}:${f.size}:${f.lastModified}`));
      return [...prev, ...fresh];
    });
  };

  const openSuggestion = (to: string, files: File[]) => {
    const state: HandoffState = { files, nonce: Date.now() };
    navigate(to, { state });
  };

  const clearDropped = () => setDropped([]);

  const scrollToSuggestions = () => {
    document.getElementById('studio-suggestions')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="animate-page-in space-y-7 lg:space-y-9">
      {/* Hero */}
      <section className="glass accent-surface overflow-hidden rounded-[30px] p-5 sm:p-8 lg:rounded-[34px] lg:p-10 xl:p-11">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              'radial-gradient(800px 360px at 86% 40%, rgba(255,138,100,0.13), transparent 66%), radial-gradient(600px 380px at 8% 100%, rgba(111,214,194,0.07), transparent 65%)',
          }}
        />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-6 xl:gap-10">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.11] bg-white/[0.045] py-1.5 pl-2.5 pr-3.5 text-[11.5px] font-semibold text-fog">
              <span className="live-dot" />
              Private file workshop
              <span className="mx-0.5 h-3 w-px bg-white/15" />
              <span className="text-mist/90">Runs in your browser</span>
            </div>

            <h1 className="mt-5 font-display text-[43px] font-[560] leading-[0.95] tracking-[-0.05em] text-mist sm:text-[60px] lg:text-[58px] xl:text-[72px]">
              Every file,
              <br />
              <span className="bg-gradient-to-r from-[#fff1e6] via-[#ffd4bf] to-[#ff9f7c] bg-clip-text text-transparent">
                handled here.
              </span>
            </h1>

            <p className="mt-5 max-w-[48ch] text-[14px] leading-relaxed text-fog sm:text-[15.5px]">
              Convert, edit, sign, and polish PDFs, images, audio, documents, and archives in one quiet
              workspace. Everything runs on this device, so nothing uploads and nothing waits on a server.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn btn-primary btn-lg"
              >
                <Upload size={17} />
                Browse files
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => {
                  addFiles(Array.from(event.target.files ?? []));
                  event.target.value = '';
                }}
              />
              <Link to="/morph" className="btn btn-soft btn-lg">
                Explore Universal Morph
                <ArrowUpRight size={16} />
              </Link>
            </div>

            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-fog/80">
              {[
                ['0 bytes uploaded', ShieldCheck],
                [`${TOOL_TOTAL} PDF & image tools`, Braces],
                ['Works offline as an app', WifiOff],
              ].map(([label, Icon]) => {
                const I = Icon as typeof Check;
                return (
                  <li key={label as string} className="inline-flex items-center gap-1.5">
                    <I size={14} className="text-aqua/90" />
                    {label as string}
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="relative hidden min-w-0 sm:block">
            <DropOrbit onFiles={addFiles} />
            <p className="mt-1 text-center text-[11px] text-fog/60">
              Smart suggestions appear instantly. Nothing is converted until you choose.
            </p>
          </div>
        </div>
      </section>

      {/* Smart suggestions */}
      {suggestions.length > 0 ? (
        <section id="studio-suggestions" className="glass rounded-[28px] p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3 px-1">
            <div>
              <p className="eyebrow">
                <span className="h-1.5 w-1.5 rounded-full bg-coral" />
                Sorted for you
              </p>
              <h2 className="mt-1.5 text-[25px] text-mist sm:text-[29px]">
                {dropped.length === 1 ? 'One file. Here’s the best next step.' : `${dropped.length} files, matched to studios.`}
              </h2>
              <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-fog/80">
                These picks come from the file type and how many files you dropped. Choose another action or
                open a studio to see every option.
              </p>
            </div>
            <button type="button" onClick={clearDropped} className="btn btn-ghost btn-sm">
              <X size={14} />
              Clear
            </button>
          </div>
          <div className="grid gap-2.5">
            {suggestions.map((suggestion) => (
              <SuggestionRow key={suggestion.id} suggestion={suggestion} onOpen={openSuggestion} />
            ))}
          </div>
          {dropped.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] px-1 pt-3.5 text-[11.5px] text-fog/70">
              <span>
                Holding {dropped.length} {dropped.length === 1 ? 'file' : 'files'} ({formatBytes(dropped.reduce((s, f) => s + f.size, 0))}) in this tab only.
              </span>
              <button type="button" onClick={scrollToSuggestions} className="inline-flex items-center gap-1 text-fog hover:text-mist">
                Keep browsing below
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Studios */}
      <section aria-labelledby="studios-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3 px-1">
          <div>
            <p className="eyebrow">
              <span className="h-1.5 w-1.5 rounded-full bg-aqua" />
              The studios
            </p>
            <h2 id="studios-heading" className="mt-1.5 text-[28px] text-mist sm:text-[36px]">
              Three studios, one quiet bench.
            </h2>
          </div>
          <p className="max-w-[42ch] text-[13px] leading-relaxed text-fog/75 sm:text-right">
            Each studio shares the same queue, the same shortcuts, and the same promise: your files never
            leave this device.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
          {/* Universal Morph */}
          <Link
            to="/morph"
            className="glass group relative flex flex-col overflow-hidden rounded-[28px] p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-coral/30 sm:p-6 lg:col-span-7"
            style={{ ['--accent' as string]: '#ff8a64' }}
          >
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-coral/[0.13] blur-3xl transition-opacity group-hover:opacity-100" />
            <div className="relative flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-[15px] border border-coral/25 bg-coral/[0.11] text-coral">
                  <ArrowRight size={19} />
                </span>
                <div>
                  <p className="text-[11.5px] font-semibold text-coral/90">Converter</p>
                  <h3 className="mt-0.5 text-[24px] text-mist sm:text-[28px]">Universal Morph</h3>
                </div>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04] text-fog transition-all duration-200 group-hover:border-coral/40 group-hover:bg-coral group-hover:text-[#28120a]">
                <ArrowUpRight size={16} />
              </span>
            </div>
            <p className="relative mt-4 max-w-[52ch] text-[13.5px] leading-relaxed text-fog/85">
              One converter for images, audio, video frames, documents, spreadsheets, code, and archives.
              Smart format picks do the first guess for you.
            </p>
            <MorphVisual />
            <div className="relative mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[11.5px] text-fog/75">
              {['Smart formats', 'Loudness leveling', 'Password ZIP', 'Prettier formatting'].map((label) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <Check size={12} className="text-coral" />
                  {label}
                </span>
              ))}
            </div>
          </Link>

          {/* DocForge */}
          <Link
            to="/docforge"
            className="glass group relative flex flex-col overflow-hidden rounded-[28px] p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-iris/30 sm:p-6 lg:col-span-5"
            style={{ ['--accent' as string]: '#a99bff' }}
          >
            <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-iris/[0.13] blur-3xl" />
            <div className="relative flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-[15px] border border-iris/25 bg-iris/[0.11] text-iris">
                  <FileText size={19} />
                </span>
                <div>
                  <p className="text-[11.5px] font-semibold text-iris/90">Editor</p>
                  <h3 className="mt-0.5 text-[24px] text-mist sm:text-[28px]">DocForge</h3>
                </div>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04] text-fog transition-all duration-200 group-hover:border-iris/40 group-hover:bg-iris group-hover:text-[#17112d]">
                <ArrowUpRight size={16} />
              </span>
            </div>
            <p className="relative mt-4 text-[13.5px] leading-relaxed text-fog/85">
              Open a PDF, Word doc, text file, image, or CSV. Move text blocks, restyle fonts, highlight,
              pin notes, draw, and export again.
            </p>
            <DocForgeVisual />
            <div className="relative mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[11.5px] text-fog/75">
              {['Editable layers', 'Page thumbnails', 'Annotations', 'CSV grid'].map((label) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <Check size={12} className="text-iris" />
                  {label}
                </span>
              ))}
            </div>
          </Link>

          {/* PixelLab */}
          <Link
            to="/pixellab"
            className="glass group relative grid overflow-hidden rounded-[28px] p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-butter/30 sm:p-6 lg:col-span-12 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:gap-8"
            style={{ ['--accent' as string]: '#f0ce7a' }}
          >
            <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-butter/[0.09] blur-3xl" />
            <div className="relative">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-[15px] border border-butter/25 bg-butter/[0.11] text-butter">
                    <Braces size={19} />
                  </span>
                  <div>
                    <p className="text-[11.5px] font-semibold text-butter/90">PDF &amp; image studio</p>
                    <h3 className="mt-0.5 text-[24px] text-mist sm:text-[28px]">PixelLab Ultimate</h3>
                  </div>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04] text-fog transition-all duration-200 group-hover:border-butter/40 group-hover:bg-butter group-hover:text-[#2a2008]">
                  <ArrowUpRight size={16} />
                </span>
              </div>
              <p className="mt-4 max-w-[56ch] text-[13.5px] leading-relaxed text-fog/85">
                {TOOL_TOTAL} focused tools for PDFs and images. Merge pages on a visual board, compress with
                a live size estimate, sign with a smooth pad, resize in bulk, watermark, crop, and more.
              </p>
              <div className="mt-5 flex flex-wrap gap-1.5">
                {['Merge PDFs', 'Compress PDF', 'Sign PDF', 'Resize images', 'Watermark', 'Images to PDF', 'Crop', 'Favicon kit', 'Split image'].map(
                  (label) => (
                    <span key={label} className="chip bg-white/[0.045]">
                      {label}
                    </span>
                  ),
                )}
                <span className="chip border-butter/25 bg-butter/[0.08] text-butter">+ {TOOL_TOTAL - 9} more</span>
              </div>
            </div>
            <div className="relative mt-5 h-[220px] lg:mt-0 lg:h-[238px]">
              <PixelLabVisual />
            </div>
          </Link>
        </div>
      </section>

      {/* Trust strip */}
      <section className="glass flex flex-col gap-5 rounded-[26px] p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] border border-aqua/25 bg-aqua/[0.09] text-aqua">
            <ShieldCheck size={20} />
          </span>
          <div>
            <h2 className="text-[20px] text-mist">Built to stay yours.</h2>
            <p className="mt-1 max-w-[68ch] text-[12.5px] leading-relaxed text-fog/80">
              No accounts, no analytics, no hidden upload endpoints. Files live in memory until you close the
              tab, and the app installs as an offline PWA. The app code is MIT. Two media engines, FFmpeg and UnRAR,
              have their own terms listed on the licenses page.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.09] bg-white/[0.035] px-3 py-1.5 text-[11.5px] text-fog">
            <Check size={13} className="text-aqua" /> 0 bytes uploaded
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.09] bg-white/[0.035] px-3 py-1.5 text-[11.5px] text-fog">
            <Check size={13} className="text-aqua" /> MIT app code
          </span>
          <Link to="/privacy" className="btn btn-soft btn-sm min-h-[36px]">
            How privacy works
            <ArrowRight size={13} />
          </Link>
        </div>
      </section>
    </div>
  );
}
