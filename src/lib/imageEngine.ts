import type {
  ImageTransform,
  ImageWatermarkSource,
  WatermarkLayer,
} from './imageOps';

export interface ImageResult {
  blob: Blob;
  width: number;
  height: number;
  mime: string;
}

interface WorkerReply extends ImageResult {
  id: number;
  ok: boolean;
  error?: string;
}

interface Pending {
  resolve: (value: ImageResult) => void;
  reject: (reason: Error) => void;
}

let worker: Worker | null = null;
let sequence = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/image.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data;
    const entry = pending.get(reply.id);
    if (!entry) return;
    pending.delete(reply.id);
    if (reply.ok) {
      entry.resolve({ blob: reply.blob, width: reply.width, height: reply.height, mime: reply.mime });
    } else {
      entry.reject(new Error(reply.error || 'The image operation failed.'));
    }
  };
  worker.onerror = (event) => {
    for (const entry of pending.values()) entry.reject(new Error(event.message || 'The image worker stopped.'));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

export async function transformImage(
  blob: Blob,
  transform: ImageTransform = {},
  watermark?: ImageWatermarkSource | null,
): Promise<ImageResult> {
  let layer: WatermarkLayer | undefined;
  if (watermark) {
    layer = {
      kind: watermark.kind,
      text: watermark.text,
      color: watermark.color,
      opacity: watermark.opacity,
      rotation: watermark.rotation,
      scale: watermark.scale,
      position: watermark.position,
      fontFamily: watermark.fontFamily,
    };
    if (watermark.kind === 'image') {
      if (!watermark.image) throw new Error('Add a watermark image before applying it.');
      layer.image = {
        name: watermark.image.name,
        mime: watermark.image.mime,
        bytes: await watermark.image.blob.arrayBuffer(),
      };
    }
  }

  const w = getWorker();
  const id = ++sequence;
  return new Promise<ImageResult>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, blob, transform, watermark: layer });
  });
}

export function extensionForMime(mime: string, fallback = 'png'): string {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return fallback;
}
