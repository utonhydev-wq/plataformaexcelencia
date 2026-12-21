import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';
import { useAnimatedPresence } from '../../utils/motionConfig';

export interface RowActionItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  tone?: 'default' | 'accent' | 'danger';
  dividerBefore?: boolean;
}

interface MenuCoords {
  top: number;
  left: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

const MENU_WIDTH = 212;
const VIEWPORT_MARGIN = 10;
const TRIGGER_GAP = 6;

export function RowActionsMenu({
  label,
  isOpen,
  onToggle,
  onClose,
  items,
}: {
  label: string;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  items: RowActionItem[];
}) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const { shouldRender, isEntering } = useAnimatedPresence(isOpen, 180);

  const computeCoords = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = items.length * 40 + 20;
    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    const menuWidth = menuRef.current?.offsetWidth || MENU_WIDTH;
    const rawLeft = rect.right - menuWidth;
    const clampedLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rawLeft, window.innerWidth - menuWidth - VIEWPORT_MARGIN)
    );

    if (openUpward) {
      const menuHeight = menuRef.current?.offsetHeight || estimatedHeight;
      const top = Math.max(VIEWPORT_MARGIN, rect.top - menuHeight - TRIGGER_GAP);
      setCoords({
        top,
        left: clampedLeft,
        maxHeight: Math.max(120, spaceAbove - TRIGGER_GAP),
        placement: 'top',
      });
    } else {
      const top = rect.bottom + TRIGGER_GAP;
      setCoords({
        top,
        left: clampedLeft,
        maxHeight: Math.max(120, spaceBelow - TRIGGER_GAP),
        placement: 'bottom',
      });
    }
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    computeCoords();
    // Refine position once the portal menu has painted with its exact height
    const frame = window.requestAnimationFrame(computeCoords);
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, items.length]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        triggerRef.current?.focus();
      }
    };

    const handleScrollOrResize = () => {
      onClose();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, onClose]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border inline-flex items-center justify-center ui-press cursor-pointer shrink-0 ${
          isOpen
            ? 'border-[#241EA8]/40 dark:border-[#7C86FF]/40 bg-[#241EA8]/10 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#C7CEFF]'
            : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436]/80 hover:bg-slate-100 dark:hover:bg-[#232F46] hover:border-slate-300 dark:hover:border-white/[0.16] text-slate-600 dark:text-slate-300'
        }`}
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {shouldRender &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={label}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              maxHeight: `${coords.maxHeight}px`,
              transformOrigin: coords.placement === 'top' ? 'bottom right' : 'top right',
            }}
            className={`z-[80] w-[224px] overflow-y-auto overflow-x-hidden rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.12] shadow-2xl shadow-slate-900/15 dark:shadow-black/60 py-1.5 menu-pop ${
              isEntering
                ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                : coords.placement === 'top'
                  ? 'opacity-0 scale-[0.97] translate-y-1 pointer-events-none'
                  : 'opacity-0 scale-[0.97] -translate-y-1 pointer-events-none'
            }`}
          >
            {items.map((item) => (
              <React.Fragment key={item.id}>
                {item.dividerBefore && (
                  <div
                    role="separator"
                    className="my-1.5 border-t border-slate-200/80 dark:border-white/[0.08]"
                  />
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onClose();
                    item.onClick();
                  }}
                  className={`w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2.5 ui-press cursor-pointer ${
                    item.tone === 'danger'
                      ? 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                      : item.tone === 'accent'
                        ? 'text-[#241EA8] dark:text-[#A5B4FC] hover:bg-[#241EA8]/[0.08] dark:hover:bg-[#3B49DF]/20'
                        : 'text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </button>
              </React.Fragment>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
