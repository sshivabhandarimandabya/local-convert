import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Aperture,
  ArrowLeftRight,
  ChevronRight,
  Download,
  FileText,
  History,
  LayoutDashboard,
  LoaderCircle,
  ShieldCheck,
} from 'lucide-react';
import { Brand } from './Brand';
import { QueueDrawer } from './QueueDrawer';
import { ServiceWorkerStatus } from './ServiceWorkerStatus';
import { Toasts } from './Toasts';
import { aggregateJobs, useJobStore } from '../store/useJobStore';
import { usePwaInstall } from '../hooks/usePwaInstall';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', sub: 'Your workspace', icon: LayoutDashboard, accent: '#eef5ef' },
  { to: '/morph', label: 'Universal Morph', sub: 'Convert anything', icon: ArrowLeftRight, accent: '#ff8a64' },
  { to: '/docforge', label: 'DocForge', sub: 'Edit documents', icon: FileText, accent: '#a99bff' },
  { to: '/pixellab', label: 'PixelLab', sub: 'Polish PDFs & images', icon: Aperture, accent: '#f0ce7a' },
];

const ROUTE_LABELS: Record<string, { group: string; label: string; accent: string }> = {
  '/': { group: 'Workspace', label: 'Overview', accent: '#eef5ef' },
  '/morph': { group: 'Studios', label: 'Universal Morph', accent: '#ff8a64' },
  '/docforge': { group: 'Studios', label: 'DocForge', accent: '#a99bff' },
  '/pixellab': { group: 'Studios', label: 'PixelLab', accent: '#f0ce7a' },
  '/privacy': { group: 'Trust', label: 'Privacy & offline', accent: '#6fd6c2' },
};

function routeInfo(pathname: string) {
  if (pathname.startsWith('/morph')) return ROUTE_LABELS['/morph'];
  if (pathname.startsWith('/docforge')) return ROUTE_LABELS['/docforge'];
  if (pathname.startsWith('/pixellab')) return ROUTE_LABELS['/pixellab'];
  if (pathname.startsWith('/privacy')) return ROUTE_LABELS['/privacy'];
  return ROUTE_LABELS['/'];
}

function Sidebar() {
  const { canInstall, install } = usePwaInstall();
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-white/[0.075] bg-[#05100e]/72 px-5 pb-5 pt-6 backdrop-blur-2xl lg:flex">
      <div className="px-1.5">
        <Brand />
      </div>

      <div className="mt-8 px-1.5 text-[11.5px] font-semibold text-fog/65">Workspace</div>
      <nav className="mt-2.5 flex flex-col gap-1" aria-label="Main">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-[14px] border px-3 py-2.5 transition-all duration-160 ${
                  isActive
                    ? 'border-white/[0.11] bg-white/[0.075] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'border-transparent text-fog hover:bg-white/[0.045] hover:text-mist'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border transition-colors"
                    style={{
                      color: isActive ? item.accent : '#93a8a2',
                      backgroundColor: isActive ? `${item.accent}1c` : 'rgba(255,255,255,0.035)',
                      borderColor: isActive ? `${item.accent}36` : 'rgba(255,255,255,0.06)',
                    }}
                  >
                    <Icon size={16} strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[13.5px] font-semibold leading-tight ${isActive ? 'text-mist' : ''}`}>
                      {item.label}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] leading-tight text-fog/65">{item.sub}</span>
                  </span>
                  {isActive ? (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: item.accent }} />
                  ) : null}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="mt-auto space-y-3">
        <div className="glass-soft relative overflow-hidden rounded-[20px] p-4">
          <div
            className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-40 blur-2xl"
            style={{ background: 'radial-gradient(circle, rgba(111,214,194,0.55), transparent 70%)' }}
          />
          <div className="relative flex items-center gap-2 text-[12px] font-semibold text-mist">
            <ShieldCheck size={15} className="text-aqua" />
            Private by default
          </div>
          <p className="relative mt-2 text-[11.5px] leading-relaxed text-fog/80">
            Files stay in this browser. No uploads, no accounts, no tracking.
          </p>
          <div className="relative mt-3 flex items-center gap-2 border-t border-white/[0.07] pt-3 text-[11px] text-fog/75">
            <span className="live-dot" />
            Engines run on this device
          </div>
        </div>

        {canInstall ? (
          <button type="button" onClick={install} className="btn btn-soft w-full text-[12.5px]">
            <Download size={14} />
            Install app for offline use
          </button>
        ) : null}

        <div className="flex items-center justify-between px-1.5 text-[11px] text-fog/60">
          <NavLink to="/privacy" className="transition-colors hover:text-mist">
            Privacy &amp; licenses
          </NavLink>
          <span className="font-mono text-[10.5px]">v1.0 · MIT</span>
        </div>
      </div>
    </aside>
  );
}

function QueueButton({ onClick, compact = false }: { onClick: () => void; compact?: boolean }) {
  const jobs = useJobStore((s) => s.jobs);
  const agg = aggregateJobs(jobs);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`btn btn-soft relative overflow-hidden ${compact ? 'h-10 min-h-0 w-10 px-0' : 'min-h-[40px] pr-2.5'}`}
      aria-label={`Open processing queue${jobs.length ? `, ${jobs.length} items` : ''}`}
    >
      {agg.active > 0 ? <LoaderCircle size={16} className="animate-spin text-coral" /> : <History size={16} />}
      {!compact ? (
        <>
          <span className="text-[12.5px]">Queue</span>
          <span
            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10.5px] font-bold tabular-nums ${
              jobs.length ? 'bg-coral text-[#20100a]' : 'bg-white/[0.08] text-fog'
            }`}
          >
            {jobs.length}
          </span>
        </>
      ) : null}
      {compact && jobs.length > 0 ? (
        <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[9px] font-bold text-[#20100a]">
          {jobs.length}
        </span>
      ) : null}
      {agg.active > 0 ? (
        <span
          className="absolute inset-x-0 bottom-0 h-[2px] bg-coral transition-[width] duration-300"
          style={{ width: `${agg.progress}%` }}
        />
      ) : null}
    </button>
  );
}

