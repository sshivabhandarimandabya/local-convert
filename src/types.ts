export type ModuleId = 'morph' | 'docforge' | 'pixellab' | 'dashboard';

export type JobStatus = 'queued' | 'processing' | 'done' | 'error';

export interface OutputFile {
  name: string;
  mime: string;
  blob: Blob;
}

export interface QueueResult {
  name: string;
  mime: string;
  size: number;
  blob: Blob;
  url: string;
}

export interface QueueJob {
  id: string;
  inputName: string;
  inputSize: number;
  module: ModuleId;
  toolId: string;
  toolLabel: string;
  status: JobStatus;
  progress: number;
  createdAt: number;
  finishedAt?: number;
  result?: QueueResult;
  error?: string;
}

export interface HandoffState {
  files: File[];
  nonce: number;
}
