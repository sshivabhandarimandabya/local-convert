import { useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { FolderOpen, Upload } from 'lucide-react';

interface FileDropProps {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  title?: string;
  hint?: string;
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}

export function FileDrop({
  onFiles,
  accept,
  multiple = true,
  title = 'Drop files here',
  hint = 'or click to browse your device',
  compact = false,
  className = '',
  children,
}: FileDropProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length) onFiles(files);
  };

  const openPicker = () => inputRef.current?.click();
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker();
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${title}. ${hint}`}
      onClick={openPicker}
      onKeyDown={onKeyDown}
      onDragEnter={(event) => {
        event.preventDefault();
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        depth.current -= 1;
        if (depth.current <= 0) {
          depth.current = 0;
          setDragging(false);
        }
      }}
      onDrop={handleDrop}
      className={`group relative cursor-pointer overflow-hidden rounded-[22px] border border-dashed transition-all duration-200 ${
        dragging
          ? 'border-coral bg-coral/[0.09] shadow-[0_0_0_4px_rgba(255,138,100,0.12),0_24px_50px_-28px_rgba(255,138,100,0.5)]'
          : 'border-white/[0.16] bg-white/[0.025] hover:border-white/[0.28] hover:bg-white/[0.045]'
      } ${compact ? 'px-4 py-4' : 'px-5 py-7 sm:px-7 sm:py-9'} ${className}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length) onFiles(files);
          event.target.value = '';
        }}
      />
      {children ?? (
        <div className={`flex ${compact ? 'items-center gap-3.5 text-left' : 'flex-col items-center gap-3 text-center'}`}>
          <span
            className={`inline-flex shrink-0 items-center justify-center rounded-2xl border transition-transform duration-200 ${
              dragging
                ? 'scale-105 border-coral/40 bg-coral/20 text-coral'
                : 'border-white/[0.1] bg-white/[0.055] text-mist group-hover:-translate-y-0.5 group-hover:border-white/[0.2]'
            } ${compact ? 'h-10 w-10 rounded-xl' : 'h-12 w-12'}`}
          >
            {dragging ? <Upload size={compact ? 17 : 20} /> : <FolderOpen size={compact ? 17 : 20} />}
          </span>
          <div className={compact ? 'min-w-0 text-left' : 'text-center'}>
            <p className={`font-display font-medium tracking-[-0.015em] text-mist ${compact ? 'text-[14px]' : 'text-[16px]'}`}>
              {dragging ? 'Release to add' : title}
            </p>
            <p className={`mt-0.5 text-fog/85 ${compact ? 'text-[12px]' : 'text-[12.5px]'}`}>{hint}</p>
          </div>
        </div>
      )}
    </div>
  );
}
