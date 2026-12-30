import { useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from 'react';
import { ArrowUp, FolderOpen, ShieldCheck } from 'lucide-react';

const ORBIT_TAGS = [
  { label: 'DOCX', className: 'left-[4%] top-[20%]', color: '#b7abff', delay: '0s', tilt: '-7deg' },
  { label: 'PDF', className: 'right-[5%] top-[12%]', color: '#ff9a78', delay: '-2.2s', tilt: '6deg' },
  { label: 'CSV', className: 'right-[1%] bottom-[22%]', color: '#f0ce7a', delay: '-4.1s', tilt: '-4deg' },
  { label: 'MP3', className: 'left-[7%] bottom-[13%]', color: '#74dcc8', delay: '-1.2s', tilt: '5deg' },
  { label: 'ZIP', className: 'left-[29%] top-[3%]', color: '#c2d2cc', delay: '-3.2s', tilt: '3deg' },
];

interface DropOrbitProps {
  onFiles: (files: File[]) => void;
}

/**
 * The dashboard's main drop target: a frosted "conversion lens" with format tags
 * resting on slow orbits. Clicking or dropping anywhere in the orbit adds files.
 */
export function DropOrbit({ onFiles }: DropOrbitProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  const openPicker = () => inputRef.current?.click();

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length) onFiles(files);
  };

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
      aria-label="Drop files here to get a studio suggestion, or press Enter to browse"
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
      onDrop={onDrop}
      className="group relative mx-auto aspect-square w-full max-w-[440px] cursor-pointer select-none outline-none"
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length) onFiles(files);
          event.target.value = '';
        }}
      />

      {/* Soft optical glow */}
      <div
        className={`pointer-events-none absolute inset-[14%] rounded-full blur-3xl transition-all duration-500 ${
          dragging ? 'scale-110 opacity-90' : 'opacity-55 group-hover:opacity-80'
        }`}
        style={{
          background:
            'radial-gradient(circle at 36% 30%, rgba(255,138,100,0.5), transparent 56%), radial-gradient(circle at 68% 70%, rgba(111,214,194,0.36), transparent 58%)',
        }}
      />

      {/* Orbit rings */}
      <div className="pointer-events-none absolute inset-[3%] rounded-full border border-white/[0.07]" />
      <div className="animate-spin-slow pointer-events-none absolute inset-[3%] rounded-full">
        <span className="absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-butter shadow-[0_0_14px_rgba(240,206,122,0.85)]" />
        <span className="absolute bottom-[8%] right-[8%] h-1.5 w-1.5 rounded-full bg-coral/90" />
      </div>
      <div className="pointer-events-none absolute inset-[10%] rounded-full border border-dashed border-white/[0.11]" />
      <div className="animate-spin-reverse pointer-events-none absolute inset-[10%] rounded-full">
        <span className="absolute left-[9%] top-[22%] h-1.5 w-1.5 rounded-full bg-aqua shadow-[0_0_12px_rgba(111,214,194,0.8)]" />
        <span className="absolute bottom-0 left-1/2 h-1.5 w-1.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-iris/90" />
      </div>
      <div className="pointer-events-none absolute inset-[19%] rounded-full border border-white/[0.09] bg-white/[0.018]" />

      {/* Floating format tags */}
      {ORBIT_TAGS.map((tag) => (
        <span
          key={tag.label}
          className={`animate-float glass-soft pointer-events-none absolute z-10 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10.5px] font-bold tracking-[0.03em] shadow-lg ${tag.className}`}
          style={
            {
              color: tag.color,
              animationDelay: tag.delay,
              '--tilt': tag.tilt,
              borderColor: `${tag.color}2e`,
              background: `linear-gradient(150deg, ${tag.color}1c, rgba(7,17,15,0.72))`,
            } as CSSProperties
          }
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tag.color }} />
          {tag.label}
        </span>
      ))}

      {/* Central lens */}
      <div
        className={`absolute inset-[21%] z-20 flex flex-col items-center justify-center rounded-[38%] border text-center transition-all duration-300 ${
          dragging
            ? 'scale-[1.035] border-coral/60 bg-[#122b27]/90 shadow-[0_0_0_8px_rgba(255,138,100,0.1),0_34px_70px_-30px_rgba(255,138,100,0.65)]'
            : 'glass border-white/[0.14] group-hover:scale-[1.015] group-hover:border-white/[0.24]'
        }`}
        style={{ borderRadius: '42%' }}
      >
        <div
          className={`flex h-12 w-12 items-center justify-center rounded-[17px] border transition-all duration-300 ${
            dragging
              ? 'rotate-6 border-coral/40 bg-coral text-[#27120a]'
              : 'border-white/[0.13] bg-white/[0.07] text-mist shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] group-hover:-translate-y-1 group-hover:bg-coral group-hover:text-[#27120a]'
          }`}
        >
          {dragging ? <ArrowUp size={21} /> : <FolderOpen size={21} strokeWidth={1.8} />}
        </div>
        <p className="mt-3.5 px-4 font-display text-[19px] font-medium leading-tight tracking-[-0.025em] text-mist sm:text-[21px]">
          {dragging ? 'Let it go' : 'Drop anything'}
        </p>
        <p className="mt-1.5 max-w-[170px] text-[11.5px] leading-relaxed text-fog/80 sm:max-w-[190px] sm:text-[12px]">
          {dragging ? 'We will pick the right studio for each file.' : 'One file or a whole folder’s worth. Click to browse.'}
        </p>
        <span className="mt-3.5 inline-flex items-center gap-1.5 rounded-full border border-aqua/20 bg-aqua/[0.07] px-2.5 py-1 text-[10px] font-semibold text-[#9fe4d4]">
          <ShieldCheck size={11} />
          Never leaves this tab
        </span>
      </div>

      {/* Small corner ticks for an instrument feel */}
      <span className="pointer-events-none absolute left-[46%] top-[1%] h-2 w-px bg-white/20" />
      <span className="pointer-events-none absolute bottom-[1%] left-[54%] h-2 w-px bg-white/20" />
      <span className="pointer-events-none absolute left-[1%] top-[52%] h-px w-2 bg-white/20" />
      <span className="pointer-events-none absolute right-[1%] top-[46%] h-px w-2 bg-white/20" />
    </div>
  );
}
