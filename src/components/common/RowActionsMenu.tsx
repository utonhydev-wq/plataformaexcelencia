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
  placement: 'bottom' | 'top';
}

const MENU_WIDTH = 232;
const VIEWPORT_MARGIN = 12;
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
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const maxViewportMenuHeight = Math.max(120, viewportHeight - VIEWPORT_MARGIN * 2);

    const estimatedItemHeight = viewportWidth >= 640 ? 36 : 44;
    const estimatedHeight = Math.min(
      items.length * estimatedItemHeight + 24,
      maxViewportMenuHeight
    );
    const measuredHeight = menuRef.current
      ? Math.min(menuRef.current.scrollHeight, maxViewportMenuHeight)
      : estimatedHeight;

    const menuWidth = menuRef.current?.offsetWidth || MENU_WIDTH;
    const rawLeft = rect.right - menuWidth;
    const clampedLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rawLeft, viewportWidth - menuWidth - VIEWPORT_MARGIN)
    );

    const spaceBelow = viewportHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;

    const fitsBelow = rect.bottom + TRIGGER_GAP + measuredHeight <= viewportHeight - VIEWPORT_MARGIN;
    const fitsAbove = rect.top - TRIGGER_GAP - measuredHeight >= VIEWPORT_MARGIN;

    let placement: 'bottom' | 'top';
    let rawTop: number;

    if (fitsBelow) {
      placement = 'bottom';
      rawTop = rect.bottom + TRIGGER_GAP;
    } else if (fitsAbove) {
      placement = 'top';
      rawTop = rect.top - TRIGGER_GAP - measuredHeight;
    } else {
      placement = spaceAbove > spaceBelow ? 'top' : 'bottom';
      rawTop =
        placement === 'top'
          ? rect.top - TRIGGER_GAP - measuredHeight
          : rect.bottom + TRIGGER_GAP;
    }

    const maxTop = Math.max(VIEWPORT_MARGIN, viewportHeight - VIEWPORT_MARGIN - measuredHeight);
    const clampedTop = Math.max(VIEWPORT_MARGIN, Math.min(rawTop, maxTop));

    setCoords({
      top: clampedTop,
      left: clampedLeft,
      placement,
    });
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
        event.preventDefault();
        onClose();
        triggerRef.current?.focus();
        return;
      }

      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Home' ||
        event.key === 'End'
      ) {
        const menuEl = menuRef.current;
        if (!menuEl) return;
        const buttons = Array.from(
          menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
        );
        if (buttons.length === 0) return;

        event.preventDefault();
        const activeEl = document.activeElement as HTMLButtonElement | null;
        const currentIndex = activeEl ? buttons.indexOf(activeEl) : -1;

        let nextIndex = 0;
        if (event.key === 'ArrowDown') {
          nextIndex = currentIndex >= 0 ? (currentIndex + 1) % buttons.length : 0;
        } else if (event.key === 'ArrowUp') {
          nextIndex = currentIndex > 0 ? currentIndex - 1 : buttons.length - 1;
        } else if (event.key === 'Home') {
          nextIndex = 0;
        } else if (event.key === 'End') {
          nextIndex = buttons.length - 1;
        }

        const nextButton = buttons[nextIndex];
        nextButton.focus();
        nextButton.scrollIntoView({ block: 'nearest' });
      }
    };

    const handleScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) {
        return;
      }
      onClose();
    };

    const handleResize = () => {
      onClose();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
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
              transformOrigin: coords.placement === 'top' ? 'bottom right' : 'top right',
            }}
            className={`z-[80] w-[232px] max-h-[calc(100dvh-24px)] overflow-y-auto overflow-x-hidden rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.12] shadow-2xl shadow-slate-900/15 dark:shadow-black/60 py-1.5 menu-pop ${
              isEntering
                ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                : coords.placement === 'top'
                  ? 'opacity-0 scale-[0.97] translate-y-1 pointer-events-none'
                  : 'opacity-0 scale-[0.97] -translate-y-1 pointer-events-none'
            }`}
          >
            {items.map((item, idx) => {
              const showDivider =
                item.dividerBefore ||
                (item.tone === 'danger' && idx > 0 && items[idx - 1]?.tone !== 'danger');
              return (
                <React.Fragment key={item.id}>
                  {showDivider && (
                    <div
                      role="separator"
                      className="my-1 border-t border-slate-200/80 dark:border-white/[0.08]"
                    />
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onClose();
                      item.onClick();
                    }}
                    className={`w-full min-h-[44px] sm:min-h-0 px-3.5 sm:px-3 py-2 text-left text-sm font-medium flex items-center gap-2.5 ui-press cursor-pointer focus:outline-none ${
                      item.tone === 'danger'
                        ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 focus-visible:bg-rose-50 dark:focus-visible:bg-rose-500/15'
                        : item.tone === 'accent'
                          ? 'text-[#241EA8] dark:text-[#A5B4FC] hover:bg-[#241EA8]/[0.08] dark:hover:bg-[#3B49DF]/20 focus-visible:bg-[#241EA8]/[0.08] dark:focus-visible:bg-[#3B49DF]/20'
                          : 'text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.06] focus-visible:bg-slate-100 dark:focus-visible:bg-white/[0.08]'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
