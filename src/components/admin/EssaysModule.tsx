import React, { useCallback, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownWideNarrow,
  Eye,
  EyeOff,
  ListOrdered,
  Pencil,
  Plus,
  Scale,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { COMPETENCY_META, ESSAY_DIAGNOSTIC_CRITERIA } from '../../data/curriculumCatalog';
import { usePortal } from '../../services/dataStore';
import type { Essay } from '../../types/academic';
import { calculateEssayDelayDays } from '../../utils/academicMetrics';
import {
  EmptyChartState,
  PORTAL_TOOLTIP_PROPS,
  PortalChartTooltip,
  semanticPerformanceColor,
  semanticPerformanceTextClass,
  useChartAnimationProps,
} from '../common/ChartPrimitives';
import { ImageLightbox } from '../common/ImageLightbox';
import { RowActionsMenu } from '../common/RowActionsMenu';
import { EssayEditorDrawer } from './EssayEditorDrawer';

const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none min-w-0';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1220] text-base sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#241EA8]/35 dark:focus:ring-[#3B49DF]/45';

export function EssaysModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addOrUpdateEssay, toggleEssayPublish, deleteEssay, notify } = usePortal();
  const chartAnim = useChartAnimationProps();
  const [subTab, setSubTab] = useState<'analytics' | 'tribunal' | 'diagnostics' | 'gallery'>(
    'analytics'
  );
  const [activeComp, setActiveComp] = useState<'c1' | 'c2' | 'c3' | 'c4' | 'c5'>('c1');
  const [diagSearch, setDiagSearch] = useState('');
  const [diagSort, setDiagSort] = useState<'curricular' | 'priority'>('curricular');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ label: string; dataUrl: string } | null>(null);

  // Slide-over drawer state (isolado: todo estado do formulário vive dentro de EssayEditorDrawer)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingEssay, setEditingEssay] = useState<Essay | null>(null);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    state.essays
      .filter((e) => selectedStudentId === 'all' || e.studentId === selectedStudentId)
      .forEach((e) => set.add(e.sentAt.slice(0, 7)));
    return Array.from(set).sort().reverse();
  }, [state.essays, selectedStudentId]);

  const filteredEssays = useMemo(
    () =>
      state.essays
        .filter((e) => selectedStudentId === 'all' || e.studentId === selectedStudentId)
        .filter((e) => monthFilter === 'all' || e.sentAt.startsWith(monthFilter))
        .sort((a, b) => a.sentAt.localeCompare(b.sentAt)),
    [state.essays, selectedStudentId, monthFilter]
  );

  const analytics = useMemo(() => {
    const valid = filteredEssays.filter((e) => e.isDelivered && !e.isAnnulled);
    const scores = valid.map((e) => e.totalScore);
    const maxScore = scores.length ? Math.max(...scores) : null;
    const minScore = scores.length ? Math.min(...scores) : null;
    const avgScore = scores.length
      ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : null;

    const byStudent = new Map<string, number[]>();
    valid.forEach((e) => {
      const list = byStudent.get(e.studentId) ?? [];
      list.push(e.totalScore);
      byStudent.set(e.studentId, list);
    });
    const perStudentEvolutions: number[] = [];
    byStudent.forEach((stScores) => {
      if (stScores.length >= 2 && stScores[0] > 0) {
        perStudentEvolutions.push(((stScores[stScores.length - 1] - stScores[0]) / stScores[0]) * 100);
      }
    });
    const evolutionPct = perStudentEvolutions.length
      ? Math.round(
          (perStudentEvolutions.reduce((a, b) => a + b, 0) / perStudentEvolutions.length) * 10
        ) / 10
      : null;

    const monthlyBars = filteredEssays.map((e, i) => {
      const prevScore = i > 0 ? filteredEssays[i - 1].totalScore : null;
      const prevTime = i > 0 ? filteredEssays[i - 1].completionMinutes : null;
      return {
        name: `Red. ${String(i + 1).padStart(2, '0')}`,
        nota: e.totalScore,
        deltaNota: prevScore !== null ? e.totalScore - prevScore : undefined,
        tempo: e.completionMinutes,
        deltaTempo: prevTime !== null ? e.completionMinutes - prevTime : undefined,
        theme: e.theme,
        pct: Math.round((e.totalScore / Math.max(1, e.maxScore)) * 100),
      };
    });

    const avgComp = (key: 'c1Score' | 'c2Score' | 'c3Score' | 'c4Score' | 'c5Score') =>
      valid.length ? Math.round(valid.reduce((acc, e) => acc + e[key], 0) / valid.length) : 0;

    const compBars = [
      { name: 'C1', media: avgComp('c1Score') },
      { name: 'C2', media: avgComp('c2Score') },
      { name: 'C3', media: avgComp('c3Score') },
      { name: 'C4', media: avgComp('c4Score') },
      { name: 'C5', media: avgComp('c5Score') },
    ].map((c) => ({
      ...c,
      fill: semanticPerformanceColor(Math.round((c.media / 200) * 100)),
    }));

    return { maxScore, minScore, avgScore, evolutionPct, monthlyBars, compBars };
  }, [filteredEssays]);

  const diagnosticChartData = useMemo(() => {
    const criteriaList = ESSAY_DIAGNOSTIC_CRITERIA[activeComp];
    const fieldMap = {
      c1: 'diagnosticsC1',
      c2: 'diagnosticsC2',
      c3: 'diagnosticsC3',
      c4: 'diagnosticsC4',
      c5: 'diagnosticsC5',
    } as const;
    const field = fieldMap[activeComp];

    const rows = criteriaList
      .filter((criterion) =>
        !diagSearch.trim() ? true : criterion.toLowerCase().includes(diagSearch.toLowerCase())
      )
      .map((criterion) => {
        const count = filteredEssays.reduce((acc, e) => acc + (e[field]?.[criterion] ?? 0), 0);
        return {
          name: criterion,
          ocorrencias: count,
          color: count >= 3 ? '#EF4444' : count >= 1 ? '#F59E0B' : '#22C55E',
        };
      });

    if (diagSort === 'priority') {
      return [...rows].sort((a, b) => b.ocorrencias - a.ocorrencias);
    }
    return rows;
  }, [filteredEssays, activeComp, diagSearch, diagSort]);

  const openNewDrawer = useCallback(() => {
    setEditingEssay(null);
    setDrawerOpen(true);
  }, []);

  const loadEssayToEdit = useCallback((e: Essay) => {
    setEditingEssay(e);
    setDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  return (
    <div className="space-y-6">
      {/* Header limpo com ação principal em destaque */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Redações ENEM & Tribunal do Santo Ofício
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Competências C1–C5, prazos, diagnóstico de desvios e galeria de folhas manuscritas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            aria-label="Filtrar redações por mês"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111827] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC]"
          >
            <option value="all">Todos os meses</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                Período {m}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openNewDrawer}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 color-transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nova Redação
          </button>
        </div>
      </div>

      {/* Sub-abas */}
      <div
        role="tablist"
        aria-label="Visualizações do módulo de redações"
        className="flex flex-wrap gap-1.5 p-1.5 bg-slate-100/90 dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl"
      >
        {[
          { id: 'analytics', label: 'Notas & Gráficos' },
          { id: 'tribunal', label: 'Tribunal do Santo Ofício' },
          { id: 'diagnostics', label: 'Diagnóstico C1–C5' },
          { id: 'gallery', label: 'Fotos da Redação' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={subTab === t.id}
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold color-transition cursor-pointer whitespace-nowrap ${
              subTab === t.id
                ? 'bg-white dark:bg-[#3B49DF] text-[#241EA8] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ABA 1: NOTAS & GRÁFICOS */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className={`${CARD_CLASS} p-4 xl:p-5`}>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">Média das Redações</div>
              <div
                className={`text-2xl font-bold tabular-nums mt-1 ${semanticPerformanceTextClass(
                  analytics.avgScore !== null ? Math.round((analytics.avgScore / 1000) * 100) : null
                )}`}
              >
                {analytics.avgScore ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5 truncate">
                {filteredEssays.length} registro(s)
              </div>
            </div>
            <div className={`${CARD_CLASS} p-4 xl:p-5`}>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">Maior Nota</div>
              <div className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {analytics.maxScore ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5 truncate">
                Escala ENEM até 1000
              </div>
            </div>
            <div className={`${CARD_CLASS} p-4 xl:p-5`}>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">Menor Nota</div>
              <div className="text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                {analytics.minScore ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5 truncate">
                Base comparativa
              </div>
            </div>
            <div className={`${CARD_CLASS} p-4 xl:p-5`}>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">Evolução</div>
              <div className="text-2xl font-bold tabular-nums text-[#241EA8] dark:text-[#818CF8] mt-1">
                {analytics.evolutionPct !== null
                  ? `${analytics.evolutionPct > 0 ? '+' : ''}${analytics.evolutionPct}%`
                  : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5 truncate">
                1ª vs. última entrega
              </div>
            </div>
          </div>

          {filteredEssays.length === 0 ? (
            <EmptyChartState
              title="Nenhuma redação lançada neste filtro"
              description="Cadastre a primeira redação com pontuação C1–C5 e folha manuscrita para ativar os gráficos."
              actionLabel="Nova Redação"
              onAction={openNewDrawer}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className={`${CARD_CLASS} p-5 min-w-0`}>
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    Notas do Período
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
                    Verde ≥ 800 · Âmbar 600–799 · Vermelho &lt; 600
                  </p>
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.monthlyBars}
                        margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 1000]} tick={{ fontSize: 11 }} />
                        <Tooltip
                          {...PORTAL_TOOLTIP_PROPS}
                          content={<PortalChartTooltip unit=" pts" showDeltaKey="deltaNota" />}
                        />
                        <Bar dataKey="nota" name="Nota ENEM" radius={[6, 6, 0, 0]} {...chartAnim}>
                          {analytics.monthlyBars.map((entry, i) => (
                            <Cell key={i} fill={semanticPerformanceColor(entry.pct)} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className={`${CARD_CLASS} p-5 min-w-0`}>
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    Média por Competência (C1–C5)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
                    Desempenho médio em cada critério oficial (0–200)
                  </p>
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.compBars}
                        margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 200]} tick={{ fontSize: 11 }} />
                        <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" pts" />} />
                        <Bar dataKey="media" name="Média" radius={[6, 6, 0, 0]} {...chartAnim}>
                          {analytics.compBars.map((entry, i) => (
                            <Cell key={i} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className={`${CARD_CLASS} p-5 min-w-0`}>
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    Tempo de Produção (Minutos)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
                    Controle de ritmo e gestão de tempo em prova
                  </p>
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.monthlyBars}
                        margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip
                          {...PORTAL_TOOLTIP_PROPS}
                          content={<PortalChartTooltip unit=" min" showDeltaKey="deltaTempo" />}
                        />
                        <Bar dataKey="tempo" name="Tempo" fill="#3B49DF" radius={[6, 6, 0, 0]} {...chartAnim} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className={`${CARD_CLASS} p-5 min-w-0`}>
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Curva de Evolução das Redações
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
                  Progressão cronológica com variação exata entre entregas
                </p>
                <div className="h-64 sm:h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={analytics.monthlyBars}
                      margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 1000]} tick={{ fontSize: 12 }} />
                      <Tooltip
                        {...PORTAL_TOOLTIP_PROPS}
                        content={<PortalChartTooltip unit=" pts" showDeltaKey="deltaNota" />}
                      />
                      <Line
                        type="monotone"
                        dataKey="nota"
                        name="Nota ENEM"
                        stroke="#3B49DF"
                        strokeWidth={2.5}
                        dot={{ r: 5, fill: '#3B49DF' }}
                        {...chartAnim}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}

          {/* Lista de redações */}
          <div className="space-y-3">
            {filteredEssays.map((essay) => {
              const st = state.students.find((s) => s.id === essay.studentId);
              const delay = calculateEssayDelayDays(essay.dueAt, essay.submittedAt);
              const scorePct = Math.round((essay.totalScore / Math.max(1, essay.maxScore)) * 100);
              return (
                <div
                  key={essay.id}
                  className={`${CARD_CLASS} p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#94A3B8]">
                      <span className="font-mono font-semibold text-[#241EA8] dark:text-[#818CF8]">
                        {st?.fullName ?? 'Estudante'}
                      </span>
                      <span>·</span>
                      <span>{essay.sentAt.slice(0, 10)}</span>
                      <span>·</span>
                      <span className="tabular-nums">{essay.completionMinutes} min</span>
                      <span>·</span>
                      <span
                        className={
                          essay.isPublished
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400 font-semibold'
                        }
                      >
                        {essay.isPublished ? 'Publicado para o aluno' : 'Rascunho privado'}
                      </span>
                      {delay > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-red-600 dark:text-red-400 font-semibold">
                            Atraso: {delay} dia(s)
                          </span>
                        </>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {essay.theme}
                    </h4>
                    <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      C1: {essay.c1Score} · C2: {essay.c2Score} · C3: {essay.c3Score} · C4:{' '}
                      {essay.c4Score} · C5: {essay.c5Score} —{' '}
                      <strong className={semanticPerformanceTextClass(scorePct)}>
                        Total: {essay.totalScore}/{essay.maxScore}
                      </strong>
                    </div>
                  </div>

                  <div className="shrink-0 self-start sm:self-center">
                    <RowActionsMenu
                      label={`Ações para redação ${essay.theme}`}
                      isOpen={openMenuId === essay.id}
                      onToggle={() => setOpenMenuId((prev) => (prev === essay.id ? null : essay.id))}
                      onClose={() => setOpenMenuId(null)}
                      items={[
                        {
                          id: 'edit',
                          label: 'Editar / Diagnóstico',
                          icon: <Pencil className="w-4 h-4 text-[#241EA8] dark:text-[#7C86FF]" />,
                          onClick: () => loadEssayToEdit(essay),
                        },
                        {
                          id: 'publish',
                          label: essay.isPublished ? 'Mover para rascunho' : 'Publicar ao aluno',
                          icon: essay.isPublished ? (
                            <EyeOff className="w-4 h-4 text-amber-500" />
                          ) : (
                            <Eye className="w-4 h-4 text-emerald-500" />
                          ),
                          onClick: () => {
                            toggleEssayPublish(essay.id);
                            notify(
                              essay.isPublished
                                ? 'Redação movida para rascunho privado'
                                : 'Redação publicada para o aluno'
                            );
                          },
                        },
                        {
                          id: 'delete',
                          label: 'Excluir redação',
                          icon: <Trash2 className="w-4 h-4" />,
                          tone: 'danger',
                          dividerBefore: true,
                          onClick: () => {
                            deleteEssay(essay.id);
                            notify('Redação excluída');
                          },
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ABA 2: TRIBUNAL DO SANTO OFÍCIO */}
      {subTab === 'tribunal' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            <Scale className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
            Tribunal do Santo Ofício — Auditoria de Prazos, Entregas e Ocorrências
          </div>
          {filteredEssays.length === 0 ? (
            <EmptyChartState
              title="Nenhum registro no Tribunal"
              description="Cadastre uma redação para auditar prazos de entrega e atrasos."
              actionLabel="Nova Redação"
              onAction={openNewDrawer}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredEssays.map((e, idx) => {
                const delay = calculateEssayDelayDays(e.dueAt, e.submittedAt);
                const st = state.students.find((s) => s.id === e.studentId);
                return (
                  <article key={e.id} className={`${CARD_CLASS} p-5 space-y-3`}>
                    <div className="text-xs font-mono text-[#241EA8] dark:text-[#818CF8]">
                      {idx + 1}. {st?.fullName} ({st?.studentCode})
                    </div>
                    <h3 className="text-sm font-extrabold uppercase tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                      {e.theme}
                    </h3>
                    <dl className="grid grid-cols-1 gap-1.5 text-xs font-mono text-slate-600 dark:text-slate-300">
                      <div>
                        <dt className="inline font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          ENVIO PELO PROFESSOR:{' '}
                        </dt>
                        <dd className="inline">{e.sentAt.replace('T', ' às ')}</dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          DATA PREVISTA DE ENTREGA:{' '}
                        </dt>
                        <dd className="inline">{e.dueAt.replace('T', ' às ')}</dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          DATA DE ENTREGA DO ALUNO:{' '}
                        </dt>
                        <dd className="inline">
                          {e.submittedAt ? e.submittedAt.replace('T', ' às ') : 'Não entregue'}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          ATRASO:{' '}
                        </dt>
                        <dd
                          className={`inline font-bold ${
                            delay > 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {delay} DIA(S)
                        </dd>
                      </div>
                    </dl>
                    <div className="pt-2.5 border-t border-slate-100 dark:border-white/[0.06] grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Entregue?
                        </div>
                        <div className="font-mono mt-0.5 text-slate-600 dark:text-[#94A3B8]">
                          {e.isDelivered ? '(X) SIM' : '(X) NÃO'}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Anulada?
                        </div>
                        <div className="font-mono mt-0.5 text-slate-600 dark:text-[#94A3B8]">
                          {e.isAnnulled ? '(X) SIM' : '(X) NÃO'}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Em branco?
                        </div>
                        <div className="font-mono mt-0.5 text-slate-600 dark:text-[#94A3B8]">
                          {e.isBlank ? '(X) SIM' : '(X) NÃO'}
                        </div>
                      </div>
                    </div>
                    {e.teacherNotesTribunal && (
                      <div className="p-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090E1A]/60 text-xs">
                        <div className="font-bold text-red-600 dark:text-red-400 mb-1">
                          ANOTAÇÕES DO PROFESSOR
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">{e.teacherNotesTribunal}</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 3: DIAGNÓSTICO DETALHADO C1–C5 */}
      {subTab === 'diagnostics' && (
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {COMPETENCY_META.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setActiveComp(c.key)}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold border color-transition cursor-pointer ${
                    activeComp === c.key
                      ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white border-[#241EA8] dark:border-[#3B49DF]'
                      : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Filtrar critério de diagnóstico"
                  value={diagSearch}
                  onChange={(e) => setDiagSearch(e.target.value)}
                  placeholder="Buscar desvio..."
                  className={`${INPUT_CLASS} pl-9`}
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setDiagSort((prev) => (prev === 'curricular' ? 'priority' : 'curricular'))
                }
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111827] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {diagSort === 'curricular' ? (
                  <>
                    <ListOrdered className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
                    Ordem curricular
                  </>
                ) : (
                  <>
                    <ArrowDownWideNarrow className="w-4 h-4 text-amber-500" />
                    Prioridades / Mais desvios
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className={`lg:col-span-8 ${CARD_CLASS} p-5 min-w-0`}>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-1">
                {COMPETENCY_META.find((c) => c.key === activeComp)?.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-4">
                Incidência acumulada de desvios · Vermelho ≥ 3 · Âmbar 1–2 · Verde 0
              </p>
              {diagnosticChartData.length === 0 ? (
                <EmptyChartState title="Nenhum critério encontrado" description="Ajuste o termo de busca." />
              ) : (
                <div
                  className="w-full min-w-0"
                  style={{ height: Math.max(280, diagnosticChartData.length * 28) }}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={diagnosticChartData}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" width={165} tick={{ fontSize: 11 }} />
                      <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" ocorr." />} />
                      <Bar dataKey="ocorrencias" name="Ocorrências" radius={[0, 6, 6, 0]} {...chartAnim}>
                        {diagnosticChartData.map((d, i) => (
                          <Cell key={i} fill={d.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className={`lg:col-span-4 ${CARD_CLASS} p-5 space-y-3`}>
              <h3 className="text-xs font-bold tracking-wider uppercase text-red-600 dark:text-red-400">
                Anotações do Professor ({activeComp.toUpperCase()})
              </h3>
              <div className="space-y-3">
                {filteredEssays
                  .filter((e) => e.competencyNotes?.[activeComp])
                  .map((e) => (
                    <div
                      key={e.id}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#090E1A]/60 border border-slate-200 dark:border-white/[0.06] text-xs space-y-1"
                    >
                      <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        {e.theme}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {e.competencyNotes[activeComp]}
                      </p>
                    </div>
                  ))}
                {filteredEssays.every((e) => !e.competencyNotes?.[activeComp]) && (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Nenhuma anotação específica registrada para {activeComp.toUpperCase()}.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 4: GALERIA DE FOTOS DA REDAÇÃO */}
      {subTab === 'gallery' && (
        <div className={`${CARD_CLASS} p-5 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Folhas Manuscritas & Correções
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Clique em qualquer folha para abrir em tela cheia com zoom.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewDrawer}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#1B2436] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Enviar foto de redação
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredEssays.flatMap((e) =>
              e.essayImages.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() =>
                    setLightboxImage({ label: `${img.label} — ${e.theme}`, dataUrl: img.dataUrl })
                  }
                  className="group text-left rounded-2xl border border-slate-200 dark:border-white/[0.08] overflow-hidden bg-slate-50 dark:bg-[#090E1A]/60 hover:border-[#241EA8] dark:hover:border-[#3B49DF] color-transition cursor-pointer"
                >
                  <div className="aspect-[3/4] overflow-hidden bg-slate-100 dark:bg-[#1B2436]">
                    <img
                      src={img.dataUrl}
                      alt={img.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.02] gpu-transition"
                    />
                  </div>
                  <div className="p-3">
                    <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {img.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate mt-0.5">
                      Nota: {e.totalScore}/1000 · {e.theme}
                    </div>
                  </div>
                </button>
              ))
            )}
            {filteredEssays.every((e) => e.essayImages.length === 0) && (
              <div className="col-span-full">
                <EmptyChartState
                  title="Nenhuma foto de redação anexada"
                  description="Anexe folhas manuscritas diretamente pelo botão '+ Nova Redação' (suporta arrastar e soltar ou câmera do celular)."
                  actionLabel="Anexar Redação"
                  onAction={openNewDrawer}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* DRAWER ISOLADO: LANÇAR / EDITAR REDAÇÃO (estado 100% local, zero re-render nos gráficos) */}
      <EssayEditorDrawer
        open={drawerOpen}
        editingEssay={editingEssay}
        selectedStudentId={selectedStudentId}
        students={state.students}
        onClose={closeDrawer}
        onSaveEssay={addOrUpdateEssay}
        onNotify={notify}
        onPreviewImage={setLightboxImage}
      />

      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
