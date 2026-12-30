/// <reference lib="webworker" />

import type { ImageTransform, WatermarkLayer } from '../lib/imageOps';

interface WorkerRequest {
  id: number;
  blob: Blob;
  transform: ImageTransform;
  watermark?: WatermarkLayer;
}

type OffscreenCanvasWithConvert = OffscreenCanvas & {
  convertToBlob(options?: ImageEncodeOptions): Promise<Blob>;
};

function makeCanvas(width: number, height: number): { canvas: OffscreenCanvasWithConvert; ctx: OffscreenCanvasRenderingContext2D } {
  const canvas = new OffscreenCanvas(width, height) as OffscreenCanvasWithConvert;
  const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error('This browser cannot create a 2D canvas.');
  return { canvas, ctx };
}

function outputMimeFor(transform: ImageTransform, inputType: string): string {
  const format = transform.format ?? 'auto';
  if (format === 'png') return 'image/png';
  if (format === 'jpeg') return 'image/jpeg';
  if (format === 'webp') return 'image/webp';
  if (inputType === 'image/png' || inputType === 'image/jpeg' || inputType === 'image/webp') return inputType;
  return 'image/png';
}

function clamp255(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function applyFilter(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  preset: string,
  intensity: number,
) {
  const amount = Math.min(1, Math.max(0, intensity / 100));
  if (amount <= 0) return;
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    let nr = r;
    let ng = g;
    let nb = b;
    if (preset === 'mono') {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      nr = gray;
      ng = gray;
      nb = gray;
    } else if (preset === 'sepia') {
      nr = 0.393 * r + 0.769 * g + 0.189 * b;
      ng = 0.349 * r + 0.686 * g + 0.168 * b;
      nb = 0.272 * r + 0.534 * g + 0.131 * b;
    } else if (preset === 'vivid') {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = 1.45;
      nr = gray + (r - gray) * sat;
      ng = gray + (g - gray) * sat;
      nb = gray + (b - gray) * sat;
      nr = (nr - 128) * 1.1 + 128;
      ng = (ng - 128) * 1.1 + 128;
      nb = (nb - 128) * 1.1 + 128;
    } else if (preset === 'cool') {
      nr = r * 0.88;
      ng = g * 1.01 + 4;
      nb = b * 1.12 + 8;
    } else if (preset === 'warm') {
      nr = r * 1.1 + 8;
      ng = g * 1.03 + 3;
      nb = b * 0.86;
    } else if (preset === 'fade') {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      const fadedR = gray * 0.28 + r * 0.72;
      const fadedG = gray * 0.28 + g * 0.72;
      const fadedB = gray * 0.28 + b * 0.72;
      nr = (fadedR - 128) * 0.82 + 136;
      ng = (fadedG - 128) * 0.82 + 136;
      nb = (fadedB - 128) * 0.82 + 132;
    }
    d[i] = clamp255(r + (nr - r) * amount);
    d[i + 1] = clamp255(g + (ng - g) * amount);
    d[i + 2] = clamp255(b + (nb - b) * amount);
  }
  ctx.putImageData(image, 0, 0);
}

function applyPixelate(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  block: number,
) {
  const size = Math.max(2, Math.round(block));
  const src = ctx.getImageData(0, 0, width, height);
  const s = src.data;
  const out = new ImageData(width, height);
  const o = out.data;
  for (let by = 0; by < height; by += size) {
    for (let bx = 0; bx < width; bx += size) {
      const xEnd = Math.min(width, bx + size);
      const yEnd = Math.min(height, by + size);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;
      for (let y = by; y < yEnd; y += 1) {
        for (let x = bx; x < xEnd; x += 1) {
          const i = (y * width + x) * 4;
          r += s[i];
          g += s[i + 1];
          b += s[i + 2];
          a += s[i + 3];
          count += 1;
        }
      }
      if (count === 0) continue;
      r /= count;
      g /= count;
      b /= count;
      a /= count;
      for (let y = by; y < yEnd; y += 1) {
        for (let x = bx; x < xEnd; x += 1) {
          const i = (y * width + x) * 4;
          o[i] = r;
          o[i + 1] = g;
          o[i + 2] = b;
          o[i + 3] = a;
        }
      }
    }
  }
  ctx.putImageData(out, 0, 0);
}

