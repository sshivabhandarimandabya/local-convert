import {
  Archive,
  Code2,
  FileText,
  FileType2,
  Film,
  Image as ImageIcon,
  Music2,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import { classifyName, type FileKind } from '../lib/files';

const STYLE: Record<FileKind, { icon: LucideIcon; color: string; bg: string }> = {
  image: { icon: ImageIcon, color: '#74dcc8', bg: 'rgba(111,214,194,0.13)' },
  pdf: { icon: FileText, color: '#ff9a78', bg: 'rgba(255,138,100,0.13)' },
  document: { icon: FileType2, color: '#b7abff', bg: 'rgba(169,155,255,0.13)' },
  spreadsheet: { icon: Table2, color: '#f0ce7a', bg: 'rgba(240,206,122,0.12)' },
  code: { icon: Code2, color: '#b7abff', bg: 'rgba(169,155,255,0.13)' },
  audio: { icon: Music2, color: '#ff9a78', bg: 'rgba(255,138,100,0.13)' },
  video: { icon: Film, color: '#74dcc8', bg: 'rgba(111,214,194,0.13)' },
  archive: { icon: Archive, color: '#c2d2cc', bg: 'rgba(200,220,212,0.1)' },
  other: { icon: FileText, color: '#9fb2ac', bg: 'rgba(200,220,212,0.08)' },
};

export function fileKindStyle(kind: FileKind) {
  return STYLE[kind];
}

export function FileGlyph({
  name,
  size = 'md',
  className = '',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const kind = classifyName(name);
  const style = STYLE[kind];
  const Icon = style.icon;
  const dims = size === 'sm' ? 'h-8 w-8 rounded-[10px]' : size === 'lg' ? 'h-12 w-12 rounded-[15px]' : 'h-10 w-10 rounded-xl';
  const iconSize = size === 'sm' ? 15 : size === 'lg' ? 22 : 18;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border border-white/[0.07] ${dims} ${className}`}
      style={{ color: style.color, background: style.bg }}
      aria-hidden="true"
    >
      <Icon size={iconSize} strokeWidth={1.8} />
    </span>
  );
}