function TopBar({ onOpenQueue }: { onOpenQueue: () => void }) {
  const location = useLocation();
  const info = routeInfo(location.pathname);
  return (
    <header className="sticky top-0 z-30 hidden h-[64px] items-center justify-between gap-4 border-b border-white/[0.065] bg-[#06110f]/68 px-8 backdrop-blur-xl lg:flex">
      <div className="flex items-center gap-2 text-[12.5px]">
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: info.accent }} />
        <span className="text-fog/75">{info.group}</span>
        <ChevronRight size={13} className="text-fog/40" />
        <span className="font-semibold text-mist">{info.label}</span>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-9 items-center gap-2 rounded-full border border-aqua/15 bg-aqua/[0.06] px-3.5 text-[11.5px] font-semibold text-[#a8e7d8]">
          <ShieldCheck size={14} />
          On-device only
        </span>
        <QueueButton onClick={onOpenQueue} />
      </div>
    </header>
  );
}

function MobileHeader({ onOpenQueue }: { onOpenQueue: () => void }) {
  const { canInstall, install } = usePwaInstall();
  return (
    <header className="sticky top-0 z-40 flex h-[62px] items-center justify-between border-b border-white/[0.07] bg-[#06110f]/78 px-4 backdrop-blur-xl lg:hidden">
      <Brand compact />
      <div className="flex items-center gap-2">
        {canInstall ? (
          <button
            type="button"
            onClick={install}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-butter/20 bg-butter/[0.07] text-butter transition-colors hover:bg-butter/15"
            aria-label="Install app for offline use"
            title="Install app for offline use"
          >
            <Download size={15} />
          </button>
        ) : null}
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-aqua/15 bg-aqua/[0.06] text-aqua" title="On-device only">
          <ShieldCheck size={15} />
        </span>
        <QueueButton onClick={onOpenQueue} compact />
      </div>
    </header>
  );
}

function MobileNav() {
  const location = useLocation();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.085] bg-[#06110f]/88 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-2xl lg:hidden"
      aria-label="Primary"
    >
      <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className="flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[10.5px] font-semibold transition-colors"
              style={{ color: active ? item.accent : '#8da19b' }}
            >
              <span
                className="flex h-7 w-12 items-center justify-center rounded-full transition-colors"
                style={{ backgroundColor: active ? `${item.accent}1c` : 'transparent' }}
              >
                <Icon size={17} strokeWidth={1.9} />
              </span>
              <span className="leading-none">{item.label === 'Universal Morph' ? 'Morph' : item.label === 'Overview' ? 'Home' : item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

export function AppShell() {
  const [queueOpen, setQueueOpen] = useState(false);

  return (
    <div className="relative z-[1] min-h-dvh">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-mist focus:px-4 focus:py-2 focus:text-[13px] focus:font-bold focus:text-[#07110f]"
      >
        Skip to main content
      </a>
      <Sidebar />
      <div className="min-w-0 lg:pl-[248px]">
        <TopBar onOpenQueue={() => setQueueOpen(true)} />
        <MobileHeader onOpenQueue={() => setQueueOpen(true)} />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1480px] px-4 pb-28 pt-5 focus:outline-none sm:px-6 lg:px-8 lg:pb-14 lg:pt-8"
        >
          <Outlet />
        </main>
      </div>
      <MobileNav />
      <QueueDrawer open={queueOpen} onClose={() => setQueueOpen(false)} />
      <ServiceWorkerStatus />
      <Toasts />
    </div>
  );
}