function drawWatermark(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  wm: WatermarkLayer,
  mark: CanvasImageSource | null,
  markW: number,
  markH: number,
) {
  const opacity = Math.min(1, Math.max(0, wm.opacity));
  const rotation = ((wm.rotation ?? 0) * Math.PI) / 180;
  const text = wm.text || '';
  let boxW = markW;
  let boxH = markH;

  if (wm.kind === 'text') {
    const family =
      wm.fontFamily === 'serif'
        ? 'Georgia, "Times New Roman", serif'
        : wm.fontFamily === 'sans'
          ? 'Arial, Helvetica, sans-serif'
          : '"Trebuchet MS", "Segoe UI", sans-serif';
    const fontPx = Math.max(12, (Math.min(width, height) * wm.scale) / 100);
    ctx.font = `800 ${fontPx}px ${family}`;
    if ('letterSpacing' in ctx) {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = `${Math.round(fontPx * 0.02)}px`;
    }
    const metrics = ctx.measureText(text || ' ');
    boxW = Math.max(1, metrics.width);
    boxH = fontPx;
  }
  if (boxW <= 0 || boxH <= 0) return;

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = wm.color;

  const drawAtCenter = (cx: number, cy: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    if (wm.kind === 'text') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 0, 0);
    } else if (mark) {
      ctx.drawImage(mark, -boxW / 2, -boxH / 2, boxW, boxH);
    }
    ctx.restore();
  };

  const margin = Math.max(18, Math.min(width, height) * 0.04);
  const pos = wm.position;
  if (pos === 'tile') {
    const gapX = Math.max(boxW * 0.75, 90);
    const gapY = Math.max(boxH * 1.6, 90);
    const stepX = boxW + gapX;
    const stepY = boxH + gapY;
    const cols = Math.ceil(width / stepX) + 2;
    const rows = Math.ceil(height / stepY) + 2;
    for (let row = -1; row < rows; row += 1) {
      for (let col = -1; col < cols; col += 1) {
        const offset = row % 2 === 0 ? 0 : stepX / 2;
        const cx = col * stepX + stepX / 2 + offset;
        const cy = row * stepY + stepY / 2;
        drawAtCenter(cx, cy);
      }
    }
  } else if (pos === 'top-left') {
    drawAtCenter(margin + boxW / 2, margin + boxH / 2);
  } else if (pos === 'top-right') {
    drawAtCenter(width - margin - boxW / 2, margin + boxH / 2);
  } else if (pos === 'bottom-left') {
    drawAtCenter(margin + boxW / 2, height - margin - boxH / 2);
  } else if (pos === 'bottom-right') {
    drawAtCenter(width - margin - boxW / 2, height - margin - boxH / 2);
  } else {
    drawAtCenter(width / 2, height / 2);
  }
  ctx.restore();
}

