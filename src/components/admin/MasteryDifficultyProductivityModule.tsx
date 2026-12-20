import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownWideNarrow,
  Calendar,
  ListOrdered,
  Plus,
  Search,
  Target,
  Trash2,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import {
  MASTERY_LABELS,
  type DifficultyPlan,
  type MasteryLevel,
  type StudyScheduleItem,
} from '../../types/academic';
import { calculateProductivityIndex, suggestMasteryLevel } from '../../utils/academicMetrics';
import {
  EmptyChartState,
  GpuProgressBar,
  PORTAL_TOOLTIP_PROPS,
  PortalChartTooltip,
  masteryLevelColor,
  semanticPerformanceColor,
  useChartAnimationProps,
} from '../common/ChartPrimitives';
import { SlideOverDrawer } from '../common/SlideOverDrawer';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';
const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';

export const MASTERY_CELL_CLASSES: Record<MasteryLevel, string> = {
  1: 'bg-slate-100/90 dark:bg-[#1B2436]/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.08]',
  2: 'bg-red-50 dark:bg-red-950/35 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900/60',
  3: 'bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60',
  4: 'bg-cyan-50 dark:bg-cyan-950/35 text-cyan-800 dark:text-cyan-300 border-cyan-200 dark:border-cyan-900/60',
  5: 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900/60',
  6: 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60',
};

