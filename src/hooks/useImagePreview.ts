import { useEffect, useRef, useState } from 'react';
import { transformImage, type ImageResult } from '../lib/imageEngine';
import type { ImageTransform, ImageWatermarkSource } from '../lib/imageOps';

export interface ImagePreviewState {
  url: string | null;
  width: number;
  height: number;
  size: number;
  mime: string;
  loading: boolean;
  error: string | null;
}

export interface PreviewPayload {
  transform: ImageTransform;
  watermark?: ImageWatermarkSource | null;
}

const EMPTY: ImagePreviewState = {
  url: null,
  width: 0,
  height: 0,
  size: 0,
  mime: '',
  loading: false,
  error: null,
};

/**
 * Runs the real image worker against the first file whenever `cacheKey` changes.
 * The preview is the actual output, so its size is a true estimate for the batch.
 */
export function useImagePreview(
  file: File | null,
  payload: PreviewPayload | null,
  cacheKey: string,
  enabled = true,
): ImagePreviewState {
  const [state, setState] = useState<ImagePreviewState>(EMPTY);
  const payloadRef = useRef(payload);
  payloadRef.current = payload;
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!file || !payloadRef.current || !enabled) {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
      setState(EMPTY);
      return;
    }
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    const timer = window.setTimeout(async () => {
      try {
        const current = payloadRef.current;
        if (!current) return;
        const result: ImageResult = await transformImage(file, current.transform, current.watermark);
        if (cancelled) return;
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const url = URL.createObjectURL(result.blob);
        urlRef.current = url;
        setState({
          url,
          width: result.width,
          height: result.height,
          size: result.blob.size,
          mime: result.mime,
          loading: false,
          error: null,
        });
      } catch (error) {
        if (cancelled) return;
        setState({
          ...EMPTY,
          error: error instanceof Error ? error.message : 'Preview failed.',
        });
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, cacheKey, enabled]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  return state;
}
