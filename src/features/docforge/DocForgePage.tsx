import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Highlighter,
  Info,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Table2,
  Type,
  X,
} from 'lucide-react';
import { FileDrop } from '../../components/FileDrop';
import { extOf, friendlyToolError } from '../../lib/files';
import { useToastStore } from '../../store/useToastStore';
import type { HandoffState } from '../../types';
import { DocEditor } from './DocEditor';
import { loadDocForgeFile, loadSampleDocument } from './docLoad';
import { SpreadsheetEditor } from './SpreadsheetEditor';
import type { DocModel } from './docTypes';

const DOCFORGE_EXTS = ['pdf', 'docx', 'csv', 'tsv', 'xlsx', 'md', 'markdown', 'html', 'htm', 'txt', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];
const DOCFORGE_ACCEPT =
  '.pdf,.docx,.csv,.tsv,.xlsx,.md,.markdown,.html,.htm,.txt,image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif';

const FORMAT_CHIPS = [
  'PDF',
  'Word .docx',
  'CSV / TSV',
  'Excel .xlsx',
  'Markdown',
  'HTML',
  'Plain text',
  'PNG · JPG · WebP · GIF · BMP · AVIF',
];

const FEATURES = [
  {
    Icon: Type,
    title: 'Edit pages, not fields',
    body: 'Text becomes editable blocks placed on the page. Click to type, restyle in the inspector, drag the grip to move a block, add images, and grow a document with extra pages.',
  },
  {
    Icon: Highlighter,
    title: 'Mark up PDFs either way',
    body: 'Rebuild text into editable blocks, or keep the original PDF pages and draw on top. Highlights, sticky notes, and freehand ink are written into the exported PDF.',
  },
  {
    Icon: Table2,
    title: 'Sheets and self-contained exports',
    body: 'CSV, TSV, and XLSX files open in a spreadsheet grid with add-row and add-column controls, then export to Excel, CSV, or JSON. Documents leave as PDF or HTML.',
  },
];

function StackIllustration() {
  return (
    <div className="relative mx-auto hidden h-[260px] w-full max-w-[360px] sm:block" aria-hidden="true">
      <div className="absolute left-1/2 top-1/2 h-[208px] w-[162px] -translate-x-[66%] -translate-y-1/2 -rotate-[8deg] rounded-[11px] bg-[#e5ddcd] opacity-60 shadow-[0_22px_44px_-18px_rgba(0,0,0,0.75)]" />
      <div className="absolute left-1/2 top-1/2 h-[216px] w-[168px] -translate-x-[30%] -translate-y-[46%] rotate-[6deg] rounded-[11px] bg-[#b7a9ff]/75 shadow-[0_22px_44px_-18px_rgba(0,0,0,0.75)]" />
      <div className="absolute left-1/2 top-1/2 h-[228px] w-[178px] -translate-x-1/2 -translate-y-1/2 -rotate-[1.5deg] overflow-hidden rounded-[12px] bg-[#fffdf8] p-4 shadow-[0_28px_54px_-16px_rgba(0,0,0,0.88)]">
        <div className="h-1.5 w-9 rounded-full bg-[#a99bff]" />
        <div className="mt-3 h-3 w-3/4 rounded bg-[#24302c]" />
        <div className="mt-2 h-1.5 w-2/5 rounded bg-[#c2bcae]" />
        <div className="mt-4 space-y-1.5">
          <div className="h-1.5 w-full rounded bg-[#dbd5c8]" />
          <div className="h-1.5 w-[92%] rounded bg-[#dbd5c8]" />
          <div className="h-1.5 w-[70%] rounded bg-[#dbd5c8]" />
        </div>
        <div className="mt-3.5 h-16 rounded-[6px] border border-[#e4ded1] bg-[#f7f3ea] p-2">
          <div className="h-1.5 w-1/2 rounded bg-[#cfc8b9]" />
          <div className="mt-2 grid grid-cols-3 gap-1">
            {Array.from({ length: 9 }, (_, index) => (
              <div key={index} className="h-1.5 rounded bg-[#e2dccf]" />
            ))}
          </div>
        </div>
        <div className="absolute left-3.5 top-[102px] h-4 w-24 -rotate-2 rounded-[3px] bg-[#ffe066]/85" />
        <div className="absolute bottom-7 left-4 h-8 w-20">
          <svg className="h-full w-full" viewBox="0 0 80 32">
            <path d="M3 24 C 14 3, 24 30, 34 14 S 54 2, 62 20 S 72 22, 77 9" fill="none" stroke="#d34f3f" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </div>
        <div className="absolute bottom-4 right-3 h-[68px] w-[82px] rotate-[4deg] rounded-[4px] bg-[#f6dc84] p-2 shadow-[0_7px_16px_rgba(40,30,10,0.28)]">
          <div className="h-1 w-full rounded bg-[#8a7633]/50" />
          <div className="mt-1.5 h-1 w-[85%] rounded bg-[#8a7633]/40" />
          <div className="mt-1.5 h-1 w-[60%] rounded bg-[#8a7633]/35" />
        </div>
      </div>
      <span className="absolute right-0 top-2 rounded-full border border-white/[0.1] bg-[#0c1b17]/95 px-3 py-1.5 text-[10.5px] font-bold text-[#d7ceff] shadow-[0_10px_24px_-10px_rgba(0,0,0,0.8)] lg:right-2">
        PDF + HTML export
      </span>
      <span className="absolute bottom-1 left-0 rounded-full border border-white/[0.1] bg-[#0c1b17]/95 px-3 py-1.5 text-[10.5px] font-bold text-[#f0d9a0] shadow-[0_10px_24px_-10px_rgba(0,0,0,0.8)] lg:left-2">
        Highlight · Note · Ink
      </span>
    </div>
  );
}

