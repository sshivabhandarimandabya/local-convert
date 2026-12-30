import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, LayoutGrid, Search, ShieldCheck, X } from 'lucide-react';
import { TOOL_CATEGORIES, TOOLS, getTool, type ToolCategory } from '../lib/tools';
import { ToolWorkbench } from '../features/pixellab/ToolWorkbench';

const CATEGORY_ACCENT: Record<ToolCategory, string> = {
  Organize: '#6fd6c2',
  Optimize: '#f0ce7a',
  Convert: '#ff8a64',
  Edit: '#a99bff',
};

function Catalog() {
  const [category, setCategory] = useState<'All' | ToolCategory>('All');
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    const map: Record<string, number> = { All: TOOLS.length };
    for (const cat of TOOL_CATEGORIES) {
      if (cat !== 'All') map[cat] = TOOLS.filter((tool) => tool.category === cat).length;
    }
    return map;
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return TOOLS.filter((tool) => {
      if (category !== 'All' && tool.category !== category) return false;
      if (!query) return true;
      return `${tool.name} ${tool.blurb} ${tool.category} ${tool.id}`.toLowerCase().includes(query);
    });
  }, [category, search]);

  const pdfCount = TOOLS.filter((tool) => tool.accepts.includes('pdf')).length;
  const imageCount = TOOLS.filter((tool) => tool.accepts.includes('image')).length;

  return (
    <div className="animate-page-in space-y-6">
      {/* Studio header */}
      <section
        className="glass accent-surface overflow-hidden rounded-[30px] p-5 sm:p-7 lg:p-8"
        style={{ ['--accent' as string]: '#f0ce7a' }}
      >
        <div className="relative grid gap-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10">
          <div className="min-w-0">
            <p className="eyebrow">
              <span className="h-1.5 w-1.5 rounded-full bg-butter" />
              PDF &amp; image studio
            </p>
            <h1 className="mt-2 font-display text-[36px] text-mist sm:text-[46px] lg:text-[50px]">PixelLab Ultimate</h1>
            <p className="mt-3 max-w-[66ch] text-[13.5px] leading-relaxed text-fog/85 sm:text-[14.5px]">
              {TOOLS.length} focused tools for PDFs and images. Arrange pages on a visual board, compress with a
              live size estimate, sign on a smooth pad, resize in bulk, watermark, crop, and export — all inside
              this browser tab.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="chip border-butter/25 text-butter">
                <LayoutGrid size={12} /> {TOOLS.length} tools, one catalog
              </span>
              <span className="chip">Batch queue</span>
              <span className="chip">Real-time previews</span>
              <span className="chip">
                <ShieldCheck size={12} className="text-aqua" /> On-device only
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:w-[320px]">
            {[
              { value: String(TOOLS.length), label: 'focused tools' },
              { value: String(pdfCount), label: 'PDF tools' },
              { value: String(imageCount), label: 'image tools' },
              { value: '0', label: 'bytes uploaded' },
            ].map((stat) => (
              <div key={stat.label} className="glass-soft rounded-[18px] px-4 py-3.5">
                <p className="font-display text-[28px] font-medium leading-none tracking-[-0.04em] text-mist">{stat.value}</p>
                <p className="mt-1.5 text-[11px] font-medium text-fog/70">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="scroll-slim -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Tool categories">
          {TOOL_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-[12px] font-semibold transition-all ${
                  active
                    ? 'border-butter/55 bg-butter text-[#2a2008]'
                    : 'border-white/[0.09] bg-white/[0.03] text-fog hover:border-white/[0.2] hover:text-mist'
                }`}
              >
                {cat}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active ? 'bg-black/15 text-[#2a2008]' : 'bg-white/[0.07] text-fog/75'
                  }`}
                >
                  {counts[cat] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
        <div className="relative w-full lg:w-[260px]">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-fog/55" />
          <input
            type="search"
            className="field !min-h-[40px] !rounded-full !bg-[#061210]/60 pl-9 pr-9"
            placeholder="Find a tool…"
            aria-label="Search tools"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="icon-btn absolute right-1.5 top-1/2 h-7 w-7 -translate-y-1/2 rounded-full"
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Tool grid */}
      {filtered.length === 0 ? (
        <div className="glass flex flex-col items-center justify-center rounded-[26px] px-6 py-14 text-center">
          <span className="flex h-13 w-13 items-center justify-center rounded-[18px] border border-dashed border-white/[0.15] bg-white/[0.03] text-fog/70">
            <Search size={21} />
          </span>
          <h2 className="mt-4 text-[22px] text-mist">No tool matches that search</h2>
          <p className="mt-1.5 max-w-[40ch] text-[12.5px] leading-relaxed text-fog/75">
            Try a shorter word, or clear the filters to see all {TOOLS.length} PDF and image tools.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategory('All');
            }}
            className="btn btn-soft btn-sm mt-4"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((tool) => {
            const accent = CATEGORY_ACCENT[tool.category];
            const Icon = tool.icon;
            return (
              <Link
                key={tool.id}
                to={`/pixellab/${tool.id}`}
                className="glass group relative flex min-h-[198px] flex-col overflow-hidden rounded-[24px] p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/[0.2] sm:p-5"
                style={{ ['--tool-accent' as string]: accent }}
              >
                <div
                  className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-40"
                  style={{ background: accent }}
                />
                <div className="relative flex items-start justify-between gap-2">
                  <span
                    className="flex h-11 w-11 items-center justify-center rounded-[14px] border"
                    style={{ color: accent, backgroundColor: `${accent}14`, borderColor: `${accent}2e` }}
                  >
                    <Icon size={19} strokeWidth={1.8} />
                  </span>
                  <div className="flex items-center gap-1.5">
                    {tool.id === 'merge-pdf' || tool.id === 'images-to-pdf' ? (
                      <span className="chip !px-2 !py-1 !text-[10px]">Visual board</span>
                    ) : tool.multi && tool.batchMode === 'perFile' ? (
                      <span className="chip !px-2 !py-1 !text-[10px]">Batch</span>
                    ) : null}
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.035] text-fog/70 transition-all duration-200 group-hover:border-butter/40 group-hover:bg-butter group-hover:text-[#2a2008]">
                      <ArrowUpRight size={15} />
                    </span>
                  </div>
                </div>

                <h2 className="relative mt-4 font-display text-[20px] font-medium tracking-[-0.025em] text-mist">{tool.name}</h2>
                <p className="relative mt-1.5 flex-1 text-[12.5px] leading-relaxed text-fog/78">{tool.blurb}</p>

                <div className="relative mt-4 flex items-center justify-between gap-2 border-t border-white/[0.065] pt-3 text-[11px] text-fog/65">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
                    {tool.category}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    {tool.accepts.includes('pdf') ? <span className="rounded-md border border-white/[0.08] bg-white/[0.035] px-1.5 py-0.5 text-[10px] font-semibold">PDF</span> : null}
                    {tool.accepts.includes('image') ? <span className="rounded-md border border-white/[0.08] bg-white/[0.035] px-1.5 py-0.5 text-[10px] font-semibold">Image</span> : null}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <div className="glass-soft flex flex-col items-start justify-between gap-3 rounded-[22px] px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <p className="text-[12.5px] leading-relaxed text-fog/80">
          Not sure which tool fits? Drop files on Overview and let the smart bench suggest one.
        </p>
        <Link to="/" className="btn btn-soft btn-sm min-h-[36px] shrink-0">
          Open Overview
          <ArrowRight size={13} />
        </Link>
      </div>
    </div>
  );
}

export function PixelLabPage() {
  const { toolId } = useParams<{ toolId?: string }>();
  const navigate = useNavigate();

  if (!toolId) return <Catalog />;
  const tool = getTool(toolId);

  if (!tool) {
    return (
      <div className="glass animate-page-in mx-auto mt-6 flex max-w-[620px] flex-col items-center rounded-[28px] px-6 py-14 text-center">
        <h1 className="text-[28px] text-mist">That tool does not exist</h1>
        <p className="mt-2 max-w-[44ch] text-[13px] leading-relaxed text-fog/80">
          The link may be old. The catalog has every current PDF and image tool.
        </p>
        <button type="button" onClick={() => navigate('/pixellab')} className="btn btn-accent mt-5">
          Back to PixelLab
        </button>
      </div>
    );
  }

  return <ToolWorkbench key={tool.id} tool={tool} onBack={() => navigate('/pixellab')} />;
}
