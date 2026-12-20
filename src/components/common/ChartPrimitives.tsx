import React from 'react';
import { BarChart3, Plus } from 'lucide-react';
import {
  CHART_ANIMATION_DURATION_MS,
  CHART_ANIMATION_EASING,
  CHART_TOOLTIP_WRAPPER_STYLE,
  computeProgressScaleX,
  usePrefersReducedMotion,
} from '../../utils/motionConfig';

/**
 * Props padronizados para tooltips do Recharts com resposta rápida (120ms, GPU-only).
 */
export const PORTAL_TOOLTIP_PROPS = {
  wrapperStyle: CHART_TOOLTIP_WRAPPER_STYLE,
  isAnimationActive: true,
  animationDuration: 120,
  animationEasing: 'ease-out' as const,
};

/**
 * Props padronizados de animação de entrada única (580ms ease-out) para séries de gráficos,
 * desativada automaticamente quando o aparelho tiver prefers-reduced-motion ativo.
 */
export function useChartAnimationProps() {
  const reduced = usePrefersReducedMotion();
  return {
    isAnimationActive: !reduced,
    animationDuration: CHART_ANIMATION_DURATION_MS,
    animationEasing: CHART_ANIMATION_EASING,
  };
}

/**
 * Cores semânticas consistentes para leitura instantânea:
 * Verde (>= 80% consolidado), Âmbar (60%–79% em evolução), Vermelho suave (< 60% ponto de atenção).
 */
export function semanticPerformanceColor(pct: number): string {
  if (pct >= 80) return '#22C55E';
  if (pct >= 60) return '#F59E0B';
  return '#EF4444';
}

export function masteryLevelColor(level: number): string {
  switch (level) {
    case 1:
      return '#94A3B8';
    case 2:
      return '#EF4444';
    case 3:
      return '#F59E0B';
    case 4:
      return '#06B6D4';
    case 5:
      return '#6366F1';
    case 6:
      return '#22C55E';
    default:
      return '#3B49DF';
  }
}

export function semanticPerformanceTextClass(pct: number | null): string {
  if (pct === null) return 'text-slate-400 dark:text-[#94A3B8]';
  if (pct >= 80) return 'text-emerald-600 dark:text-emerald-400';
  if (pct >= 60) return 'text-amber-600 dark:text-amber-400';
  return 'text-red-600 dark:text-red-400';
}

export function semanticPerformanceLabel(pct: number): string {
  if (pct >= 80) return 'Consolidado';
  if (pct >= 60) return 'Em evolução';
  return 'Ponto de atenção';
}

/**
 * Barra de progresso acelerada estritamente por GPU via transform: scaleX(...)
 * com transform-origin: left (zero animação de width / zero reflow).
 */
export function GpuProgressBar({
  value,
  max = 100,
  color,
  barClassName = 'bg-[#241EA8] dark:bg-[#3B49DF]',
  trackClassName = 'bg-slate-100 dark:bg-[#1B2436]',
  heightClass = 'h-2',
  label,
}: {
  value: number;
  max?: number;
  color?: string;
  barClassName?: string;
  trackClassName?: string;
  heightClass?: string;
  label?: string;
}) {
  const scaleX = computeProgressScaleX(value, max);
  const clampedValue = Math.max(0, Math.min(max, value));

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={clampedValue}
      className={`${heightClass} w-full rounded-full ${trackClassName} overflow-hidden`}
    >
      <div
        className={`h-full w-full rounded-full progress-bar-gpu ${color ? '' : barClassName}`}
        style={{
          transform: `scaleX(${scaleX})`,
          ...(color ? { backgroundColor: color } : {}),
        }}
      />
    </div>
  );
}

interface TooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string;
  payload?: Record<string, unknown>;
}

/**
 * Tooltip interativo padronizado com valor exato e variação opcional em relação ao período anterior.
 */
export function PortalChartTooltip({
  active,
  payload,
  label,
  unit = '',
  showDeltaKey,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string | number;
  unit?: string;
  showDeltaKey?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const firstPayload = payload[0]?.payload;
  const deltaRaw = showDeltaKey && firstPayload ? firstPayload[showDeltaKey] : undefined;
  const deltaNum = typeof deltaRaw === 'number' ? deltaRaw : null;

  return (
    <div className="chart-tooltip-gpu rounded-xl border border-slate-200/80 dark:border-white/[0.12] bg-white dark:bg-[#111827] shadow-lg px-3.5 py-2.5 text-xs min-w-[160px]">
      {label !== undefined && (
        <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1.5 border-b border-slate-100 dark:border-white/[0.06] pb-1">
          {String(label)}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-[#94A3B8]">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || '#3B49DF' }}
              />
              <span className="truncate max-w-[140px]">{entry.name}</span>
            </span>
            <span className="font-mono font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
              {entry.value}
              {unit}
            </span>
          </div>
        ))}
        {deltaNum !== null && (
          <div className="pt-1 mt-1 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-[#94A3B8]">Variação anterior</span>
            <span
              className={`font-mono font-bold tabular-nums ${
                deltaNum > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : deltaNum < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-500 dark:text-[#94A3B8]'
              }`}
            >
              {deltaNum > 0 ? `+${deltaNum}` : deltaNum}
              {unit}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Estado vazio elegante para gráficos sem lançamentos no período.
 */
export function EmptyChartState({
  title = 'Nenhum lançamento neste período',
  description = 'Assim que houver registros publicados, a visualização será atualizada automaticamente.',
  actionLabel,
  onAction,
}: {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="h-full min-h-[200px] w-full flex flex-col items-center justify-center text-center px-6 py-8 rounded-xl border border-dashed border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#090E1A]/40">
      <BarChart3 className="w-6 h-6 text-slate-400 dark:text-slate-500 mb-2.5" />
      <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{title}</p>
      <p className="text-xs text-slate-500 dark:text-[#94A3B8] max-w-sm mt-1 leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold inline-flex items-center gap-1.5 ui-interactive cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {actionLabel}
        </button>
      )}
    </div>
  );
}
