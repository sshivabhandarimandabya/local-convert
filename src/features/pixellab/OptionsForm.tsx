import { useEffect, useMemo, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { FileDrop } from '../../components/FileDrop';
import { formatBytes, IMAGE_EXTS, acceptAttr } from '../../lib/files';
import type { FieldDef, ToolOptions } from '../../lib/toolTypes';

interface OptionsFormProps {
  fields: FieldDef[];
  options: ToolOptions;
  onChange: (key: string, value: unknown) => void;
}

function HelpText({ text }: { text?: string }) {
  if (!text) return null;
  return <p className="mt-1.5 text-[11px] leading-relaxed text-fog/65">{text}</p>;
}

function WatermarkImageField({
  label,
  help,
  file,
  onChange,
}: {
  label: string;
  help?: string;
  file: File | null;
  onChange: (file: File | null) => void;
}) {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  if (file && url) {
    return (
      <div>
        <span className="mb-1.5 block text-[12px] font-semibold text-mist/85">{label}</span>
        <div className="flex items-center gap-3 rounded-[14px] border border-butter/25 bg-butter/[0.05] p-2.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-white/10 bg-[repeating-conic-gradient(#1b2d2a_0%_25%,#12211f_0%_50%)] bg-[length:12px_12px]">
            <img src={url} alt="Watermark preview" className="max-h-full max-w-full object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold text-mist">{file.name}</p>
            <p className="mt-0.5 text-[10.5px] text-fog/65">{formatBytes(file.size)}</p>
          </div>
          <button type="button" onClick={() => onChange(null)} className="icon-btn h-8 w-8 rounded-lg" aria-label="Remove watermark image">
            <X size={14} />
          </button>
        </div>
        <div className="mt-2">
          <FileDrop
            onFiles={(files) => onChange(files[0] ?? null)}
            accept={acceptAttr(IMAGE_EXTS)}
            multiple={false}
            compact
            title="Replace watermark image"
            hint="PNG, JPG, or WebP"
          />
        </div>
        <HelpText text={help} />
      </div>
    );
  }

  return (
    <div>
      <span className="mb-1.5 block text-[12px] font-semibold text-mist/85">{label}</span>
      <FileDrop
        onFiles={(files) => onChange(files[0] ?? null)}
        accept={acceptAttr(IMAGE_EXTS)}
        multiple={false}
        compact
        title="Choose a watermark image"
        hint="PNG with transparency works best"
      />
      <HelpText text={help} />
    </div>
  );
}

export function OptionsForm({ fields, options, onChange }: OptionsFormProps) {
  const visibleFields = fields.filter((field) => !field.showIf || field.showIf(options));

  return (
    <div className="space-y-4">
      {visibleFields.map((field, index) => {
        const value = options[field.key];
        const domId = `pixellab-field-${field.key}-${index}`;

        if (field.type === 'select') {
          return (
            <div key={domId}>
              <label htmlFor={domId} className="mb-1.5 block text-[12px] font-semibold text-mist/85">
                {field.label}
              </label>
              <select
                id={domId}
                className="field"
                value={String(value ?? field.default)}
                onChange={(event) => onChange(field.key, event.target.value)}
              >
                {field.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <HelpText text={field.help} />
            </div>
          );
        }

        if (field.type === 'segmented') {
          const count = field.options.length;
          const cols = count <= 2 ? 'grid-cols-2' : count === 3 ? 'grid-cols-3' : count === 4 ? 'grid-cols-4' : 'grid-cols-3';
          return (
            <div key={domId}>
              <span className="mb-1.5 block text-[12px] font-semibold text-mist/85">{field.label}</span>
              <div className={`grid gap-1.5 ${cols}`} role="group" aria-label={field.label}>
                {field.options.map((option) => {
                  const active = String(value ?? field.default) === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange(field.key, option.value)}
                      className={`min-w-0 truncate rounded-[11px] border px-2 py-2 text-[11.5px] font-semibold transition-all duration-150 ${
                        active
                          ? 'border-butter/55 bg-butter/[0.13] text-mist shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                          : 'border-white/[0.08] bg-white/[0.025] text-fog hover:border-white/[0.18] hover:text-mist'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <HelpText text={field.help} />
            </div>
          );
        }

        if (field.type === 'number') {
          return (
            <div key={domId}>
              <label htmlFor={domId} className="mb-1.5 block text-[12px] font-semibold text-mist/85">
                {field.label}
              </label>
              <div className="relative">
                <input
                  id={domId}
                  type="number"
                  className={`field font-mono text-[12.5px] ${field.suffix ? 'pr-10' : ''}`}
                  min={field.min}
                  max={field.max}
                  step={field.step ?? 1}
                  value={value ?? field.default}
                  onChange={(event) => onChange(field.key, event.target.value === '' ? 0 : Number(event.target.value))}
                />
                {field.suffix ? (
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-fog/60">
                    {field.suffix}
                  </span>
                ) : null}
              </div>
              <HelpText text={field.help} />
            </div>
          );
        }

        if (field.type === 'slider') {
          const num = Number(value ?? field.default);
          const suffix =
            field.format === 'percent' ? '%' : field.format === 'px' ? 'px' : field.format === 'deg' ? '°' : '';
          const fill = `${Math.max(0, Math.min(100, ((num - field.min) / (field.max - field.min)) * 100))}%`;
          return (
            <div key={domId}>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <label htmlFor={domId} className="text-[12px] font-semibold text-mist/85">
                  {field.label}
                </label>
                <span className="rounded-md border border-white/[0.08] bg-black/20 px-1.5 py-0.5 font-mono text-[10.5px] text-fog">
                  {num}
                  {suffix}
                </span>
              </div>
              <input
                id={domId}
                type="range"
                min={field.min}
                max={field.max}
                step={field.step ?? 1}
                value={num}
                onChange={(event) => onChange(field.key, Number(event.target.value))}
                style={{ ['--range-fill' as string]: fill, ['--accent' as string]: '#f0ce7a' }}
              />
              <HelpText text={field.help} />
            </div>
          );
        }

        if (field.type === 'toggle') {
          const checked = Boolean(value ?? field.default);
          return (
            <div key={domId}>
              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-[13px] border border-white/[0.07] bg-white/[0.022] px-3 py-2.5">
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-semibold text-mist/90">{field.label}</span>
                  {field.help ? <span className="mt-0.5 block text-[10.5px] leading-snug text-fog/70">{field.help}</span> : null}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={field.label}
                  onClick={() => onChange(field.key, !checked)}
                  className={`relative mt-0.5 h-[22px] w-[38px] shrink-0 rounded-full border transition-colors ${
                    checked ? 'border-butter/60 bg-butter' : 'border-white/15 bg-white/[0.07]'
                  }`}
                >
                  <span
                    className={`absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-white shadow transition-all ${
                      checked ? 'left-[18px]' : 'left-[3px]'
                    }`}
                  />
                </button>
              </label>
            </div>
          );
        }

        if (field.type === 'text') {
          return (
            <div key={domId}>
              <label htmlFor={domId} className="mb-1.5 block text-[12px] font-semibold text-mist/85">
                {field.label}
              </label>
              <input
                id={domId}
                type="text"
                className="field"
                placeholder={field.placeholder}
                value={String(value ?? field.default ?? '')}
                onChange={(event) => onChange(field.key, event.target.value)}
              />
              <HelpText text={field.help} />
            </div>
          );
        }

        if (field.type === 'color') {
          const color = String(value ?? field.default ?? '#ffffff');
          const validHex = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#ffffff';
          return (
            <div key={domId}>
              <label htmlFor={domId} className="mb-1.5 block text-[12px] font-semibold text-mist/85">
                {field.label}
              </label>
              <div className="flex items-center gap-2.5">
                <input
                  type="color"
                  aria-label={`${field.label} picker`}
                  value={validHex}
                  onChange={(event) => onChange(field.key, event.target.value)}
                />
                <input
                  id={domId}
                  type="text"
                  className="field flex-1 font-mono text-[12px] uppercase"
                  value={color}
                  maxLength={7}
                  onChange={(event) => onChange(field.key, event.target.value)}
                />
              </div>
              <HelpText text={field.help} />
            </div>
          );
        }

        if (field.type === 'anchor') {
          const anchor = (Array.isArray(value) ? value : field.default) as [number, number];
          const colOf = (x: number) => (x <= 0.33 ? 0 : x >= 0.67 ? 2 : 1);
          const rowOf = (y: number) => (y <= 0.33 ? 0 : y >= 0.67 ? 2 : 1);
          const activeCol = colOf(anchor[0]);
          const activeRow = rowOf(anchor[1]);
          return (
            <div key={domId}>
              <span className="mb-1.5 block text-[12px] font-semibold text-mist/85">{field.label}</span>
              <div className="flex items-center gap-3.5">
                <div className="grid w-[132px] shrink-0 grid-cols-3 gap-1 rounded-[13px] border border-white/[0.09] bg-black/20 p-1.5" role="group" aria-label={field.label}>
                  {[0, 1, 2].map((row) =>
                    [0, 1, 2].map((col) => {
                      const active = row === activeRow && col === activeCol;
                      const x = col === 0 ? 0 : col === 1 ? 0.5 : 1;
                      const y = row === 0 ? 0 : row === 1 ? 0.5 : 1;
                      return (
                        <button
                          key={`${row}-${col}`}
                          type="button"
                          aria-label={`Anchor ${col + 1}, ${row + 1}`}
                          aria-pressed={active}
                          onClick={() => onChange(field.key, [x, y])}
                          className={`flex aspect-[4/3] items-center justify-center rounded-[8px] border transition-colors ${
                            active ? 'border-butter/60 bg-butter/[0.16]' : 'border-white/[0.06] bg-white/[0.025] hover:bg-white/[0.07]'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-butter' : 'bg-white/20'}`} />
                        </button>
                      );
                    }),
                  )}
                </div>
                <p className="text-[11px] leading-relaxed text-fog/70">{field.help}</p>
              </div>
            </div>
          );
        }

        if (field.type === 'file') {
          const file = value instanceof File ? value : null;
          return (
            <WatermarkImageField
              key={domId}
              label={field.label}
              help={field.help}
              file={file}
              onChange={(next) => onChange(field.key, next)}
            />
          );
        }

        return null;
      })}
    </div>
  );
}

/** Tiny status row used inside option cards for quick visual feedback. */
export function OptionHint({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-[12px] border border-butter/15 bg-butter/[0.045] px-3 py-2.5 text-[11.5px] leading-relaxed text-fog/80">
      <Check size={13} className="mt-0.5 shrink-0 text-butter" />
      <span>{children}</span>
    </div>
  );
}

