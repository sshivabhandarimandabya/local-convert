import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
import { useToastStore } from '../store/useToastStore';

export function Toasts() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex flex-col items-center gap-2 px-4 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:items-end lg:px-0"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon = toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? CircleAlert : Info;
        return (
          <div
            key={toast.id}
            className={`glass animate-pop-in pointer-events-auto flex max-w-md items-start gap-2.5 rounded-2xl px-3.5 py-3 pr-2.5 text-[12.5px] leading-snug shadow-2xl ${
              toast.tone === 'error' ? 'border-rose/25' : toast.tone === 'success' ? 'border-aqua/25' : ''
            }`}
          >
            <Icon
              size={16}
              className={`mt-0.5 shrink-0 ${
                toast.tone === 'error' ? 'text-rose' : toast.tone === 'success' ? 'text-aqua' : 'text-butter'
              }`}
            />
            <span className="text-mist/95">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="icon-btn h-6 w-6 shrink-0 rounded-md"
              aria-label="Dismiss message"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
