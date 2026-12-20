import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { getModalExitDurationMs, useAnimatedPresence } from '../../utils/motionConfig';

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  widthClass = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
}) {
  const { shouldRender, isEntering } = useAnimatedPresence(open, getModalExitDurationMs);
  const [isAnimating, setIsAnimating] = useState(false);

  useEffect(() => {
    if (!shouldRender) {
      setIsAnimating(false);
      return;
    }
    setIsAnimating(true);
    const timer = window.setTimeout(() => setIsAnimating(false), 180);
    return () => window.clearTimeout(timer);
  }, [open, shouldRender]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!shouldRender) return null;

  const panelState = open ? (isEntering ? 'open' : 'entering') : 'closing';

  const drawerContent = (
    <div
      className={`fixed inset-0 z-[60] flex items-end sm:items-stretch justify-end no-print ${
        open ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        data-state={panelState}
        className={`fixed inset-0 bg-slate-950/75 backdrop-fade ${
          open ? 'pointer-events-auto' : 'pointer-events-none'
        } ${isAnimating ? 'gpu-animating' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        data-state={panelState}
        className={`relative z-10 w-full ${widthClass} bg-white dark:bg-[#111827] border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-white/[0.08] rounded-t-2xl sm:rounded-none shadow-2xl flex flex-col max-h-[90dvh] sm:max-h-[100dvh] sm:h-[100dvh] sm:pt-[env(safe-area-inset-top)] sm:origin-right modal-sheet-panel ${
          open ? 'pointer-events-auto' : 'pointer-events-none'
        } ${isAnimating ? 'gpu-animating' : ''}`}
      >
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1B2436] ui-press cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain modal-scroll px-4 sm:px-6 py-5 space-y-5">
          {children}
        </div>

        {footer && (
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#090E1A]/75 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(drawerContent, document.body) : drawerContent;
}
