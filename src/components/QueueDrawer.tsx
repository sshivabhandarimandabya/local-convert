import { useEffect, useRef } from 'react';
import { CheckCheck, History, ShieldCheck, X } from 'lucide-react';
import { useJobStore, aggregateJobs } from '../store/useJobStore';
import { ClearFinishedButton, JobCard } from './JobList';

export function QueueDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const jobs = useJobStore((s) => s.jobs);
  const removeJob = useJobStore((s) => s.removeJob);
  const agg = aggregateJobs(jobs);
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const closeButton = panel?.querySelector<HTMLElement>('[data-queue-close]');
    const focusTimer = window.requestAnimationFrame(() => (closeButton ?? panel)?.focus({ preventScroll: true }));

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((node) => node.tabIndex >= 0 && node.getClientRects().length > 0);
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus({ preventScroll: true });
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const outside = !active || !panel.contains(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.cancelAnimationFrame(focusTimer);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      if (previousActive && document.contains(previousActive)) previousActive.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-labelledby="queue-title">
      <button
        type="button"
        className="animate-fade-in absolute inset-0 cursor-default bg-black/55 backdrop-blur-[3px]"
        onClick={onClose}
        aria-label="Close queue"
        tabIndex={-1}
      />
      <aside
        ref={panelRef}
        tabIndex={-1}
        className="glass animate-page-in relative flex h-full w-full max-w-[440px] flex-col rounded-l-[28px] rounded-r-none border-y-0 border-r-0 bg-[#081715]/95 shadow-[-30px_0_70px_-30px_rgba(0,0,0,0.8)] focus:outline-none"
      >
        <header className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 pb-4 pt-5 sm:px-6">
          <div>
            <div className="flex items-center gap-2 text-fog">
              <History size={15} />
              <span className="text-[12px] font-semibold">Processing queue</span>
            </div>
            <h2 id="queue-title" className="mt-1.5 text-[25px] text-mist">Your files, in motion.</h2>
            <p className="mt-1 text-[12.5px] text-fog/80">
              {jobs.length === 0
                ? 'Exports from every studio appear here.'
                : `${agg.active} active · ${agg.done} finished${agg.failed ? ` · ${agg.failed} failed` : ''}`}
            </p>
          </div>
          <button type="button" data-queue-close className="icon-btn glass-soft rounded-xl" onClick={onClose} aria-label="Close queue">
            <X size={17} />
          </button>
        </header>

        {jobs.length > 0 ? (
          <div className="border-b border-white/[0.07] px-5 py-4 sm:px-6">
            <div className="mb-2 flex items-center justify-between text-[11.5px] text-fog/85">
              <span>{agg.active > 0 ? 'Processing locally' : 'All caught up'}</span>
              <span className="font-mono tabular-nums">{agg.progress}%</span>
            </div>
            <div className="relative h-2 overflow-hidden rounded-full bg-white/[0.07]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-coral via-butter to-aqua transition-[width] duration-500"
                style={{ width: `${jobs.length ? Math.max(2, agg.progress) : 0}%` }}
              />
            </div>
            <div className="mt-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-fog/70">
                <ShieldCheck size={13} className="text-aqua" />
                Computed in this tab
              </span>
              <ClearFinishedButton />
            </div>
          </div>
        ) : null}

        <div className="scroll-slim flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {jobs.length === 0 ? (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[22px] border border-dashed border-white/[0.15] bg-white/[0.03] text-fog/70">
                <CheckCheck size={25} strokeWidth={1.6} />
              </div>
              <p className="font-display text-[18px] font-medium text-mist">Nothing queued yet</p>
              <p className="mt-1.5 max-w-[250px] text-[12.5px] leading-relaxed text-fog/75">
                Start a conversion, an edit, or an export. You can keep working while files process here.
              </p>
              <button type="button" onClick={onClose} className="btn btn-soft btn-sm mt-5">
                Back to the studio
              </button>
            </div>
          ) : (
            <div className="grid gap-2.5">
              {jobs.map((job) => (
                <JobCard key={job.id} job={job} onRemove={() => removeJob(job.id)} />
              ))}
            </div>
          )}
        </div>

        <footer className="border-t border-white/[0.07] px-5 py-3.5 text-center text-[11px] leading-relaxed text-fog/65 sm:px-6">
          Results stay as temporary links in this tab. Save what you need before closing it.
        </footer>
      </aside>
    </div>
  );
}
