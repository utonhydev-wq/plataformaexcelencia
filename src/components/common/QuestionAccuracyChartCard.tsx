import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { QuestionAreaBreakdownRow } from '../../utils/questionBankUtils';
import { usePrefersReducedMotion } from '../../utils/motionConfig';
import { EmptyChartState, PORTAL_TOOLTIP_PROPS } from './ChartPrimitives';

interface AreaTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
  payload?: QuestionAreaBreakdownRow;
}

function QuestionAreaTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: AreaTooltipPayloadItem[];
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  const acertos = row?.acertos ?? 0;
  const erros = row?.erros ?? 0;
  const total = row?.total ?? acertos + erros;
  const accuracyPct = row?.accuracyPct ?? (total > 0 ? Math.round((acertos / total) * 100) : 0);

  return (
    <div className="chart-tooltip-gpu rounded-xl border border-slate-200/80 dark:border-white/[0.12] bg-white dark:bg-[#111827] shadow-lg px-3.5 py-2.5 text-xs min-w-[172px]">
      {label !== undefined && (
        <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1.5 border-b border-slate-100 dark:border-white/[0.06] pb-1">
          {String(label)}
        </div>
      )}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-[#94A3B8]">
            <span className="w-2 h-2 rounded-xs shrink-0 bg-[#10B981]" />
            <span>Acertos</span>
          </span>
          <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {acertos}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-[#94A3B8]">
            <span className="w-2 h-2 rounded-xs shrink-0 bg-[#F43F5E]" />
            <span>Erros</span>
          </span>
          <span className="font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {erros}
          </span>
        </div>
        <div className="pt-1 mt-1 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-3">
          <span className="text-slate-500 dark:text-[#94A3B8]">Aproveitamento</span>
          <span className="font-mono font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
            {total > 0 ? `${accuracyPct}% (${acertos}/${total})` : '—'}
          </span>
        </div>
      </div>
    </div>
  );
}

export interface QuestionAccuracyChartCardProps {
  title: string;
  subtitle?: string;
  rows: QuestionAreaBreakdownRow[];
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  accuracyPct: number;
  showAnsweredPill?: boolean;
  headerAction?: React.ReactNode;
  emptyTitle: string;
  emptyDescription: string;
}

/**
 * Card reutilizável de gráfico de barras agrupadas (Acertos #10B981 vs. Erros #F43F5E)
 * por Área do ENEM, com altura fixa estável, animação curta (550ms ease-out) e tooltip GPU (120ms).
 */
export function QuestionAccuracyChartCard({
  title,
  subtitle,
  rows,
  answeredCount,
  correctCount,
  wrongCount,
  accuracyPct,
  showAnsweredPill = false,
  headerAction,
  emptyTitle,
  emptyDescription,
}: QuestionAccuracyChartCardProps) {
  const prefersReducedMotion = usePrefersReducedMotion();

  return (
    <section
      aria-label={title}
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none p-4 sm:p-5 min-w-0 flex flex-col gap-4"
    >
      {/* Cabeçalho do Card + Resumo em tabular-nums */}
      <div className="flex flex-col gap-2.5 min-w-0">
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-snug truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-mono tabular-nums">
          {showAnsweredPill && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/[0.08] text-[#0F172A] dark:text-[#F8FAFC] font-semibold">
              {answeredCount} {answeredCount === 1 ? 'respondida' : 'respondidas'}
            </span>
          )}
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold">
            {correctCount} {correctCount === 1 ? 'acerto' : 'acertos'}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200/80 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 font-semibold">
            {wrongCount} {wrongCount === 1 ? 'erro' : 'erros'}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-[#3B49DF]/20 border border-indigo-200/80 dark:border-[#3B49DF]/35 text-[#241EA8] dark:text-[#A5B4FC] font-semibold">
            {accuracyPct}% de acerto
          </span>
        </div>
      </div>

      {/* Área fixa do gráfico (sem salto de layout) */}
      <div className="h-56 sm:h-64 w-full min-w-0">
        {answeredCount === 0 ? (
          <EmptyChartState title={emptyTitle} description={emptyDescription} />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows}
              margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              barGap={6}
              barCategoryGap="24%"
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(148, 163, 184, 0.18)"
                vertical={false}
              />
              <XAxis
                dataKey="area"
                tick={{ fontSize: 11, fill: '#94A3B8' }}
                axisLine={false}
                tickLine={false}
                interval={0}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#94A3B8' }}
                axisLine={false}
                tickLine={false}
                width={34}
              />
              <Tooltip
                {...PORTAL_TOOLTIP_PROPS}
                cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                content={<QuestionAreaTooltip />}
              />
              <Legend
                iconType="circle"
                iconSize={8}
                wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
              />
              <Bar
                dataKey="acertos"
                name="Acertos"
                fill="#10B981"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
                isAnimationActive={!prefersReducedMotion}
                animationDuration={550}
                animationEasing="ease-out"
              />
              <Bar
                dataKey="erros"
                name="Erros"
                fill="#F43F5E"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
                isAnimationActive={!prefersReducedMotion}
                animationDuration={550}
                animationEasing="ease-out"
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