export function DocForgePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const pushToast = useToastStore((state) => state.push);
  const handledNonce = useRef<number | null>(null);
  const loadIdRef = useRef(0);

  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [progress, setProgress] = useState(0);
  const [loadingName, setLoadingName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState<DocModel | null>(null);
  const [modelKey, setModelKey] = useState(0);

  const reset = useCallback(() => {
    loadIdRef.current += 1;
    setPhase('idle');
    setModel(null);
    setError(null);
    setProgress(0);
  }, []);

  const startLoad = useCallback(async (file: File) => {
    const loadId = loadIdRef.current + 1;
    loadIdRef.current = loadId;
    setPhase('loading');
    setProgress(4);
    setLoadingName(file.name);
    setError(null);
    setModel(null);
    try {
      const loaded = await loadDocForgeFile(file, (pct) => {
        if (loadIdRef.current === loadId) setProgress(pct);
      });
      if (loadIdRef.current !== loadId) return;
      setProgress(100);
      setModel(loaded);
      setModelKey((key) => key + 1);
      setPhase('ready');
    } catch (err) {
      if (loadIdRef.current !== loadId) return;
      setError(friendlyToolError(err, 'This document could not be opened. It may be damaged or password protected.'));
      setPhase('idle');
    }
  }, []);

  const handleFiles = useCallback(
    (files: File[]) => {
      const supported = files.filter((file) => DOCFORGE_EXTS.includes(extOf(file.name)));
      if (supported.length === 0) {
        pushToast('DocForge opens PDF, DOCX, CSV, TSV, XLSX, Markdown, HTML, TXT, and images.', 'info');
        return;
      }
      if (supported.length > 1) {
        pushToast('DocForge opens one document at a time — starting with the first compatible file.', 'info');
      }
      void startLoad(supported[0]);
    },
    [pushToast, startLoad],
  );

  const runSample = useCallback(async () => {
    const loadId = loadIdRef.current + 1;
    loadIdRef.current = loadId;
    setPhase('loading');
    setProgress(8);
    setLoadingName('DocForge sample');
    setError(null);
    setModel(null);
    try {
      const loaded = await loadSampleDocument();
      if (loadIdRef.current !== loadId) return;
      setProgress(100);
      setModel(loaded);
      setModelKey((key) => key + 1);
      setPhase('ready');
    } catch (err) {
      if (loadIdRef.current !== loadId) return;
      setError(friendlyToolError(err, 'The sample document could not be built.'));
      setPhase('idle');
    }
  }, []);

  useEffect(() => {
    const state = location.state as HandoffState | null;
    if (state?.files?.length && state.nonce !== handledNonce.current) {
      handledNonce.current = state.nonce;
      navigate(location.pathname, { replace: true, state: null });
      handleFiles(state.files);
    }
  }, [handleFiles, location.pathname, location.state, navigate]);

  if (phase === 'ready' && model) {
    if (model.sourceKind === 'spreadsheet' && model.spreadsheet) {
      return <SpreadsheetEditor key={modelKey} model={model} onClose={reset} />;
    }
    return <DocEditor key={modelKey} model={model} onClose={reset} />;
  }

  if (phase === 'loading') {
    return (
      <div className="animate-page-in mx-auto mt-4 max-w-[620px]" style={{ ['--accent' as string]: '#a99bff' }}>
        <div className="glass accent-surface flex flex-col items-center rounded-[30px] px-6 py-12 text-center sm:px-10">
          <span className="relative flex h-16 w-16 items-center justify-center rounded-[20px] border border-[#a99bff]/30 bg-[#a99bff]/10 text-[#cfc6ff]">
            <LoaderCircle size={26} className="animate-spin" />
          </span>
          <p className="eyebrow mt-5">
            <span className="h-1.5 w-1.5 rounded-full bg-[#a99bff]" />
            Opening document
          </p>
          <h1 className="mt-2 max-w-full truncate font-display text-[26px] font-medium tracking-[-0.03em] text-mist sm:text-[30px]">
            {loadingName}
          </h1>
          <p className="mt-2 max-w-[42ch] text-[12.5px] leading-relaxed text-fog/72">
            Reading pages, text, and layout inside this tab. PDFs also render page previews for annotation mode.
          </p>
          <div className="mt-6 h-1.5 w-full max-w-[380px] overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full rounded-full bg-[#a99bff] transition-[width] duration-300"
              style={{ width: `${Math.max(6, Math.min(100, progress))}%` }}
            />
          </div>
          <p className="mt-2 font-mono text-[11px] text-fog/50">{Math.round(progress)}%</p>
          <button type="button" className="btn btn-soft btn-sm mt-5" onClick={reset}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-page-in space-y-5" style={{ ['--accent' as string]: '#a99bff' }}>
      {/* Hero */}
      <section className="glass accent-surface overflow-hidden rounded-[30px] p-5 sm:p-7 lg:p-9" style={{ ['--accent' as string]: '#a99bff' }}>
        <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.06fr)_minmax(0,0.94fr)] lg:items-center">
          <div className="min-w-0">
            <p className="eyebrow">
              <span className="h-1.5 w-1.5 rounded-full bg-[#a99bff]" />
              Document editor
            </p>
            <h1 className="mt-2 font-display text-[38px] font-medium leading-[0.98] tracking-[-0.045em] text-mist sm:text-[48px] lg:text-[56px]">
              DocForge <span style={{ color: '#b9adff' }}>Editor</span>
            </h1>
            <p className="mt-3.5 max-w-[64ch] text-[13.5px] leading-relaxed text-fog/85 sm:text-[14.5px]">
              Drop in a PDF, Word doc, spreadsheet, or image. Edit text directly on the page, move blocks and
              images, mark pages with highlights, notes, and ink, then export a clean PDF or HTML. Nothing leaves
              this tab.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="chip border-[#a99bff]/30 text-[#d3c9ff]">WYSIWYG blocks</span>
              <span className="chip">PDF annotations</span>
              <span className="chip">CSV grid editor</span>
              <span className="chip">
                <ShieldCheck size={12} className="text-aqua" /> Local only
              </span>
            </div>
          </div>
          <StackIllustration />
        </div>
      </section>

      {/* Drop zone */}
      <section className="glass rounded-[28px] p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[24px] font-medium tracking-[-0.03em] text-mist sm:text-[27px]">Drop a document to start</h2>
            <p className="mt-1 max-w-[62ch] text-[12.5px] leading-relaxed text-fog/70">
              One file at a time. PDFs and Word docs become editable pages, images become a page you can mark up,
              and spreadsheets open in the grid editor.
            </p>
          </div>
          <button type="button" className="btn btn-soft btn-sm min-h-[36px]" onClick={() => void runSample()}>
            <Sparkles size={13} /> Try a sample
          </button>
        </div>

        <FileDrop
          onFiles={handleFiles}
          accept={DOCFORGE_ACCEPT}
          multiple={false}
          title="Drop a PDF, Word doc, sheet, Markdown, or image"
          hint="or click to browse — DocForge opens it right here"
          className="mt-4"
        />

        {error ? (
          <div className="mt-3 flex items-start gap-2.5 rounded-[16px] border border-[#ff9b8c]/25 bg-[#ff9b8c]/[0.07] px-3.5 py-3 text-[12.5px] leading-relaxed text-[#ffc6bb]">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span className="min-w-0 flex-1">{error}</span>
            <button type="button" onClick={() => setError(null)} className="icon-btn h-6 w-6 shrink-0 rounded-md" aria-label="Dismiss error">
              <X size={12} />
            </button>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-fog/45">Opens</span>
          {FORMAT_CHIPS.map((format) => (
            <span key={format} className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[10.5px] font-semibold text-fog/70">
              {format}
            </span>
          ))}
        </div>
      </section>

      {/* Feature trio */}
      <div className="grid gap-3.5 md:grid-cols-3">
        {FEATURES.map((feature) => (
          <article key={feature.title} className="glass rounded-[22px] p-4 sm:p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-[13px] border border-[#a99bff]/25 bg-[#a99bff]/10 text-[#c9bfff]">
              <feature.Icon size={17} strokeWidth={1.8} />
            </span>
            <h3 className="mt-3.5 font-display text-[19px] font-medium tracking-[-0.025em] text-mist">{feature.title}</h3>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-fog/75">{feature.body}</p>
          </article>
        ))}
      </div>

      <div className="glass-soft flex items-start gap-2.5 rounded-[18px] px-4 py-3.5 text-[12px] leading-relaxed text-fog/70">
        <Info size={15} className="mt-0.5 shrink-0 text-[#c9bfff]" />
        <p>
          Text editing rebuilds content from a PDF&apos;s text layer, so complex layouts may reflow slightly.
          Scans and image-only PDFs have no text layer — DocForge opens those in <strong className="font-semibold text-fog/90">Annotate original</strong> mode so the page
          looks exactly as it did. Exports use standard PDF fonts; unusual characters are replaced to keep files valid.
        </p>
      </div>
    </div>
  );
}
