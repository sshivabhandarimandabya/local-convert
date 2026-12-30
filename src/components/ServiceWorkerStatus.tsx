import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useToastStore } from '../store/useToastStore';

/**
 * Registers the service worker and owns every update-related notice.
 * Updates wait for the user, so open documents are never swapped out
 * underneath active edits or running jobs.
 */
export function ServiceWorkerStatus() {
  const pushToast = useToastStore((s) => s.push);
  const [updating, setUpdating] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastCheckRef = useRef(Date.now());
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_scriptUrl, registration) {
      registrationRef.current = registration ?? null;
    },
  });

  useEffect(() => {
    if (!offlineReady) return;
    pushToast('LocalConvert Studio is ready to work offline.', 'success');
    setOfflineReady(false);
  }, [offlineReady, pushToast, setOfflineReady]);

  // Long-lived tabs check for a new build when they become visible again,
  // at most once every 15 minutes, and hourly while they stay open.
  useEffect(() => {
    const checkForUpdate = () => {
      if (document.visibilityState !== 'visible' || !registrationRef.current) return;
      const now = Date.now();
      if (now - lastCheckRef.current < 15 * 60 * 1000) return;
      lastCheckRef.current = now;
      void registrationRef.current.update().catch(() => undefined);
    };
    const timer = window.setInterval(checkForUpdate, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', checkForUpdate);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkForUpdate);
    };
  }, []);

  if (!needRefresh) return null;

  const reload = async () => {
    if (updating) return;
    setUpdating(true);
    try {
      await updateServiceWorker();
    } catch {
      setUpdating(false);
      pushToast('The update could not start. Reload the page to try again.', 'error');
    }
  };

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        A new version of LocalConvert Studio is ready. Reloading clears files that exist only in this tab.
      </p>
      <div
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[75] flex justify-center px-4 lg:bottom-6 lg:right-6 lg:left-auto lg:justify-end lg:px-0"
        role="region"
        aria-label="Update available"
      >
        <div className="glass pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border-butter/25 px-3.5 py-2.5 pr-2 text-[12.5px] shadow-2xl">
          <RefreshCw size={15} className={`shrink-0 text-butter ${updating ? 'animate-spin' : ''}`} />
          <span className="min-w-0 flex-1 leading-snug">
            <span className="block font-semibold text-mist/95">A new version is ready.</span>
            <span className="mt-0.5 block text-[11.5px] leading-snug text-fog/75">
              Reloading clears files that exist only in this tab.
            </span>
          </span>
          <button
            type="button"
            onClick={reload}
            disabled={updating}
            className="btn btn-primary btn-sm min-h-[32px] shrink-0 px-3 text-[11.5px]"
          >
            {updating ? 'Reloading…' : 'Reload'}
          </button>
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            disabled={updating}
            className="icon-btn h-7 w-7 shrink-0 rounded-lg"
            aria-label="Dismiss update notice"
          >
            <X size={13} />
          </button>
        </div>
      </div>
    </>
  );
}
