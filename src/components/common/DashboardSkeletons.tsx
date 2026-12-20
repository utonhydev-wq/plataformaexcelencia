import React from 'react';

function SkeletonBar({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg bg-slate-200/80 dark:bg-white/[0.08] skeleton-pulse ${className}`}
    />
  );
}

/**
 * Skeleton discreto com a mesma geometria exata da Home do Professor (4 KPIs + Alunos + Alertas)
 * para evitar pulos de layout (zero CLS) durante o carregamento do Firebase.
 */
export function AdminOverviewSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Carregando dados do painel">
      {/* Cabeçalho */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <SkeletonBar className="h-7 w-48" />
          <SkeletonBar className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <SkeletonBar className="h-[44px] w-full sm:w-64 rounded-xl" />
          <SkeletonBar className="h-[44px] w-full sm:w-32 rounded-xl" />
        </div>
      </section>

      {/* 4 KPI cards com a mesma altura/padding */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
          >
            <SkeletonBar className="h-3.5 w-24" />
            <SkeletonBar className="h-8 sm:h-9 w-20 mt-2.5" />
            <SkeletonBar className="h-3.5 w-28 mt-2" />
          </div>
        ))}
      </section>

      {/* Tabela Alunos + Alertas Recentes */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-6 items-start">
        <section className="min-w-0 bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
            <div className="space-y-1.5">
              <SkeletonBar className="h-4 w-20" />
              <SkeletonBar className="h-3 w-48" />
            </div>
            <SkeletonBar className="h-4 w-16" />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <SkeletonBar className="w-9 h-9 rounded-full shrink-0" />
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <SkeletonBar className="h-4 w-40 max-w-full" />
                    <SkeletonBar className="h-3 w-24" />
                  </div>
                </div>
                <div className="flex items-center gap-3 sm:gap-5 shrink-0">
                  <SkeletonBar className="h-4 w-12" />
                  <SkeletonBar className="h-4 w-8" />
                  <SkeletonBar className="w-10 h-10 rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="min-w-0 bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="space-y-1.5">
              <SkeletonBar className="h-4 w-28" />
              <SkeletonBar className="h-3 w-40" />
            </div>
            <SkeletonBar className="h-3.5 w-14" />
          </div>
          <div className="space-y-3.5">
            {[0, 1, 2].map((item) => (
              <div key={item} className="space-y-1.5">
                <SkeletonBar className="h-3.5 w-44" />
                <SkeletonBar className="h-3 w-full" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * Skeleton discreto com a mesma geometria exata da Home do Aluno (4 KPIs + Evolução + Metas/Avisos).
 */
export function StudentDashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Carregando dados do estudante">
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <SkeletonBar className="h-7 w-40" />
          <SkeletonBar className="h-4 w-52" />
        </div>
        <SkeletonBar className="h-[44px] w-44 rounded-xl" />
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
          >
            <SkeletonBar className="h-3.5 w-24" />
            <SkeletonBar className="h-8 sm:h-9 w-20 mt-2.5" />
            <SkeletonBar className="h-3.5 w-28 mt-2" />
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <SkeletonBar className="h-4 w-36" />
            <SkeletonBar className="h-3 w-64 max-w-full" />
          </div>
          <SkeletonBar className="h-64 sm:h-72 w-full rounded-xl" />
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="space-y-3">
            <SkeletonBar className="h-4 w-32" />
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-1.5">
                <div className="flex justify-between gap-2">
                  <SkeletonBar className="h-3 w-40" />
                  <SkeletonBar className="h-3 w-10" />
                </div>
                <SkeletonBar className="h-1.5 w-full rounded-full" />
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200 dark:border-white/[0.08]" />
          <div className="space-y-2.5">
            <SkeletonBar className="h-4 w-32" />
            <SkeletonBar className="h-16 w-full rounded-xl" />
            <SkeletonBar className="h-16 w-full rounded-xl" />
          </div>
        </section>
      </div>
    </div>
  );
}