async function processImage(req: WorkerRequest) {
  const { blob, transform, watermark } = req;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error('This image could not be decoded. Try PNG, JPG, WebP, GIF, BMP, or AVIF.');
  }

  const inputMime = blob.type || 'image/png';
  const outMime = outputMimeFor(transform, inputMime);
  const quality = Math.min(1, Math.max(0.05, transform.quality ?? 0.9));
  const maxDim = 10000;

  try {
    // 1. Crop to aspect ratio from an anchor point.
    let sx = 0;
    let sy = 0;
    let sw = bitmap.width;
    let sh = bitmap.height;
    if (transform.cropAspect) {
      const [aw, ah] = transform.cropAspect.aspect.split(':').map(Number);
      const target = aw > 0 && ah > 0 ? aw / ah : sw / sh;
      const current = sw / sh;
      if (current > target) {
        const newW = Math.max(1, Math.round(sh * target));
        sx = Math.round((sw - newW) * transform.cropAspect.anchor[0]);
        sw = newW;
      } else if (current < target) {
        const newH = Math.max(1, Math.round(sw / target));
        sy = Math.round((sh - newH) * transform.cropAspect.anchor[1]);
        sh = newH;
      }
    }

    // 2. Rotate and flip.
    const rotate = (((transform.rotate ?? 0) % 360) + 360) % 360;
    const sideways = rotate === 90 || rotate === 270;
    const cw = Math.max(1, Math.round(sideways ? sh : sw));
    const ch = Math.max(1, Math.round(sideways ? sw : sh));
    const { canvas: work, ctx: wctx } = makeCanvas(cw, ch);
    if (outMime === 'image/jpeg') {
      wctx.fillStyle = '#ffffff';
      wctx.fillRect(0, 0, cw, ch);
    }
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'high';
    wctx.translate(cw / 2, ch / 2);
    wctx.rotate((rotate * Math.PI) / 180);
    wctx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);
    wctx.drawImage(bitmap, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);

    // 3. Resize.
    let current = work;
    let curW = cw;
    let curH = ch;
    if (transform.resize) {
      const r = transform.resize;
      let nw = curW;
      let nh = curH;
      if (r.mode === 'percent') {
        const f = Math.min(4, Math.max(0.02, (r.percent ?? 100) / 100));
        nw = Math.round(curW * f);
        nh = Math.round(curH * f);
      } else {
        const targetW = Math.max(1, Math.round(r.width || curW));
        const targetH = Math.max(1, Math.round(r.height || curH));
        if (r.lockAspect) {
          const f = Math.min(targetW / curW, targetH / curH);
          nw = Math.round(curW * f);
          nh = Math.round(curH * f);
        } else {
          nw = targetW;
          nh = targetH;
        }
      }
      nw = Math.min(maxDim, Math.max(1, nw));
      nh = Math.min(maxDim, Math.max(1, nh));
      if (nw !== curW || nh !== curH) {
        const { canvas: resized, ctx: rctx } = makeCanvas(nw, nh);
        if (outMime === 'image/jpeg') {
          rctx.fillStyle = '#ffffff';
          rctx.fillRect(0, 0, nw, nh);
        }
        rctx.imageSmoothingEnabled = true;
        rctx.imageSmoothingQuality = 'high';
        rctx.drawImage(current, 0, 0, curW, curH, 0, 0, nw, nh);
        current = resized;
        curW = nw;
        curH = nh;
      }
    }

    // 4. Pixelate / filters.
    const wctx2 = current.getContext('2d') as OffscreenCanvasRenderingContext2D;
    if (transform.pixelate && transform.pixelate > 1) {
      applyPixelate(wctx2, curW, curH, transform.pixelate);
    }
    if (transform.filter && transform.filter.intensity > 0) {
      applyFilter(wctx2, curW, curH, transform.filter.preset, transform.filter.intensity);
    }

    // 5. Frame / border.
    if (transform.border && transform.border.padding > 0) {
      const p = Math.max(0, Math.round(transform.border.padding));
      const radius = Math.max(0, Math.round(transform.border.radius));
      const bw = curW + p * 2;
      const bh = curH + p * 2;
      const { canvas: bordered, ctx: bctx } = makeCanvas(bw, bh);
      bctx.fillStyle = transform.border.color || '#f6f1e7';
      bctx.beginPath();
      const outerR = Math.min(radius + p, bw / 2, bh / 2);
      bctx.roundRect(0, 0, bw, bh, outerR);
      bctx.fill();
      bctx.save();
      bctx.beginPath();
      bctx.roundRect(p, p, curW, curH, Math.min(radius, curW / 2, curH / 2));
      bctx.clip();
      bctx.drawImage(current, p, p, curW, curH);
      bctx.restore();
      current = bordered;
      curW = bw;
      curH = bh;
    }

    // 6. Watermark.
    if (watermark) {
      const wctx3 = current.getContext('2d') as OffscreenCanvasRenderingContext2D;
      let mark: CanvasImageSource | null = null;
      let markW = 1;
      let markH = 1;
      if (watermark.kind === 'image' && watermark.image) {
        try {
          const wmBlob = new Blob([watermark.image.bytes], { type: watermark.image.mime || 'image/png' });
          const wmBitmap = await createImageBitmap(wmBlob);
          mark = wmBitmap;
          markW = (curW * watermark.scale) / 100;
          markH = (markW * wmBitmap.height) / Math.max(1, wmBitmap.width);
        } catch {
          throw new Error('The watermark image could not be decoded.');
        }
      }
      if (watermark.kind === 'text' && !watermark.text.trim()) {
        throw new Error('Enter watermark text or switch to an image watermark.');
      }
      if (watermark.kind === 'image' && !mark) {
        throw new Error('Add a watermark image before applying it.');
      }
      drawWatermark(wctx3, curW, curH, watermark, mark, markW, markH);
    }

    const outBlob = await current.convertToBlob({
      type: outMime,
      quality: outMime === 'image/png' ? undefined : quality,
    });
    return { blob: outBlob, width: curW, height: curH, mime: outMime };
  } finally {
    bitmap.close();
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id } = event.data;
  try {
    const result = await processImage(event.data);
    self.postMessage({ id, ok: true, ...result });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : 'The image operation failed.',
    });
  }
};
