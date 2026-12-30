import { create } from 'zustand';
import type { ModuleId, OutputFile, QueueJob } from '../types';
import { uid } from '../lib/files';

interface AddJobInput {
  inputName: string;
  inputSize?: number;
  module: ModuleId;
  toolId: string;
  toolLabel: string;
}

interface JobStore {
  jobs: QueueJob[];
  addJob: (input: AddJobInput) => string;
  updateJob: (id: string, patch: Partial<QueueJob>) => void;
  completeJob: (id: string, output: OutputFile) => void;
  failJob: (id: string, message: string) => void;
  removeJob: (id: string) => void;
  clearFinished: () => void;
}

function revokeJob(job: QueueJob) {
  if (job.result?.url) URL.revokeObjectURL(job.result.url);
}

export const useJobStore = create<JobStore>((set) => ({
  jobs: [],
  addJob: (input) => {
    const id = uid('job');
    const job: QueueJob = {
      id,
      inputName: input.inputName,
      inputSize: input.inputSize ?? 0,
      module: input.module,
      toolId: input.toolId,
      toolLabel: input.toolLabel,
      status: 'queued',
      progress: 0,
      createdAt: Date.now(),
    };
    set((state) => ({ jobs: [job, ...state.jobs] }));
    return id;
  },
  updateJob: (id, patch) => {
    set((state) => ({
      jobs: state.jobs.map((job) => (job.id === id ? { ...job, ...patch } : job)),
    }));
  },
  completeJob: (id, output) => {
    set((state) => ({
      jobs: state.jobs.map((job) => {
        if (job.id !== id) return job;
        revokeJob(job);
        return {
          ...job,
          status: 'done',
          progress: 100,
          finishedAt: Date.now(),
          error: undefined,
          result: {
            name: output.name,
            mime: output.mime,
            size: output.blob.size,
            blob: output.blob,
            url: URL.createObjectURL(output.blob),
          },
        };
      }),
    }));
  },
  failJob: (id, message) => {
    set((state) => ({
      jobs: state.jobs.map((job) =>
        job.id === id ? { ...job, status: 'error', error: message, finishedAt: Date.now() } : job,
      ),
    }));
  },
  removeJob: (id) => {
    set((state) => {
      const target = state.jobs.find((job) => job.id === id);
      if (target) revokeJob(target);
      return { jobs: state.jobs.filter((job) => job.id !== id) };
    });
  },
  clearFinished: () => {
    set((state) => {
      for (const job of state.jobs) {
        if (job.status === 'done' || job.status === 'error') revokeJob(job);
      }
      return { jobs: state.jobs.filter((job) => job.status === 'processing' || job.status === 'queued') };
    });
  },
}));

export function aggregateJobs(jobs: QueueJob[]): {
  total: number;
  active: number;
  done: number;
  failed: number;
  progress: number;
} {
  const total = jobs.length;
  const active = jobs.filter((j) => j.status === 'processing' || j.status === 'queued').length;
  const done = jobs.filter((j) => j.status === 'done').length;
  const failed = jobs.filter((j) => j.status === 'error').length;
  const sum = jobs.reduce((acc, j) => acc + (j.status === 'done' ? 100 : j.status === 'error' ? 100 : j.progress), 0);
  return { total, active, done, failed, progress: total ? Math.round(sum / total) : 0 };
}
