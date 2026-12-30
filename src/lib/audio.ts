import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import { extOf, makeBlob } from './files';

export type AudioFormat = 'mp3' | 'wav' | 'ogg';

export const AUDIO_MIME: Record<AudioFormat, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
};

export interface AudioConvertOptions {
  format: AudioFormat;
  bitrate: number;
  normalize: boolean;
}

let ffmpegPromise: Promise<FFmpeg> | null = null;
let progressListener: ((pct: number) => void) | null = null;
let currentlyLoaded = false;
let engineQueue: Promise<unknown> = Promise.resolve();

function getFFmpeg(onProgress?: (pct: number) => void): Promise<FFmpeg> {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const ff = new FFmpeg();
      ff.on('progress', ({ progress }) => {
        if (progressListener) {
          const pct = Math.max(0, Math.min(99, Math.round(progress * 100)));
          progressListener(pct);
        }
      });
      onProgress?.(4);
      try {
        const coreURL = await toBlobURL('/ffmpeg/ffmpeg-core.js', 'text/javascript');
        onProgress?.(8);
        const wasmURL = await toBlobURL('/ffmpeg/ffmpeg-core.wasm', 'application/wasm');
        onProgress?.(14);
        await ff.load({ coreURL, wasmURL });
        currentlyLoaded = true;
        return ff;
      } catch (error) {
        ffmpegPromise = null;
        currentlyLoaded = false;
        try {
          ff.terminate();
        } catch {
          // ignore
        }
        throw new Error(
          `The media engine could not load. ${error instanceof Error ? error.message : 'Check that /ffmpeg files are available.'}`,
        );
      }
    })();
  }
  return ffmpegPromise;
}

/** The wasm engine is shared by all media jobs and processes one command at a time. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = engineQueue.then(task, task);
  engineQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function safeFsName(name: string, fallbackExt: string): string {
  const ext = extOf(name) || fallbackExt;
  return `input.${ext.replace(/[^a-z0-9]/gi, '') || fallbackExt}`;
}

async function execute(
  input: File,
  buildArgs: (inputName: string, outputName: string) => string[],
  outputExt: string,
  outputMime: string,
  onProgress: (pct: number) => void,
): Promise<Blob> {
  return enqueue(async () => {
    const ff = await getFFmpeg(onProgress);
    const inputName = safeFsName(input.name, extOf(input.name) || 'bin');
    const outputName = `output.${outputExt}`;
    progressListener = (pct) => onProgress(15 + Math.round(pct * 0.82));
    try {
      await ff.writeFile(inputName, new Uint8Array(await input.arrayBuffer()));
      onProgress(18);
      const code = await ff.exec(buildArgs(inputName, outputName));
      if (code !== 0) {
        throw new Error('The media engine could not decode this file with these settings.');
      }
      const data = await ff.readFile(outputName);
      if (!(data instanceof Uint8Array) || data.byteLength === 0) {
        throw new Error('The media engine returned an empty file.');
      }
      onProgress(99);
      return makeBlob(data, outputMime);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Media conversion failed.';
      if (/could not decode|empty file/i.test(message)) {
        throw new Error(
          `${message} Check that the file is not damaged, and try a lower bitrate or another format.`,
        );
      }
      throw error instanceof Error ? error : new Error(message);
    } finally {
      progressListener = null;
      try {
        await ff.deleteFile(inputName);
        await ff.deleteFile(outputName);
      } catch {
        // files may not exist after a failed command
      }
    }
  });
}

export async function convertAudio(
  file: File,
  options: AudioConvertOptions,
  onProgress: (pct: number) => void = () => undefined,
): Promise<Blob> {
  return execute(
    file,
    (input, output) => {
      const args = ['-i', input, '-vn'];
      if (options.normalize) args.push('-af', 'loudnorm=I=-16:TP=-1.5:LRA=11');
      if (options.format === 'mp3') {
        args.push('-c:a', 'libmp3lame', '-b:a', `${options.bitrate}k`, '-id3v2_version', '3');
      } else if (options.format === 'ogg') {
        args.push('-c:a', 'libvorbis', '-b:a', `${options.bitrate}k`);
      } else {
        args.push('-c:a', 'pcm_s16le');
      }
      args.push(output);
      return args;
    },
    options.format,
    AUDIO_MIME[options.format],
    onProgress,
  );
}

export async function extractVideoFrame(
  file: File,
  timestampSec: number,
  format: 'png' | 'jpeg',
  onProgress: (pct: number) => void = () => undefined,
): Promise<Blob> {
  const safeTime = Math.max(0, Number.isFinite(timestampSec) ? timestampSec : 0);
  return execute(
    file,
    (input, output) => {
      const args = ['-ss', String(safeTime), '-i', input, '-frames:v', '1'];
      if (format === 'jpeg') args.push('-q:v', '2');
      args.push(output);
      return args;
    },
    format === 'jpeg' ? 'jpg' : 'png',
    format === 'jpeg' ? 'image/jpeg' : 'image/png',
    onProgress,
  );
}

export async function extractAudioFromVideo(
  file: File,
  options: AudioConvertOptions,
  onProgress: (pct: number) => void = () => undefined,
): Promise<Blob> {
  return convertAudio(file, options, onProgress);
}

export function mediaEngineLoaded(): boolean {
  return currentlyLoaded;
}

export async function warmMediaEngine(): Promise<void> {
  await getFFmpeg();
}
