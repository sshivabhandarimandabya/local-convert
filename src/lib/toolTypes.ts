import type { LucideIcon } from 'lucide-react';
import type { OutputFile } from '../types';

export type ToolCategory = 'Organize' | 'Optimize' | 'Convert' | 'Edit';
export type ToolAccept = 'pdf' | 'image';
export type ToolOptions = Record<string, any>;

export type FieldDef =
  | {
      type: 'select';
      key: string;
      label: string;
      options: { value: string; label: string }[];
      default: string;
      help?: string;
      showIf?: (o: ToolOptions) => boolean;
    }
  | {
      type: 'segmented';
      key: string;
      label: string;
      options: { value: string; label: string }[];
      default: string;
      help?: string;
      showIf?: (o: ToolOptions) => boolean;
    }
  | {
      type: 'number';
      key: string;
      label: string;
      min?: number;
      max?: number;
      step?: number;
      default: number;
      suffix?: string;
      help?: string;
      showIf?: (o: ToolOptions) => boolean;
    }
  | {
      type: 'slider';
      key: string;
      label: string;
      min: number;
      max: number;
      step?: number;
      default: number;
      format?: 'percent' | 'px' | 'deg' | 'plain';
      help?: string;
      showIf?: (o: ToolOptions) => boolean;
    }
  | {
      type: 'toggle';
      key: string;
      label: string;
      default: boolean;
      help?: string;
      showIf?: (o: ToolOptions) => boolean;
    }
  | {
      type: 'text';
      key: string;
      label: string;
      default: string;
      placeholder?: string;
      help?: string;
      showIf?: (o: ToolOptions) => boolean;
    }
  | {
      type: 'anchor';
      key: string;
      label: string;
      default: [number, number];
      help?: string;
      showIf?: (o: ToolOptions) => boolean;
    }
  | {
      type: 'file';
      key: string;
      label: string;
      help?: string;
      showIf?: (o: ToolOptions) => boolean;
    }
  | {
      type: 'color';
      key: string;
      label: string;
      default: string;
      help?: string;
      showIf?: (o: ToolOptions) => boolean;
    };

export interface ToolRunContext {
  files: File[];
  file: File;
  options: ToolOptions;
  report: (pct: number) => void;
}

export interface ToolDef {
  id: string;
  name: string;
  blurb: string;
  category: ToolCategory;
  accepts: ToolAccept[];
  icon: LucideIcon;
  /** Whether more than one file can be loaded. */
  multi: boolean;
  /** perFile: one job per file. single: one job for the whole set. */
  batchMode: 'perFile' | 'single';
  engine: 'pdf' | 'image' | 'hybrid';
  fields?: FieldDef[];
  defaults?: ToolOptions;
  run: (ctx: ToolRunContext) => Promise<OutputFile>;
  tip?: string;
}

export function defaultFieldValue(field: FieldDef): unknown {
  if (field.type === 'toggle') return field.default;
  if (field.type === 'anchor') return [...field.default];
  if (field.type === 'file') return null;
  return field.default;
}

export function initialToolOptions(tool: ToolDef): ToolOptions {
  const opts: ToolOptions = {};
  for (const field of tool.fields ?? []) {
    // The first matching field for a key wins; later fields may be conditional variants.
    if (!(field.key in opts)) opts[field.key] = defaultFieldValue(field);
  }
  return { ...opts, ...(tool.defaults ?? {}) };
}
