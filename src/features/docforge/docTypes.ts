import type { Grid } from '../../lib/spreadsheet';

export type FontId = 'manrope' | 'bricolage' | 'georgia' | 'courier';
export type TextAlign = 'left' | 'center' | 'right';
export type FontWeight = 400 | 500 | 600 | 700;

export const DOC_FONTS: { id: FontId; label: string; css: string; pdf: 'sans' | 'serif' | 'mono' }[] = [
  { id: 'manrope', label: 'Manrope', css: "'Manrope Variable', 'Manrope', 'Segoe UI', sans-serif", pdf: 'sans' },
  { id: 'bricolage', label: 'Bricolage', css: "'Bricolage Grotesque Variable', 'Bricolage Grotesque', 'Segoe UI', sans-serif", pdf: 'sans' },
  { id: 'georgia', label: 'Georgia', css: "Georgia, 'Times New Roman', serif", pdf: 'serif' },
  { id: 'courier', label: 'Courier', css: "'Courier New', Courier, monospace", pdf: 'mono' },
];

export function fontCss(id: FontId): string {
  return DOC_FONTS.find((font) => font.id === id)?.css ?? DOC_FONTS[0].css;
}

export function fontLabel(id: FontId): string {
  return DOC_FONTS.find((font) => font.id === id)?.label ?? 'Manrope';
}

export interface TextStyle {
  fontFamily: FontId;
  fontSize: number;
  color: string;
  align: TextAlign;
  fontWeight: FontWeight;
  lineHeight: number;
}

export const DEFAULT_TEXT_STYLE: TextStyle = {
  fontFamily: 'manrope',
  fontSize: 15,
  color: '#1a2421',
  align: 'left',
  fontWeight: 400,
  lineHeight: 1.55,
};

export interface TextBlock {
  id: string;
  type: 'text';
  html: string;
  x: number;
  y: number;
  w: number;
  style: TextStyle;
}

export interface ImageBlock {
  id: string;
  type: 'image';
  src: string;
  alt?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type DocBlock = TextBlock | ImageBlock;

export interface HighlightAnnotation {
  id: string;
  type: 'highlight';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  opacity: number;
}

export interface DrawAnnotation {
  id: string;
  type: 'draw';
  points: [number, number][];
  color: string;
  width: number;
}

export interface NoteAnnotation {
  id: string;
  type: 'note';
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
}

export type DocAnnotation = HighlightAnnotation | DrawAnnotation | NoteAnnotation;

export interface DocPage {
  id: string;
  width: number;
  height: number;
  /** Original page height before editable content made the page grow. */
  baseHeight?: number;
  blocks: DocBlock[];
  annotations: DocAnnotation[];
  /** Rendered original page for PDF "annotate original" mode. */
  sourceImage?: string;
}

export type DocSourceKind = 'pdf' | 'docx' | 'markdown' | 'html' | 'text' | 'image' | 'spreadsheet';
export type PdfEditMode = 'edit' | 'annotate';

export interface DocModel {
  sourceKind: DocSourceKind;
  sourceName: string;
  pages: DocPage[];
  pdfBytes?: Uint8Array;
  pdfMode?: PdfEditMode;
  spreadsheet?: { rows: Grid; sheetName: string };
}

export const PAGE_WIDTH = 720;
export const FLOW_PAGE_HEIGHT = 960;
export const FLOW_MARGIN = 64;
export const PX_TO_PT = 0.75;

export const HIGHLIGHT_COLORS = [
  { value: '#ffe066', label: 'Sun' },
  { value: '#9be7c4', label: 'Mint' },
  { value: '#ffb3c1', label: 'Pink' },
  { value: '#b9c8ff', label: 'Sky' },
];

export const NOTE_COLORS = [
  { value: '#f6dc84', label: 'Yellow' },
  { value: '#ffc2a8', label: 'Peach' },
  { value: '#bfe9d5', label: 'Mint' },
  { value: '#d5c9ff', label: 'Lilac' },
];

export const PEN_COLORS = ['#d34f3f', '#1e4f91', '#15806c', '#2b2f3a'];

export function clonePages(pages: DocPage[]): DocPage[] {
  return pages.map((page) => ({
    ...page,
    blocks: page.blocks.map((block) => ({
      ...block,
      ...(block.type === 'text' ? { style: { ...block.style } } : {}),
    })) as DocBlock[],
    annotations: page.annotations.map((annotation) => ({
      ...annotation,
      ...(annotation.type === 'draw' ? { points: annotation.points.map((p) => [p[0], p[1]] as [number, number]) } : {}),
    })) as DocAnnotation[],
  }));
}

export function blockBottom(block: DocBlock): number {
  if (block.type === 'image') return block.y + block.h;
  // Text block heights are synced into the page; fall back to a generous estimate.
  return block.y + 24;
}

export function pageContentBottom(page: DocPage): number {
  let bottom = 0;
  for (const block of page.blocks) {
    if (block.type === 'image') bottom = Math.max(bottom, block.y + block.h);
    else bottom = Math.max(bottom, block.y + ((block as TextBlock & { _h?: number })._h ?? 0));
  }
  for (const annotation of page.annotations) {
    if (annotation.type === 'highlight' || annotation.type === 'note') bottom = Math.max(bottom, annotation.y + annotation.h);
    if (annotation.type === 'draw') for (const point of annotation.points) bottom = Math.max(bottom, point[1]);
  }
  return bottom;
}
