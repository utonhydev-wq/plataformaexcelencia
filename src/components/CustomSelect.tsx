import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { computeCustomSelectLayout, type CustomSelectLayout } from '../utils/customSelectPosition';

export interface CustomSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface CustomSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: CustomSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  menuMinWidth?: number;
  title?: string;
}

export function CustomSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Selecionar...',
  disabled = false,
  className = '',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  menuMinWidth = 200,
  title,
}: CustomSelectProps) {
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [open, setOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const [layout, setLayout] = useState<CustomSelectLayout | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value]
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;

  const findNextEnabledIndex = useCallback(
    (start: number, step: 1 | -1): number => {
      if (options.length === 0) return -1;
      for (let i = 0; i < options.length; i++) {
        const idx = (start + step * (i + 1) + options.length) % options.length;
        if (!options[idx]?.disabled) return idx;
      }
      return -1;
    },
    [options]
  );

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setEntered(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(
    (initialDirection?: 'first' | 'last') => {
      if (disabled || options.length === 0) return;
      let startIdx = selectedIndex;
      if (initialDirection === 'first') {
        startIdx = options.findIndex((o) => !o.disabled);
      } else if (initialDirection === 'last') {
        for (let i = options.length - 1; i >= 0; i--) {
          if (!options[i].disabled) {
            startIdx = i;
            break;
          }
        }
      } else if (startIdx < 0 || options[startIdx]?.disabled) {
        startIdx = options.findIndex((o) => !o.disabled);
      }
      setActiveIndex(startIdx);
      setOpen(true);
    },
    [disabled, options, selectedIndex]
  );

  const selectOptionAt = useCallback(
    (idx: number) => {
      const opt = options[idx];
      if (!opt || opt.disabled) return;
      closeMenu(true);
      if (opt.value !== value) {
        onChange(opt.value);
      }
    },
    [options, value, onChange, closeMenu]
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const measuredHeight = menuRef.current?.scrollHeight;
    setLayout(
      computeCustomSelectLayout({
        triggerRect: rect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        optionCount: options.length,
        measuredHeight,
        minWidth: menuMinWidth,
      })
    );
  }, [options.length, menuMinWidth]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      updatePosition();
      raf2 = window.requestAnimationFrame(() => {
        setEntered(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [open, updatePosition]);

  // Mantém o item ativo visível durante navegação por teclado
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = optionRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  // Fecha imediatamente ao clicar fora, pressionar Escape/Tab ou rolar a página externa
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleScroll = (event: Event) => {
      const target = event.target;
      // Permite rolar a lista interna do próprio dropdown sem fechar
      if (target instanceof Node && menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleResize = () => {
      closeMenu(false);
    };

    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
      } else if (event.key === 'Tab') {
        closeMenu(false);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => findNextEnabledIndex(prev < 0 ? -1 : prev, 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => findNextEnabledIndex(prev < 0 ? options.length : prev, -1));
      } else if (event.key === 'Home') {
        event.preventDefault();
        setActiveIndex(options.findIndex((o) => !o.disabled));
      } else if (event.key === 'End') {
        event.preventDefault();
        for (let i = options.length - 1; i >= 0; i--) {
          if (!options[i].disabled) {
            setActiveIndex(i);
            break;
          }
        }
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (activeIndex >= 0) {
          selectOptionAt(activeIndex);
        } else {
          closeMenu(true);
        }
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleWindowKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleWindowKeyDown);
    };
  }, [open, activeIndex, options, findNextEnabledIndex, selectOptionAt, closeMenu]);

  // Fecha se o componente ficar desabilitado enquanto aberto
  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
      setEntered(false);
    }
  }, [disabled, open]);

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (open) return; // Já tratado pelo listener global quando aberto
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMenu();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu('last');
    }
  };

  const baseTriggerClasses =
    'min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC] flex items-center justify-between gap-2 text-left min-w-0 select-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed color-transition hover:border-slate-400 dark:hover:border-white/[0.18] focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[#241EA8] dark:focus-visible:outline-[#3B49DF]';

  const openTriggerClasses = open
    ? 'border-[#241EA8] dark:border-[#3B49DF] ring-1 ring-[#241EA8]/20 dark:ring-[#3B49DF]/30'
    : '';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
        }
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        title={title || selectedOption?.label || placeholder}
        onClick={(e) => {
          e.stopPropagation();
          if (open) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`${baseTriggerClasses} ${className} ${openTriggerClasses}`}
      >
        <span
          className={`truncate flex-1 min-w-0 ${
            selectedOption ? '' : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`w-4 h-4 shrink-0 text-slate-400 dark:text-slate-400 transition-transform duration-150 ease-out ${
            open ? 'rotate-180 text-[#241EA8] dark:text-[#A5B4FC]' : ''
          }`}
        />
      </button>

      {open &&
        layout &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              top: `${layout.top}px`,
              left: `${layout.left}px`,
              width: `${layout.width}px`,
              maxHeight: `${layout.maxHeight}px`,
              transformOrigin: layout.placement === 'top' ? 'bottom center' : 'top center',
            }}
            className={`z-[80] min-w-[200px] max-h-64 overflow-y-auto overflow-x-hidden modal-scroll rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/10 shadow-2xl shadow-slate-900/15 dark:shadow-black/60 p-1.5 transition-[transform,opacity] duration-[130ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              entered
                ? 'opacity-100 scale-100 translate-y-0'
                : layout.placement === 'top'
                  ? 'opacity-0 scale-[0.97] translate-y-1'
                  : 'opacity-0 scale-[0.97] -translate-y-1'
            }`}
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isActive = idx === activeIndex;
              return (
                <button
                  key={`${opt.value}-${idx}`}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => {
                    if (!opt.disabled) setActiveIndex(idx);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectOptionAt(idx);
                  }}
                  className={`w-full rounded-xl px-3 py-2.5 text-sm text-left flex items-center justify-between gap-2.5 transition-colors duration-100 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 font-medium'
                      : isActive
                        ? 'bg-slate-100 dark:bg-white/[0.06] text-[#0F172A] dark:text-[#F8FAFC]'
                        : 'text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="leading-snug break-words min-w-0 flex-1">{opt.label}</span>
                  {isSelected && (
                    <Check
                      aria-hidden="true"
                      className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-300"
                    />
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
