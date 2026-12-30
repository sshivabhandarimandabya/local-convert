import { Check, CircleAlert, Download, LoaderCircle, Trash2, X } from 'lucide-react';
import type { QueueJob } from '../types';
import { formatBytes, formatTime } from '../lib/files';
import { useJobStore } from '../store/useJobStore';

export function JobCard({
  job,
  onRemove,
  dense = false,
}: {
  job: QueueJob;
  onRemove?: () => void;
  dense?: boolean;
}) {
  const active = job.status === 'processing' || job.status === 'queued';
  return (
    <div
      className={`glass-soft min-w-0 rounded-2xl ${
        dense ? 'p-3' : 'p-3.5'
      } ${job.status === 'error' ? 'border-rose/20' : ''} ${job.status === 'done' ? 'border-aqua/15' : ''}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border ${
            job.status === 'done'
              ? 'border-aqua/25 bg-aqua/10 text-aqua'
              : job.status === 'error'
                ? 'border-rose/25 bg-rose/10 text-rose'
                : 'border-coral/25 bg-coral/10 text-coral'
          }`}
        >
          {active ? (
            <LoaderCircle size={15} className="animate-spin" />
          ) : job.status === 'done' ? (
            <Check size={15} strokeWidth={2.4} />
          ) : (
            <CircleAlert size={15} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-mist">{job.inputName}</p>
              <p className="mt-0.5 truncate text-[11.5px] text-fog/80">
                {job.toolLabel} · {formatTime(job.createdAt)}
              </p>
            </div>
            {onRemove && !active ? (
              <button
                type="button"
                onClick={onRemove}
                className="icon-btn -mr-1 -mt-1 h-7 w-7 rounded-lg"
                aria-label={`Remove ${job.inputName} from queue`}
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          {active ? (
            <div className="mt-2.5">
              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-coral to-butter transition-[width] duration-300"
                  style={{ width: `${Math.max(4, job.progress)}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-fog/80">
                {job.status === 'queued' ? 'Waiting in line…' : `Working locally · ${Math.round(job.progress)}%`}
              </p>
            </div>
          ) : null}

          {job.status === 'error' ? (
            <p className="mt-2 rounded-lg border border-rose/15 bg-rose/[0.07] px-2.5 py-2 text-[11.5px] leading-relaxed text-[#ffbdc7]">
              {job.error ?? 'This file could not be processed.'}
            </p>
          ) : null}

          {job.status === 'done' && job.result ? (
            <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-white/[0.07] bg-black/15 p-2">
              <div className="min-w-0 flex-1 pl-1">
                <p className="truncate text-[12px] font-semibold text-mist">{job.result.name}</p>
                <p className="text-[11px] text-fog/75">
                  {formatBytes(job.result.size)}
                  {job.inputSize > 0 && job.status === 'done' ? ` · from ${formatBytes(job.inputSize)}` : ''}
                </p>
              </div>
              <a
                href={job.result.url}
                download={job.result.name}
                className="btn btn-accent btn-sm shrink-0"
                aria-label={`Download ${job.result.name}`}
              >
                <Download size={13} />
                Save
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Compact result list for a tool page, backed by the unified queue. */
export function ToolResults({
  jobs,
  emptyText,
  max = 4,
}: {
  jobs: QueueJob[];
  emptyText?: string;
  max?: number;
}) {
  const removeJob = useJobStore((s) => s.removeJob);
  if (jobs.length === 0) {
    return emptyText ? <p className="text-[12.5px] leading-relaxed text-fog/70">{emptyText}</p> : null;
  }
  return (
    <div className="grid gap-2.5">
      {jobs.slice(0, max).map((job) => (
        <JobCard key={job.id} job={job} dense onRemove={() => removeJob(job.id)} />
      ))}
      {jobs.length > max ? (
        <p className="text-[11.5px] text-fog/65">+ {jobs.length - max} more in the queue</p>
      ) : null}
    </div>
  );
}

export function QueueSummaryDots({ jobs }: { jobs: QueueJob[] }) {
  if (jobs.length === 0) return null;
  return (
    <span className="flex items-center gap-1">
      {jobs.slice(0, 3).map((job) => (
        <span
          key={job.id}
          className={`h-1.5 w-1.5 rounded-full ${
            job.status === 'done' ? 'bg-aqua' : job.status === 'error' ? 'bg-rose' : 'bg-coral'
          }`}
        />
      ))}
    </span>
  );
}

export function ClearFinishedButton() {
  const clearFinished = useJobStore((s) => s.clearFinished);
  return (
    <button type="button" onClick={clearFinished} className="btn btn-ghost btn-sm text-fog">
      <Trash2 size={13} />
      Clear finished
    </button>
  );
}
