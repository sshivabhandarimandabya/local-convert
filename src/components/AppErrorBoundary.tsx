import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

/**
 * Last line of defence for render errors. Files never leave the tab, so the
 * recovery screen only offers a reload and a link to a fresh dashboard.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep the details local for developers; nothing is sent anywhere.
    console.error('LocalConvert Studio hit an unexpected error.', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="relative z-[1] grid min-h-dvh place-items-center px-5 py-10">
        <div className="glass w-full max-w-lg rounded-[26px] p-6 text-center sm:p-8" role="alert">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-coral/25 bg-coral/[0.09] text-coral">
            <AlertTriangle size={22} />
          </div>
          <p className="eyebrow justify-center">Something went wrong</p>
          <h1 className="mt-2 font-display text-[29px] font-medium tracking-[-0.035em] text-mist">
            This view stopped working.
          </h1>
          <p className="mx-auto mt-2.5 max-w-[46ch] text-[13px] leading-relaxed text-fog/80">
            Nothing was uploaded. Reload the app to open a fresh view. Files that exist only in this tab will be
            cleared when you reload, so save finished results before you continue.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              <RotateCcw size={15} />
              Reload the app
            </button>
            <a className="btn btn-soft" href="/">
              Open the dashboard
            </a>
          </div>
          <p className="mt-4 text-[11.5px] leading-relaxed text-fog/60">
            If a new version was installed in the background, a reload also picks up the latest files.
          </p>
        </div>
      </div>
    );
  }
}