export function MasteryMapModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, upsertMastery, notify } = usePortal();
  const activeStudent =
    state.students.find((s) => s.id === selectedStudentId) ?? state.students[0];
  const [subjectId, setSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<'curricular' | 'priority'>('curricular');

  const subject = state.subjects.find((s) => s.id === subjectId) ?? state.subjects[0];
  const masteryByTopic = useMemo(() => {
    return new Map(
      state.mastery
        .filter((m) => m.studentId === activeStudent?.id)
        .map((m) => [m.topicId, m])
    );
  }, [state.mastery, activeStudent]);

  const visibleTopics = useMemo(() => {
    if (!subject) return [];
    const filtered = subject.topics.filter((t) =>
      !search.trim() ? true : t.title.toLowerCase().includes(search.toLowerCase())
    );
    if (sortMode === 'priority') {
      return [...filtered].sort((a, b) => {
        const lvlA = masteryByTopic.get(a.id)?.masteryLevel ?? 1;
        const lvlB = masteryByTopic.get(b.id)?.masteryLevel ?? 1;
        return lvlA - lvlB;
      });
    }
    return filtered;
  }, [subject, search, sortMode, masteryByTopic]);

  if (!activeStudent || !subject) return null;

  const setTopicLevel = (topicId: string, level: MasteryLevel) => {
    const ex = masteryByTopic.get(topicId);
    upsertMastery({
      studentId: activeStudent.id,
      subjectId: subject.id,
      topicId,
      studyDate: ex?.studyDate ?? new Date().toISOString().slice(0, 10),
      lessonsCount: ex?.lessonsCount ?? 1,
      questionsDone: ex?.questionsDone ?? 0,
      questionsCorrect: ex?.questionsCorrect ?? 0,
      masteryLevel: level,
      manualOverride: true,
      difficultyRating: level <= 2 ? 'Alta' : level <= 4 ? 'Média' : 'Baixa',
      needsReview: level <= 3,
      pedagogicalComment: ex?.pedagogicalComment ?? '',
      recommendations: ex?.recommendations ?? '',
      isPublished: true,
    });
    notify(`Domínio atualizado para Nível ${level} (${MASTERY_LABELS[level]})`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Mapa de Domínio — {activeStudent.fullName}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Ajuste o nível (1–6) via slider ou clique direto. O diagnóstico manual nunca é sobrescrito.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Selecionar disciplina no mapa de domínio"
            value={subject.id}
            onChange={(e) => setSubjectId(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111827] text-sm text-[#0F172A] dark:text-[#F8FAFC]"
          >
            {state.subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name} ({sub.topics.length})
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-52">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Buscar assunto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar assunto..."
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>

          <button
            type="button"
            onClick={() => setSortMode((m) => (m === 'curricular' ? 'priority' : 'curricular'))}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111827] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {sortMode === 'curricular' ? (
              <>
                <ListOrdered className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
                Ordem curricular
              </>
            ) : (
              <>
                <ArrowDownWideNarrow className="w-4 h-4 text-amber-500" />
                Prioridades / Menor domínio
              </>
            )}
          </button>
        </div>
      </div>

      {/* Legenda dos 6 Níveis */}
      <div className="flex flex-wrap gap-2 text-xs">
        {([1, 2, 3, 4, 5, 6] as MasteryLevel[]).map((lvl) => (
          <span
            key={lvl}
            className={`px-2.5 py-1 rounded-lg border font-medium ${MASTERY_CELL_CLASSES[lvl]}`}
          >
            {lvl}. {MASTERY_LABELS[lvl]}
          </span>
        ))}
      </div>

      {/* Grade Heatmap Interativa com Slider + Botões */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {visibleTopics.map((topic) => {
          const rec = masteryByTopic.get(topic.id);
          const level: MasteryLevel = rec?.masteryLevel ?? 1;
          const autoSuggested = rec
            ? suggestMasteryLevel(rec.questionsDone, rec.questionsCorrect)
            : 1;
          const pct =
            rec && rec.questionsDone > 0
              ? Math.round((rec.questionsCorrect / rec.questionsDone) * 100)
              : null;

          return (
            <div
              key={topic.id}
              className={`rounded-2xl border p-4 space-y-3 color-transition ${MASTERY_CELL_CLASSES[level]}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-bold leading-snug">{topic.title}</div>
                <span className="font-mono text-xs font-bold tabular-nums shrink-0">N{level}/6</span>
              </div>

              <GpuProgressBar
                value={level}
                max={6}
                color={masteryLevelColor(level)}
                heightClass="h-1.5"
                trackClassName="bg-black/10 dark:bg-white/10"
                label={`Domínio de ${topic.title}: nível ${level} de 6`}
              />

              <div className="text-[11px] opacity-90 flex flex-wrap gap-x-2">
                <span>{MASTERY_LABELS[level]}</span>
                {pct !== null && (
                  <>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {rec?.questionsCorrect}/{rec?.questionsDone} ({pct}%)
                    </span>
                  </>
                )}
                {rec?.manualOverride && (
                  <>
                    <span>·</span>
                    <span>Manual (sugestão N{autoSuggested})</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <input
                  type="range"
                  aria-label={`Nível de domínio de ${topic.title}`}
                  min={1}
                  max={6}
                  step={1}
                  value={level}
                  onChange={(e) => setTopicLevel(topic.id, Number(e.target.value) as MasteryLevel)}
                  className="flex-1 h-2 cursor-pointer"
                />
                <div className="flex items-center gap-1">
                  {([1, 2, 3, 4, 5, 6] as MasteryLevel[]).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTopicLevel(topic.id, n)}
                      aria-label={`Definir ${topic.title} como nível ${n}: ${MASTERY_LABELS[n]}`}
                      className={`w-7 h-7 rounded-md text-[11px] font-mono font-bold ui-press cursor-pointer border ${
                        level === n
                          ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white border-[#241EA8] dark:border-[#3B49DF]'
                          : 'bg-white/75 dark:bg-[#090E1A]/40 border-current/20 hover:bg-white dark:hover:bg-[#090E1A]/70'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DifficultyMapModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addDifficulty, updateDifficulty, deleteDifficulty, notify } = usePortal();
  const defaultSt = selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [studentId, setStudentId] = useState(defaultSt);
  const [subjectId, setSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [priority, setPriority] = useState<DifficultyPlan['priority']>('Alta');
  const [problemDescription, setProblemDescription] = useState('');
  const [revisionPlan, setRevisionPlan] = useState('');
  const [reassessmentDue, setReassessmentDue] = useState('2027-06-20');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !problemDescription.trim() || !revisionPlan.trim()) return;
    addDifficulty({
      studentId: sid,
      subjectId,
      priority,
      problemDescription: problemDescription.trim(),
      revisionPlan: revisionPlan.trim(),
      reassessmentDue,
      postRevisionResult: '',
      status: 'Identificada',
      isPublished: true,
    });
    notify('Plano de revisão salvo e publicado para o aluno');
    setProblemDescription('');
    setRevisionPlan('');
    setDrawerOpen(false);
  };

  const rows = state.difficulties.filter(
    (d) => selectedStudentId === 'all' || d.studentId === selectedStudentId
  );

  const autoDetected = state.mastery.filter(
    (m) =>
      m.masteryLevel <= 2 &&
      m.questionsDone > 0 &&
      (selectedStudentId === 'all' || m.studentId === selectedStudentId)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Mapa de Dificuldades e Revisões
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Conteúdos críticos, prioridades pedagógicas e planos estruturados de recuperação.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 ui-interactive cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Novo Plano de Revisão
        </button>
      </div>

      {autoDetected.length > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-4 space-y-2">
          <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
            Conteúdos com baixo aproveitamento detectados automaticamente ({autoDetected.length})
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-amber-800 dark:text-amber-300">
            {autoDetected.map((m) => {
              const sub = state.subjects.find((s) => s.id === m.subjectId);
              const top = sub?.topics.find((t) => t.id === m.topicId);
              const pct = Math.round((m.questionsCorrect / m.questionsDone) * 100);
              return (
                <span key={m.id}>
                  {sub?.name} — {top?.title} ({pct}%)
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-3">
        {rows.map((d) => {
          const st = state.students.find((s) => s.id === d.studentId);
          const sub = state.subjects.find((s) => s.id === d.subjectId);
          return (
            <div key={d.id} className={`${CARD_CLASS} p-4 sm:p-5 space-y-2`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs flex flex-wrap items-center gap-2">
                  <span
                    className={`font-bold ${
                      d.priority === 'Urgente'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {d.priority}
                  </span>
                  <span>·</span>
                  <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    {st?.fullName} — {sub?.name}
                  </span>
                  <span>·</span>
                  <span className="font-mono text-slate-500 dark:text-[#94A3B8]">
                    Reavaliação: {d.reassessmentDue}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Situação da dificuldade"
                    value={d.status}
                    onChange={(e) => {
                      updateDifficulty(d.id, { status: e.target.value as DifficultyPlan['status'] });
                      notify('Status do plano atualizado');
                    }}
                    className="min-h-[38px] px-2.5 py-1 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-xs"
                  >
                    <option value="Identificada">Identificada</option>
                    <option value="Em revisão">Em revisão</option>
                    <option value="Reavaliada">Reavaliada</option>
                    <option value="Superada">Superada</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      deleteDifficulty(d.id);
                      notify('Plano de revisão removido');
                    }}
                    aria-label="Excluir dificuldade"
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <p className="text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                Problema: {d.problemDescription}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Plano de revisão: {d.revisionPlan}
              </p>
              {d.postRevisionResult && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Resultado pós-revisão: {d.postRevisionResult}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Novo Plano de Recuperação"
        subtitle="Defina a lacuna identificada e a estratégia prática de revisão."
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="diff-drawer-form"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer"
            >
              Criar Plano
            </button>
          </div>
        }
      >
        <form id="diff-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="df-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Aluno
              </label>
              <select
                id="df-st"
                value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
                disabled={selectedStudentId !== 'all'}
                onChange={(e) => setStudentId(e.target.value)}
                className={INPUT_CLASS}
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="df-sub" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Disciplina
              </label>
              <select
                id="df-sub"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className={INPUT_CLASS}
              >
                {state.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>{sub.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="df-prio" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Prioridade
              </label>
              <select
                id="df-prio"
                value={priority}
                onChange={(e) => setPriority(e.target.value as DifficultyPlan['priority'])}
                className={INPUT_CLASS}
              >
                <option value="Urgente">Urgente</option>
                <option value="Alta">Alta</option>
                <option value="Média">Média</option>
                <option value="Baixa">Baixa</option>
              </select>
            </div>
            <div>
              <label htmlFor="df-due" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Prazo de reavaliação
              </label>
              <input
                id="df-due"
                type="date"
                value={reassessmentDue}
                onChange={(e) => setReassessmentDue(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label htmlFor="df-prob" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Descrição do erro recorrente / lacuna *
            </label>
            <textarea
              id="df-prob"
              rows={2}
              required
              value={problemDescription}
              onChange={(e) => setProblemDescription(e.target.value)}
              placeholder="Ex.: Dificuldade na montagem de circuitos mistos e associação de resistores"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>
          <div>
            <label htmlFor="df-plan" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Plano estruturado de revisão *
            </label>
            <textarea
              id="df-plan"
              rows={2}
              required
              value={revisionPlan}
              onChange={(e) => setRevisionPlan(e.target.value)}
              placeholder="Ex.: Revisar teoria + 25 questões graduadas ENEM/Fuvest até sexta-feira"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

export function ProductivityModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state } = usePortal();
  const chartAnim = useChartAnimationProps();
  const studentsToShow =
    selectedStudentId === 'all'
      ? state.students.filter((s) => s.status === 'active')
      : state.students.filter((s) => s.id === selectedStudentId);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Índice de Produtividade Acadêmica
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
          Pesos renormalizados automaticamente para jamais penalizar atividades não propostas.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {studentsToShow.map((st) => {
          const prod = calculateProductivityIndex({
            questions: state.questions.filter((q) => q.studentId === st.id),
            essays: state.essays.filter((e) => e.studentId === st.id),
            readings: state.readings.filter((r) => r.studentId === st.id),
            activities: state.activities.filter((a) => a.studentId === st.id),
            goals: state.goals.filter((g) => g.studentId === st.id),
            attendance: state.attendance.filter((a) => a.studentId === st.id),
            settings: state.settings,
          });
          const chartRows = prod.breakdown
            .filter((b) => b.score !== null)
            .map((b) => ({
              name: b.label,
              pontuacao: b.score ?? 0,
              color: semanticPerformanceColor(b.score ?? 0),
            }));

          return (
            <div key={st.id} className={`${CARD_CLASS} p-5 space-y-4 min-w-0`}>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/[0.08] pb-3">
                <div>
                  <div className="font-mono text-xs text-[#241EA8] dark:text-[#818CF8]">
                    {st.studentCode}
                  </div>
                  <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    {st.fullName}
                  </h3>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Índice Geral</div>
                  <div className="text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {prod.index !== null ? `${prod.index}/100` : '—'}
                  </div>
                </div>
              </div>

              {chartRows.length === 0 ? (
                <EmptyChartState title="Sem entregas registradas" />
              ) : (
                <div className="h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartRows} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit="%" />} />
                      <Bar dataKey="pontuacao" name="Pontuação" radius={[6, 6, 0, 0]} {...chartAnim}>
                        {chartRows.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {prod.breakdown.map((b) => (
                  <div
                    key={b.key}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#090E1A]/60 border border-slate-200/80 dark:border-white/[0.06]"
                  >
                    <div className="text-slate-500 dark:text-[#94A3B8]">{b.label}</div>
                    <div className="font-mono font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">
                      {b.score !== null ? `${b.score}%` : 'Não proposto'}
                    </div>
                    <div className="text-[10px] text-slate-400">Peso efetivo: {b.weightUsed}%</div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function GoalsPlanningModule({ selectedStudentId }: { selectedStudentId: string }) {
  const {
    state,
    addGoal,
    updateGoalProgress,
    deleteGoal,
    addSchedule,
    updateScheduleStatus,
    deleteSchedule,
    notify,
  } = usePortal();
  const defaultSt = selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [studentId, setStudentId] = useState(defaultSt);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('100');
  const [goalUnit, setGoalUnit] = useState('questões');
  const [goalDue, setGoalDue] = useState('2027-06-30');

  const [schSub, setSchSub] = useState(state.subjects[0]?.id ?? '');
  const [schDate, setSchDate] = useState('2027-05-26');
  const [schMin, setSchMin] = useState('60');
  const [schPriority, setSchPriority] = useState<StudyScheduleItem['priority']>('Alta');
  const [schNotes, setSchNotes] = useState('');

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !goalTitle.trim()) return;
    addGoal({
      studentId: sid,
      title: goalTitle.trim(),
      category: 'Acadêmica',
      targetValue: Math.max(1, Number(goalTarget) || 100),
      currentValue: 0,
      unit: goalUnit.trim() || 'pts',
      dueDate: goalDue,
      status: 'Em andamento',
      isPublished: true,
    });
    notify('Meta individual criada e publicada');
    setGoalTitle('');
  };

  const handleAddSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !schSub) return;
    addSchedule({
      studentId: sid,
      subjectId: schSub,
      scheduledDate: schDate,
      estimatedMinutes: Math.max(15, Number(schMin) || 60),
      priority: schPriority,
      status: 'Planejado',
      notes: schNotes.trim() || 'Sessão de estudo orientado',
      isPublished: true,
    });
    notify('Sessão de estudo agendada');
    setSchNotes('');
  };

  const goals = state.goals.filter(
    (g) => selectedStudentId === 'all' || g.studentId === selectedStudentId
  );
  const schedules = state.schedules
    .filter((s) => selectedStudentId === 'all' || s.studentId === selectedStudentId)
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Metas Individuais e Planejamento
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
          Defina metas mensuráveis e organize a rotina semanal de estudos.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="space-y-4">
          <form onSubmit={handleAddGoal} className={`${CARD_CLASS} p-5 space-y-3`}>
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              <Target className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
              Nova Meta Individual
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                aria-label="Aluno da meta"
                value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
                disabled={selectedStudentId !== 'all'}
                onChange={(e) => setStudentId(e.target.value)}
                className={INPUT_CLASS}
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName}</option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Prazo da meta"
                value={goalDue}
                onChange={(e) => setGoalDue(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <input
              type="text"
              required
              aria-label="Título da meta"
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="Ex.: Resolver 150 questões de Física até junho *"
              className={INPUT_CLASS}
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                aria-label="Valor alvo"
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                placeholder="Alvo"
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
              <input
                type="text"
                aria-label="Unidade"
                value={goalUnit}
                onChange={(e) => setGoalUnit(e.target.value)}
                placeholder="Unidade"
                className={INPUT_CLASS}
              />
              <button
                type="submit"
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold inline-flex items-center justify-center gap-1 ui-interactive cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Criar
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {goals.map((g) => {
              const pct = Math.min(100, Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100));
              const st = state.students.find((s) => s.id === g.studentId);
              return (
                <div key={g.id} className={`${CARD_CLASS} p-4 space-y-2.5`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        {st?.fullName} · Prazo: {g.dueDate} · {g.status}
                      </div>
                      <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{g.title}</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        deleteGoal(g.id);
                        notify('Meta excluída');
                      }}
                      aria-label={`Excluir meta ${g.title}`}
                      className="text-slate-400 hover:text-red-600 cursor-pointer p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <GpuProgressBar
                    value={pct}
                    max={100}
                    heightClass="h-2"
                    label={`Progresso da meta ${g.title}`}
                  />
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-slate-600 dark:text-slate-300">
                      {g.currentValue} / {g.targetValue} {g.unit} ({pct}%)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        updateGoalProgress(
                          g.id,
                          Math.min(g.targetValue, Math.round(g.currentValue + g.targetValue * 0.1))
                        );
                        notify('Progresso da meta atualizado');
                      }}
                      className="text-[#241EA8] dark:text-[#818CF8] font-sans font-semibold hover:underline cursor-pointer"
                    >
                      +10% Progresso
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-4">
          <form onSubmit={handleAddSchedule} className={`${CARD_CLASS} p-5 space-y-3`}>
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              <Calendar className="w-4 h-4 text-cyan-500" />
              Agendar Sessão de Estudo
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                aria-label="Disciplina agendada"
                value={schSub}
                onChange={(e) => setSchSub(e.target.value)}
                className={INPUT_CLASS}
              >
                {state.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>{sub.name}</option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Data da sessão"
                value={schDate}
                onChange={(e) => setSchDate(e.target.value)}
                className={INPUT_CLASS}
              />
              <input
                type="number"
                aria-label="Tempo estimado em minutos"
                value={schMin}
                onChange={(e) => setSchMin(e.target.value)}
                placeholder="Min"
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                aria-label="Detalhes do estudo"
                value={schNotes}
                onChange={(e) => setSchNotes(e.target.value)}
                placeholder="Assunto e lista de exercícios..."
                className={`sm:col-span-6 ${INPUT_CLASS}`}
              />
              <select
                aria-label="Prioridade"
                value={schPriority}
                onChange={(e) => setSchPriority(e.target.value as StudyScheduleItem['priority'])}
                className={`sm:col-span-3 ${INPUT_CLASS}`}
              >
                <option value="Alta">Alta</option>
                <option value="Média">Média</option>
                <option value="Baixa">Baixa</option>
              </select>
              <button
                type="submit"
                className="sm:col-span-3 min-h-[44px] px-3 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold ui-interactive cursor-pointer"
              >
                Agendar
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            {schedules.map((sc) => {
              const sub = state.subjects.find((s) => s.id === sc.subjectId);
              const st = state.students.find((s) => s.id === sc.studentId);
              return (
                <div
                  key={sc.id}
                  className={`${CARD_CLASS} p-4 flex items-center justify-between gap-3`}
                >
                  <div>
                    <div className="text-xs font-mono text-slate-500 dark:text-[#94A3B8]">
                      {sc.scheduledDate} · {sc.estimatedMinutes} min · Prioridade {sc.priority}
                    </div>
                    <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {sub?.name} — {st?.fullName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#94A3B8]">{sc.notes}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Status do agendamento"
                      value={sc.status}
                      onChange={(e) => {
                        updateScheduleStatus(sc.id, e.target.value as StudyScheduleItem['status']);
                        notify('Status da sessão atualizado');
                      }}
                      className="min-h-[38px] px-2.5 py-1 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-xs"
                    >
                      <option value="Planejado">Planejado</option>
                      <option value="Em execução">Em execução</option>
                      <option value="Concluído">Concluído</option>
                      <option value="Reagendado">Reagendado</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        deleteSchedule(sc.id);
                        notify('Sessão removida');
                      }}
                      aria-label="Excluir sessão"
                      className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
