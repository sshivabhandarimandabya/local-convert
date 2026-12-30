import { lazy, Suspense, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { Dashboard } from './pages/Dashboard';

// Each studio loads on demand. The dashboard stays eager so the first screen
// paints from a small bundle; the offline precache still carries every chunk.
const MorphPage = lazy(() => import('./pages/MorphPage').then((module) => ({ default: module.MorphPage })));
const DocForgePage = lazy(() =>
  import('./features/docforge/DocForgePage').then((module) => ({ default: module.DocForgePage })),
);
const PixelLabPage = lazy(() => import('./pages/PixelLabPage').then((module) => ({ default: module.PixelLabPage })));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage').then((module) => ({ default: module.PrivacyPage })));

function PageLoader() {
  return (
    <div className="grid min-h-[55vh] place-items-center" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3 text-fog">
        <LoaderCircle size={22} className="animate-spin text-butter" />
        <span className="text-[12.5px] font-semibold">Opening studio…</span>
      </div>
    </div>
  );
}

function Deferred({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>;
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Dashboard />} />
        <Route
          path="/morph"
          element={
            <Deferred>
              <MorphPage />
            </Deferred>
          }
        />
        <Route
          path="/docforge"
          element={
            <Deferred>
              <DocForgePage />
            </Deferred>
          }
        />
        <Route
          path="/pixellab"
          element={
            <Deferred>
              <PixelLabPage />
            </Deferred>
          }
        />
        <Route
          path="/pixellab/:toolId"
          element={
            <Deferred>
              <PixelLabPage />
            </Deferred>
          }
        />
        <Route
          path="/privacy"
          element={
            <Deferred>
              <PrivacyPage />
            </Deferred>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
