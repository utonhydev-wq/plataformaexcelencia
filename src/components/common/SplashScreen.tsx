import React, { useEffect, useState } from 'react';
import { BrandLogo } from './BrandMark';

const MIN_SPLASH_MS = 1500;
const MAX_SPLASH_MS = 2000;
const FADE_OUT_MS = 300;

export function SplashScreen({ authChecked }: { authChecked: boolean }) {
  const [minElapsed, setMinElapsed] = useState(false);
  const [maxElapsed, setMaxElapsed] = useState(false);
  const [fading, setFading] = useState(false);
  const [unmounted, setUnmounted] = useState(false);

  useEffect(() => {
    const minTimer = window.setTimeout(() => setMinElapsed(true), MIN_SPLASH_MS);
    const maxTimer = window.setTimeout(() => setMaxElapsed(true), MAX_SPLASH_MS);
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    if (fading) return;
    const readyToDismiss = (minElapsed && authChecked) || maxElapsed;
    if (readyToDismiss) {
      setFading(true);
    }
  }, [minElapsed, maxElapsed, authChecked, fading]);

  useEffect(() => {
    if (!fading) return;
    const unmountTimer = window.setTimeout(() => setUnmounted(true), FADE_OUT_MS);
    return () => window.clearTimeout(unmountTimer);
  }, [fading]);

  if (unmounted) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Carregando Portal Plataforma Excelência"
      className={`fixed inset-0 z-[100] min-h-[100dvh] flex flex-col items-center justify-center gap-4 px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] bg-[#F8FAFC] dark:bg-[#090E1A] transition-opacity duration-300 ease-out no-print ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden dark:block bg-[radial-gradient(circle_at_center,rgba(36,30,168,0.16)_0%,rgba(9,14,26,0)_58%)]"
      />
      <div className="relative flex flex-col items-center justify-center gap-4 splash-enter">
        <BrandLogo size="splash" />
        <p className="text-sm font-medium text-slate-400 dark:text-slate-400 tracking-tight text-center">
          Carregando Portal Plataforma Excelência...
        </p>
      </div>
    </div>
  );
}
