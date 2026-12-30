import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Cpu,
  HardDrive,
  ShieldCheck,
  Trash2,
  WifiOff,
} from 'lucide-react';

const PRINCIPLES = [
  {
    Icon: Cpu,
    title: 'Files stay in memory',
    body: 'Every conversion, edit, render, and export runs inside this browser tab. File bytes are read with local browser APIs, processed on the main thread or in local Web Workers, and never sent through the network.',
  },
  {
    Icon: WifiOff,
    title: 'Built to work offline',
    body: 'After the first visit, the app shell, fonts, icons, PDF engine, image worker, FFmpeg engine, and RAR extractor are cached on your device from this same origin. Open the installed app with no connection and keep working.',
  },
  {
    Icon: Trash2,
    title: 'Nothing outlives the tab',
    body: 'Results exist as in-memory Blob URLs. They disappear when you remove them from the queue or reload the page. Files are only written to disk when you choose Save or Download.',
  },
];

const STORAGE_FACTS = [
  {
    label: 'Document contents',
    value: 'In-memory only. No localStorage, IndexedDB, or cookie copy of your files is kept.',
  },
  {
    label: 'Processing queue',
    value: 'Held in Zustand state for the current tab. Reloading clears the queue and recent exports.',
  },
  {
    label: 'Saved files',
    value: 'Only where you put them. Exports are offered through your browser’s normal download flow.',
  },
  {
    label: 'Offline cache',
    value: 'The service worker Cache Storage keeps the app shell and local engines so the app can start without a network. Clear site data in your browser to remove it.',
  },
  {
    label: 'Accounts & tracking',
    value: 'None. There is no sign-in, no analytics, no advertising identifier, and no third-party request.',
  },
];

const DEPENDENCIES: { name: string; license: string; use: string }[] = [
  { name: 'React, React DOM, React Router', license: 'MIT', use: 'Interface and routing' },
  { name: 'Zustand', license: 'MIT', use: 'In-memory queue and tool state' },
  { name: 'Tailwind CSS, Vite, vite-plugin-pwa', license: 'MIT', use: 'Styling, build, offline app shell' },
  { name: 'pdf-lib', license: 'MIT', use: 'PDF building, merging, splitting, compression, signing' },
  { name: 'pdf.js (pdfjs-dist)', license: 'Apache-2.0', use: 'PDF rendering and text extraction' },
  { name: 'ffmpeg.wasm (@ffmpeg/ffmpeg, @ffmpeg/core)', license: 'MIT wrapper · GPL-2.0-or-later core', use: 'Audio conversion, leveling, and video frame extraction' },
  { name: 'JSZip', license: 'MIT', use: 'XLSX packaging' },
  { name: '@zip.js/zip.js', license: 'BSD-3-Clause', use: 'ZIP creation and extraction with AES support' },
  { name: 'node-unrar-js', license: 'MIT wrapper · UnRAR freeware terms (extract only)', use: 'RAR extraction through local WebAssembly' },
  { name: 'mammoth', license: 'BSD-2-Clause', use: 'DOCX to HTML conversion' },
  { name: 'marked, Turndown, DOMPurify', license: 'MIT · MIT · Apache-2.0 / MPL-2.0', use: 'Markdown and HTML conversion, HTML sanitising' },
  { name: 'Prettier, highlight.js', license: 'MIT · BSD-3-Clause', use: 'Code formatting and syntax highlighting' },
  { name: 'lucide-react', license: 'ISC', use: 'Interface icons' },
  { name: 'Bricolage Grotesque, Manrope, JetBrains Mono, Caveat', license: 'SIL OFL 1.1', use: 'Local bundled fonts' },
];

