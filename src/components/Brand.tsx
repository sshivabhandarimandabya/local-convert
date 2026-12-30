import { useId } from 'react';

export function BrandMark({ size = 38, className = '' }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-a`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#ffab84" />
          <stop offset="1" stopColor="#ff7e55" />
        </linearGradient>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fbf4e6" />
          <stop offset="1" stopColor="#e9dfcb" />
        </linearGradient>
        <linearGradient id={`${id}-c`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#9cead7" />
          <stop offset="1" stopColor="#58c7b2" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0b1d1a" />
      <circle cx="56" cy="8" r="24" fill="#17423b" opacity="0.65" />
      <g transform="rotate(-11 32 32)">
        <rect x="11" y="9" width="24" height="33" rx="5" fill={`url(#${id}-a)`} />
        <rect x="21" y="13" width="26" height="37" rx="5.5" fill={`url(#${id}-b)`} />
        <rect x="27" y="21" width="24" height="31" rx="5" fill={`url(#${id}-c)`} />
        <path
          d="M33 37h12m0 0-4.5-4.5M45 37l-4.5 4.5"
          fill="none"
          stroke="#07110f"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <circle cx="51" cy="13" r="2.6" fill="#f4d27c" />
    </svg>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <BrandMark size={compact ? 32 : 38} className="shrink-0 drop-shadow-[0_8px_18px_rgba(0,0,0,0.35)]" />
      <span className="flex min-w-0 flex-col leading-none">
        <span className={`font-display font-semibold tracking-[-0.03em] text-mist ${compact ? 'text-[17px]' : 'text-[19px]'}`}>
          LocalConvert
        </span>
        <span className="mt-1 text-[10.5px] font-semibold tracking-[0.14em] text-fog/80">STUDIO</span>
      </span>
    </span>
  );
}
