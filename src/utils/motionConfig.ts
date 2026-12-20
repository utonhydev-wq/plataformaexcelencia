import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';

/**
 * Curva premium estilo Linear/Stripe — saída rápida e desaceleração orgânica.
 */
export const PREMIUM_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const SHEET_EXIT_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

/**
 * Durações exatas de fechamento de modais/painéis alinhadas ao CSS (evita atraso ou rastro).
 */
export const MODAL_EXIT_MOBILE_MS = 160;
export const MODAL_EXIT_DESKTOP_MS = 120;
export const MODAL_OPEN_MS = 160;

export function getModalExitDurationMs(viewportWidth?: number): number {
  const width =
    typeof viewportWidth === 'number'
      ? viewportWidth
      : typeof window !== 'undefined'
        ? window.innerWidth
        : 1024;
  return width < 640 ? MODAL_EXIT_MOBILE_MS : MODAL_EXIT_DESKTOP_MS;
}

/**
 * Duração curta (500–650ms) e easing suave para entrada única de gráficos.
 */
export const CHART_ANIMATION_DURATION_MS = 580;
export const CHART_ANIMATION_EASING = 'ease-out' as const;

/**
 * Transição GPU rápida (120ms) para tooltips dos gráficos Recharts.
 */
export const CHART_TOOLTIP_WRAPPER_STYLE: CSSProperties = {
  transition: `transform 120ms ${PREMIUM_EASE}, opacity 120ms ease-out`,
  pointerEvents: 'none',
  zIndex: 20,
};

/**
 * Calcula o fator scaleX (0..1) para barras de progresso 100% aceleradas por GPU.
 * Evita animar width/layout e trata valores inválidos ou divisão por zero.
 */
export function computeProgressScaleX(current: number, max: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(max) || max <= 0) return 0;
  const ratio = current / max;
  if (ratio <= 0) return 0;
  if (ratio >= 1) return 1;
  return Math.round(ratio * 10000) / 10000;
}

/**
 * Calcula o fator scaleX (0..1) para o nível de domínio de tópico (1..6).
 */
export function computeMasteryScaleX(level: number, maxLevel = 6): number {
  return computeProgressScaleX(level, maxLevel);
}

/**
 * Calcula o atraso de escalonamento (stagger) em milissegundos para cards de KPI na montagem inicial.
 */
export function computeStaggerDelayMs(index: number, stepMs = 40, maxIndex = 8): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  const clamped = Math.min(Math.floor(index), maxIndex);
  return clamped * Math.max(0, stepMs);
}

/**
 * Verifica se o sistema operacional/navegador solicitou redução de movimento.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Hook reativo para respeitar `prefers-reduced-motion: reduce` em gráficos e animações JS.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

/**
 * Controla montagem/desmontagem suave de modais, drawers, dropdowns e toasts,
 * permitindo animar entrada e saída em GPU (transform + opacity) antes de remover do DOM.
 */
export function useAnimatedPresence(
  open: boolean,
  exitDurationMs: number | (() => number) = MODAL_EXIT_DESKTOP_MS
): {
  shouldRender: boolean;
  isEntering: boolean;
} {
  const [shouldRender, setShouldRender] = useState<boolean>(open);
  const [isEntering, setIsEntering] = useState<boolean>(open);

  useEffect(() => {
    if (open) {
      setShouldRender(true);
      if (prefersReducedMotion()) {
        setIsEntering(true);
        return;
      }
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setIsEntering(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }

    setIsEntering(false);
    if (!shouldRender) return;
    if (prefersReducedMotion()) {
      setShouldRender(false);
      return;
    }

    const duration = typeof exitDurationMs === 'function' ? exitDurationMs() : exitDurationMs;
    const timer = window.setTimeout(() => {
      setShouldRender(false);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [open, exitDurationMs, shouldRender]);

  return { shouldRender, isEntering };
}

/**
 * Sinaliza rolagem ativa em containers discretos (ex.: sidebar) para exibir a scrollbar
 * suavemente durante a rolagem e ocultá-la em repouso sem causar reflow.
 */
export function useScrollingIndicator(idleDelayMs = 750): {
  isScrolling: boolean;
  onScroll: () => void;
} {
  const [isScrolling, setIsScrolling] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const onScroll = useCallback(() => {
    setIsScrolling((prev) => (prev ? prev : true));
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setIsScrolling(false);
      timerRef.current = null;
    }, idleDelayMs);
  }, [idleDelayMs]);

  return { isScrolling, onScroll };
}
