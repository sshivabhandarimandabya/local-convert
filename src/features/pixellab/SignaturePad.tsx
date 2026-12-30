import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ImagePlus, LoaderCircle, PenLine, RotateCcw, Type } from 'lucide-react';
import { FileDrop } from '../../components/FileDrop';
import { acceptAttr, IMAGE_EXTS, makeBlob } from '../../lib/files';

const PEN_COLORS = [
  { value: '#15201d', label: 'Ink' },
  { value: '#1f4b8f', label: 'Blue' },
  { value: '#8a2f36', label: 'Burgundy' },
];

const CANVAS_W = 560;
const CANVAS_H = 200;

async function renderTypedSignature(text: string, color: string): Promise<Uint8Array> {
  try {
    await document.fonts.load('600 88px "Caveat Variable"');
  } catch {
    // Fallback fonts still produce a usable signature.
  }
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot render a signature.');
  let fontSize = 98;
  const setFont = () => {
    ctx.font = `600 ${fontSize}px "Caveat Variable", "Caveat", "Segoe Script", cursive`;
  };
  setFont();
  const measuredAt = (size: number) => {
    ctx.font = `600 ${size}px "Caveat Variable", "Caveat", "Segoe Script", cursive`;
    return ctx.measureText(text).width;
  };
  let width = measuredAt(fontSize);
  if (width > 490) {
    fontSize = Math.max(36, Math.floor((fontSize * 490) / width));
    setFont();
    width = measuredAt(fontSize);
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, CANVAS_W / 2, 92);
  // A light hand-drawn underline turns a typed name into a signature.
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.82;
  const left = CANVAS_W / 2 - width / 2 - 14;
  const right = CANVAS_W / 2 + width / 2 + 22;
  ctx.beginPath();
  ctx.moveTo(left, 137);
  ctx.bezierCurveTo(left + width * 0.3, 150, left + width * 0.62, 124, right, 136);
  ctx.stroke();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('The signature could not be rendered.'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

async function normalizeUploadedSignature(file: File): Promise<Uint8Array> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That image could not be decoded. Try a PNG, JPG, or WebP.');
  }
  const source = document.createElement('canvas');
  source.width = bitmap.width;
  source.height = bitmap.height;
  const ctx = source.getContext('2d');
  if (!ctx) throw new Error('This browser cannot read the signature image.');
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pixels = ctx.getImageData(0, 0, source.width, source.height);
  const data = pixels.data;
  const width = source.width;
  const height = source.height;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 12) {
        data[i + 3] = 0;
        continue;
      }
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Remove white or near-white paper backgrounds; keep colored ink.
      if (lum > 234 && max - min < 26) {
        data[i + 3] = 0;
        continue;
      }
      if (a > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    throw new Error('The image looks blank once its background is removed. Try a darker signature on a lighter background.');
  }
  ctx.putImageData(pixels, 0, 0);
  const pad = 12;
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const outW = cropW + pad * 2;
  const outH = cropH + pad * 2;
  const cropped = document.createElement('canvas');
  cropped.width = outW;
  cropped.height = outH;
  const cctx = cropped.getContext('2d');
  if (!cctx) throw new Error('This browser cannot crop the signature image.');
  cctx.drawImage(source, minX, minY, cropW, cropH, pad, pad, cropW, cropH);

  // Keep embedded signatures light: cap at 720 px wide with the aspect kept.
  let finalCanvas = cropped;
  if (outW > 720) {
    const ratio = 720 / outW;
    const resized = document.createElement('canvas');
    resized.width = 720;
    resized.height = Math.max(1, Math.round(outH * ratio));
    const rctx = resized.getContext('2d');
    if (!rctx) throw new Error('This browser cannot resize the signature image.');
    rctx.imageSmoothingQuality = 'high';
    rctx.drawImage(cropped, 0, 0, outW, outH, 0, 0, resized.width, resized.height);
    finalCanvas = resized;
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    finalCanvas.toBlob((result) => (result ? resolve(result) : reject(new Error('The signature could not be prepared.'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export function SignaturePad({
  value,
  onChange,
}: {
  value: Uint8Array | null;
  onChange: (png: Uint8Array | null) => void;
}) {
  const [mode, setMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [color, setColor] = useState(PEN_COLORS[0].value);
  const [typeText, setTypeText] = useState('');
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadName, setUploadName] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const colorRef = useRef(color);
  colorRef.current = color;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const typedActiveRef = useRef(false);

  const previewUrl = useMemo(() => (value && value.byteLength > 0 ? URL.createObjectURL(makeBlob(value, 'image/png')) : null), [value]);
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  // Generate a transparent PNG whenever the typed name changes.
  useEffect(() => {
    if (mode !== 'type') return;
    const text = typeText.trim();
    if (!text) {
      if (typedActiveRef.current) {
        typedActiveRef.current = false;
        onChangeRef.current(null);
      }
      return;
    }
    typedActiveRef.current = true;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const bytes = await renderTypedSignature(text, color);
        if (!cancelled) onChangeRef.current(bytes);
      } catch {
        if (!cancelled) onChangeRef.current(null);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, typeText, color]);

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const commitDraw = () => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      blob
        .arrayBuffer()
        .then((buffer) => onChangeRef.current(new Uint8Array(buffer)))
        .catch(() => undefined);
    }, 'image/png');
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const point = pointFromEvent(event);
    lastPointRef.current = point;
    ctx.strokeStyle = colorRef.current;
    ctx.fillStyle = colorRef.current;
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + 0.01, point.y + 0.01);
    ctx.stroke();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    event.preventDefault();
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    const last = lastPointRef.current;
    if (!canvas || !ctx || !last) return;
    const point = pointFromEvent(event);
    const midX = (last.x + point.x) / 2;
    const midY = (last.y + point.y) / 2;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.quadraticCurveTo(last.x, last.y, midX, midY);
    ctx.stroke();
    lastPointRef.current = point;
  };

  const endStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // pointer capture may already be released
    }
    commitDraw();
  };

  const clearAll = () => {
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    typedActiveRef.current = false;
    setTypeText('');
    setUploadName('');
    setUploadError(null);
    onChangeRef.current(null);
  };

  const handleUpload = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setUploadError(null);
    setUploadBusy(true);
    try {
      const bytes = await normalizeUploadedSignature(file);
      setUploadName(file.name);
      onChangeRef.current(bytes);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'The signature image could not be used.');
    } finally {
      setUploadBusy(false);
    }
  };

  const tabs = [
    { id: 'draw' as const, label: 'Draw', icon: PenLine },
    { id: 'type' as const, label: 'Type', icon: Type },
    { id: 'upload' as const, label: 'Upload', icon: ImagePlus },
  ];

  return (
    <div className="w-full min-w-0">
      {/* Signature preview on paper */}
      <div className="relative overflow-hidden rounded-[16px] border border-white/[0.1] bg-[#fcfaf4] p-3 shadow-[0_18px_38px_-24px_rgba(0,0,0,0.8)]">
        <span className="absolute left-3.5 top-2.5 text-[9.5px] font-bold tracking-[0.08em] text-[#8b938d]">SIGNATURE PREVIEW</span>
        <div className="flex h-[112px] items-center justify-center">
          {previewUrl ? (
            <img src={previewUrl} alt="Signature preview" className="max-h-[98px] w-auto max-w-full object-contain" />
          ) : (
            <span className="px-6 text-center text-[12px] text-[#838d87]">Draw, type, or upload a signature to begin.</span>
          )}
        </div>
        <span className="absolute bottom-2 right-3.5 text-[9.5px] font-semibold text-[#a8afa9]">Transparent PNG · stays in this tab</span>
      </div>

      {/* Mode tabs */}
      <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-[13px] border border-white/[0.08] bg-black/20 p-1" role="tablist" aria-label="Signature method">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMode(tab.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-[9px] px-2 py-2 text-[12px] font-semibold transition-colors ${
                active ? 'bg-butter text-[#2a2008]' : 'text-fog hover:bg-white/[0.05] hover:text-mist'
              }`}
            >
              <Icon size={13} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Draw */}
      <div className={mode === 'draw' ? 'mt-3 block' : 'hidden'}>
        <div className="relative overflow-hidden rounded-[16px] border border-white/[0.1] bg-[#fbfaf6]">
          <div className="pointer-events-none absolute inset-x-6 bottom-[36%] border-b border-dashed border-[#c9c2b1]" />
          <span className="pointer-events-none absolute left-4 top-3 text-[10px] font-semibold text-[#8b938d]">Sign above the dashed line</span>
          <canvas
            ref={drawCanvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            className="block w-full cursor-crosshair touch-none"
            style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
            aria-label="Signature drawing area"
          />
        </div>
      </div>

      {/* Type */}
      {mode === 'type' ? (
        <div className="mt-3">
          <label htmlFor="signature-type-name" className="mb-1.5 block text-[12px] font-semibold text-mist/85">
            Type your name
          </label>
          <input
            id="signature-type-name"
            type="text"
            className="field !h-auto !py-2.5 !font-hand !text-[27px] !leading-tight text-mist"
            placeholder="e.g. Ava Thompson"
            value={typeText}
            maxLength={44}
            onChange={(event) => setTypeText(event.target.value)}
            autoComplete="off"
          />
          <p className="mt-1.5 text-[11px] leading-relaxed text-fog/65">
            Your name is drawn in the bundled Caveat handwriting face, then saved as an image so the PDF looks the same everywhere.
          </p>
        </div>
      ) : null}

      {/* Upload */}
      {mode === 'upload' ? (
        <div className="mt-3">
          {uploadBusy ? (
            <div className="flex items-center justify-center gap-2 rounded-[16px] border border-white/[0.08] bg-white/[0.025] py-8 text-[12px] text-fog">
              <LoaderCircle size={16} className="animate-spin text-butter" /> Cleaning the signature background…
            </div>
          ) : (
            <FileDrop
              onFiles={handleUpload}
              accept={acceptAttr(IMAGE_EXTS)}
              multiple={false}
              compact
              title={uploadName ? 'Replace signature image' : 'Drop a signature image'}
              hint="PNG, JPG, or WebP. White backgrounds are removed automatically."
            />
          )}
          {uploadName && !uploadBusy ? (
            <p className="mt-1.5 text-[11px] text-fog/70">
              Using <span className="font-semibold text-mist/85">{uploadName}</span>. Light paper pixels were made transparent and edges trimmed.
            </p>
          ) : null}
          {uploadError ? (
            <p className="mt-2 rounded-[11px] border border-rose/20 bg-rose/[0.08] px-3 py-2 text-[11.5px] leading-relaxed text-[#ffc0ca]">{uploadError}</p>
          ) : null}
        </div>
      ) : null}

      {/* Ink color + clear */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
        {mode !== 'upload' ? (
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-fog/70">Ink</span>
            {PEN_COLORS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setColor(item.value)}
                aria-label={`${item.label} ink`}
                aria-pressed={color === item.value}
                className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-105 ${
                  color === item.value ? 'border-butter shadow-[0_0_0_3px_rgba(240,206,122,0.18)]' : 'border-white/20'
                }`}
                style={{ backgroundColor: item.value }}
              />
            ))}
          </div>
        ) : (
          <span className="text-[11px] text-fog/60">Uploaded signatures keep their original ink color.</span>
        )}
        <button type="button" onClick={clearAll} className="btn btn-ghost btn-sm min-h-[32px] px-2.5 text-[11.5px]">
          <RotateCcw size={12} />
          Clear signature
        </button>
      </div>
    </div>
  );
}