export function PrivacyPage() {
  return (
    <div className="animate-page-in space-y-5" style={{ ['--accent' as string]: '#6fd6c2' }}>
      <section className="glass accent-surface overflow-hidden rounded-[30px] p-5 sm:p-7 lg:p-9" style={{ ['--accent' as string]: '#6fd6c2' }}>
        <div className="relative max-w-[74ch]">
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-aqua" />
            Trust &amp; transparency
          </p>
          <h1 className="mt-2 font-display text-[34px] font-medium leading-[1.02] tracking-[-0.04em] text-mist sm:text-[44px]">
            Your files never leave this tab.
          </h1>
          <p className="mt-3.5 text-[13.5px] leading-relaxed text-fog/85 sm:text-[14.5px]">
            LocalConvert Studio is a local-first workshop. There is no server component, no account system, and no
            telemetry. The browser is the whole backend.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {['No uploads', 'No accounts', 'No tracking', 'Installable offline'].map((tag) => (
              <span key={tag} className="chip">
                <ShieldCheck size={12} className="text-aqua" /> {tag}
              </span>
            ))}
          </div>
        </div>
      </section>

      <div className="grid gap-3.5 md:grid-cols-3">
        {PRINCIPLES.map((principle) => (
          <article key={principle.title} className="glass rounded-[22px] p-4 sm:p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-[13px] border border-aqua/25 bg-aqua/10 text-aqua">
              <principle.Icon size={17} strokeWidth={1.8} />
            </span>
            <h2 className="mt-3.5 font-display text-[19px] font-medium tracking-[-0.025em] text-mist">{principle.title}</h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-fog/75">{principle.body}</p>
          </article>
        ))}
      </div>

      <section className="glass rounded-[26px] p-4 sm:p-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-aqua/20 bg-aqua/10 text-aqua">
            <HardDrive size={16} />
          </span>
          <div>
            <h2 className="font-display text-[22px] font-medium tracking-[-0.03em] text-mist">What is stored, and where</h2>
            <p className="text-[12px] text-fog/60">A plain-language map of every place data can live.</p>
          </div>
        </div>
        <dl className="mt-4 divide-y divide-white/[0.065]">
          {STORAGE_FACTS.map((fact) => (
            <div key={fact.label} className="grid gap-1 py-3.5 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-5">
              <dt className="text-[12.5px] font-bold text-mist/90">{fact.label}</dt>
              <dd className="text-[12.5px] leading-relaxed text-fog/78">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="glass rounded-[26px] p-4 sm:p-6">
        <h2 className="font-display text-[22px] font-medium tracking-[-0.03em] text-mist">How the local engines behave</h2>
        <div className="mt-3.5 grid gap-3 md:grid-cols-2">
          <div className="glass-soft rounded-[16px] p-3.5">
            <p className="text-[12.5px] font-bold text-mist/90">Universal Morph</p>
            <p className="mt-1 text-[12px] leading-relaxed text-fog/75">
              Images, documents, sheets, code, and archives are processed with bundled JavaScript and WebAssembly. Audio and
              video use the FFmpeg WebAssembly engine, served from this app&apos;s own origin on first use. You can choose
              whether to run audio leveling in the options; nothing is sent out either way.
            </p>
          </div>
          <div className="glass-soft rounded-[16px] p-3.5">
            <p className="text-[12.5px] font-bold text-mist/90">DocForge</p>
            <p className="mt-1 text-[12px] leading-relaxed text-fog/75">
              PDFs are rendered locally with pdf.js and rebuilt with pdf-lib. DOCX files are parsed with mammoth, and
              pasted or imported HTML is sanitised before it enters an editable block. Remote images inside imported
              HTML or Markdown are skipped rather than fetched. Exported files stay in memory until you save them.
            </p>
          </div>
          <div className="glass-soft rounded-[16px] p-3.5">
            <p className="text-[12.5px] font-bold text-mist/90">PixelLab Ultimate</p>
            <p className="mt-1 text-[12px] leading-relaxed text-fog/75">
              PDF page operations, watermarks, page numbers, and signatures are assembled with pdf-lib. Image tools use
              the browser&apos;s Canvas API inside a Web Worker, so previews and exports never touch a server. Signatures
              drawn, typed, or uploaded are converted to transparent PNGs in the tab.
            </p>
          </div>
          <div className="glass-soft rounded-[16px] p-3.5">
            <p className="text-[12.5px] font-bold text-mist/90">Offline &amp; updates</p>
            <p className="mt-1 text-[12px] leading-relaxed text-fog/75">
              The service worker caches only static app files from this origin. When you revisit online, the app checks
              this same origin for a new build. A new version waits until you choose Reload in the update notice, so open
              edits and running jobs are not interrupted. Reloading starts a fresh session and clears files kept only in
              the tab, so save finished files first. Installing the PWA adds an app icon and a standalone window;
              uninstalling it or clearing site data removes the cache.
            </p>
          </div>
        </div>
      </section>

      <section className="glass rounded-[26px] p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-[22px] font-medium tracking-[-0.03em] text-mist">Open-source building blocks</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-fog/65">
              LocalConvert Studio is released under the MIT License. It relies on these libraries; review each license
              before redistribution.
            </p>
          </div>
          <span className="chip">MIT · app license</span>
        </div>
        <div className="scroll-slim mt-4 overflow-x-auto rounded-[16px] border border-white/[0.07]">
          <table className="w-full min-w-[620px] border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.03] text-[10.5px] uppercase tracking-[0.12em] text-fog/55">
                <th className="px-3.5 py-2.5 font-bold">Library</th>
                <th className="px-3.5 py-2.5 font-bold">License</th>
                <th className="px-3.5 py-2.5 font-bold">Used for</th>
              </tr>
            </thead>
            <tbody>
              {DEPENDENCIES.map((dependency) => (
                <tr key={dependency.name} className="border-b border-white/[0.055] last:border-b-0">
                  <td className="px-3.5 py-2.5 font-semibold text-mist/88">{dependency.name}</td>
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-fog/70">{dependency.license}</td>
                  <td className="px-3.5 py-2.5 leading-relaxed text-fog/70">{dependency.use}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-fog/75">
          Most libraries are permissive. Two bundled components are not: <strong className="font-semibold text-mist/90">@ffmpeg/core</strong>{' '}
          is <strong className="font-semibold text-mist/90">GPL-2.0-or-later</strong> and powers audio and video jobs, and the{' '}
          <strong className="font-semibold text-mist/90">UnRAR</strong> extraction code follows the UnRAR freeware terms and only
          extracts RAR files. If you redistribute a built copy, follow those terms for those two components.
        </p>
        <p className="mt-2 text-[11px] leading-relaxed text-fog/50">
          License names are provided for orientation. The exact terms for each package are in its own LICENSE file
          inside node_modules and in the built dependency tree.
        </p>
      </section>

      <div className="glass-soft flex flex-col items-start justify-between gap-3 rounded-[22px] px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <p className="text-[12.5px] leading-relaxed text-fog/80">
          Questions about how a tool handles your data? The three studios all work the same way: open, process, export,
          close.
        </p>
        <Link to="/" className="btn btn-soft btn-sm min-h-[36px] shrink-0">
          <ArrowLeft size={13} /> Back to Overview
        </Link>
      </div>
    </div>
  );
}
