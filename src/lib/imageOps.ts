export type ImageFormat = 'auto' | 'png' | 'jpeg' | 'webp';
export type FilterPreset = 'mono' | 'sepia' | 'vivid' | 'cool' | 'warm' | 'fade';
export type WatermarkPosition =
  | 'center'
  | 'tile'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface ImageTransform {
  format?: ImageFormat;
  quality?: number;
  resize?: {
    mode: 'percent' | 'dimensions';
    percent?: number;
    width?: number;
    height?: number;
    lockAspect?: boolean;
  };
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
  cropAspect?: {
    aspect: string;
    anchor: [number, number];
  };
  filter?: {
    preset: FilterPreset;
    intensity: number;
  };
  border?: {
    padding: number;
    color: string;
    radius: number;
  };
  pixelate?: number;
}

export interface WatermarkLayer {
  kind: 'text' | 'image';
  text: string;
  color: string;
  opacity: number;
  rotation: number;
  /** Text: font size as % of the shorter image side. Image: width as % of image width. */
  scale: number;
  position: WatermarkPosition;
  fontFamily?: 'sans' | 'display' | 'serif';
  image?: {
    name: string;
    mime: string;
    bytes: ArrayBuffer;
  };
}

export interface ImageWatermarkSource {
  kind: 'text' | 'image';
  text: string;
  color: string;
  opacity: number;
  rotation: number;
  scale: number;
  position: WatermarkPosition;
  fontFamily?: 'sans' | 'display' | 'serif';
  image?: {
    name: string;
    mime: string;
    blob: Blob;
  };
}

const FORMAT_EXT: Record<Exclude<ImageFormat, 'auto'>, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
};

export function formatExtension(format: ImageFormat): string | null {
  return format === 'auto' ? null : FORMAT_EXT[format];
}

export function formatMime(format: Exclude<ImageFormat, 'auto'>): string {
  if (format === 'png') return 'image/png';
  if (format === 'jpeg') return 'image/jpeg';
  return 'image/webp';
}

export function watermarkFromOptions(options: Record<string, unknown>, imageFile?: File | null): ImageWatermarkSource {
  const kind = options.watermarkKind === 'image' ? 'image' : 'text';
  return {
    kind,
    text: String(options.text ?? 'CONFIDENTIAL'),
    color: String(options.color ?? '#c0392b'),
    opacity: Number(options.opacity ?? 0.42),
    rotation: Number(options.rotation ?? -28),
    scale: Number(options.scale ?? 7),
    position: (options.position as WatermarkPosition) ?? 'center',
    fontFamily: (options.fontFamily as 'sans' | 'display' | 'serif') ?? 'display',
    image:
      kind === 'image' && imageFile
        ? { name: imageFile.name, mime: imageFile.type || 'image/png', blob: imageFile }
        : undefined,
  };
}

export function watermarkSummary(w: ImageWatermarkSource): string {
  if (w.kind === 'image') return w.image ? w.image.name : 'Add a watermark image';
  return w.text.trim() || 'Watermark text is empty';
}
