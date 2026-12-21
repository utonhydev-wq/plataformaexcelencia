import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  BookOpenCheck,
  Database,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import type { AttendanceStatus, QuestionLog } from '../../types/academic';
import { calculateAttendanceStats } from '../../utils/academicMetrics';
import {
  EmptyChartState,
  PORTAL_TOOLTIP_PROPS,
  PortalChartTooltip,
  semanticPerformanceColor,
  semanticPerformanceTextClass,
  useChartAnimationProps,
} from '../common/ChartPrimitives';
import { RowActionsMenu } from '../common/RowActionsMenu';
import { SlideOverDrawer } from '../common/SlideOverDrawer';
import {
  QuestionBankAdminModule,
  type QuestionBankAdminSubTab,
} from './QuestionBankAdminModule';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';
const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';

export function QuestionsModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addQuestionLog, deleteQuestionLog, notify } = usePortal();
  const chartAnim = useChartAnimationProps();
  const defaultSt =
    selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [activeSubTab, setActiveSubTab] = useState<QuestionBankAdminSubTab>('bank');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [studentId, setStudentId] = useState(defaultSt);
  const [subjectId, setSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [topicId, setTopicId] = useState('');
  const [logDate, setLogDate] = useState(new Date().toISOString().slice(0, 10));
  const [totalQuestions, setTotalQuestions] = useState(20);
  const [correctAnswers, setCorrectAnswers] = useState(16);
  const [difficulty, setDifficulty] = useState<QuestionLog['difficulty']>('Média');
  const [sourceBoard, setSourceBoard] = useState('ENEM');
  const [observations, setObservations] = useState('');

  const selectedSubject = state.subjects.find((s) => s.id === subjectId);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    const total = Math.max(1, totalQuestions);
    const correct = Math.min(total, Math.max(0, correctAnswers));
    if (!sid || !subjectId) return;
    addQuestionLog({
      studentId: sid,
      subjectId,
      topicId: topicId || undefined,
      logDate,
      totalQuestions: total,
      correctAnswers: correct,
      difficulty,
      sourceBoard: sourceBoard.trim() || 'ENEM',
      observations: observations.trim(),
      isPublished: true,
    });
    notify('Lote de questões registrado e Mapa de Domínio atualizado');
    setObservations('');
    setDrawerOpen(false);
  };

  const rows = state.questions.filter(
    (q) => selectedStudentId === 'all' || q.studentId === selectedStudentId
  );

  const byDifficulty = useMemo(() => {
    const levels: QuestionLog['difficulty'][] = ['Fácil', 'Média', 'Difícil', 'Mista'];
    return levels.map((lvl) => {
      const subset = rows.filter((r) => r.difficulty === lvl);
      const tot = subset.reduce((a, b) => a + b.totalQuestions, 0);
      const cor = subset.reduce((a, b) => a + b.correctAnswers, 0);
      const pct = tot > 0 ? Math.round((cor / tot) * 100) : 0;
      return {
        name: lvl,
        questoes: tot,
        aproveitamento: pct,
        color: semanticPerformanceColor(pct),
      };
    });
  }, [rows]);

  const byMonth = useMemo(() => {
    const map = new Map<string, { tot: number; cor: number }>();
    rows.forEach((r) => {
      const ym = r.logDate.slice(0, 7);
      const cur = map.get(ym) ?? { tot: 0, cor: 0 };
      cur.tot += r.totalQuestions;
      cur.cor += r.correctAnswers;
      map.set(ym, cur);
    });
    const sorted = Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    return sorted.map(([ym, v], idx) => {
      const prevTot = idx > 0 ? sorted[idx - 1][1].tot : null;
      return {
        mes: ym,
        feitas: v.tot,
        acertos: v.cor,
        erros: v.tot - v.cor,
        deltaVolume: prevTot !== null ? v.tot - prevTot : undefined,
      };
    });
  }, [rows]);

  const previewPct = totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 100) : 0;

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Banco de Questões ENEM &amp; Gerador IA
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Gere questões inéditas com IA, importe provas oficiais (2009–2023), envie listas aos alunos e acompanhe lotes.
          </p>
        </div>
        {activeSubTab === 'logs' && (
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 ui-interactive cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Registrar Questões
          </button>
        )}
      </div>

      {/* Sub-abas da seção Questões */}
      <div
        role="tablist"
        aria-label="Seções do Banco de Questões"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-white/[0.08] pb-3"
      >
        {(
          [
            { id: 'ai', label: 'Gerar com IA', icon: Sparkles },
            { id: 'import', label: 'Importar ENEM Oficial', icon: BookOpenCheck },
            { id: 'bank', label: 'Banco Geral', icon: Database },
            { id: 'logs', label: 'Lotes & Gráficos', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveSubTab(tab.id)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer color-transition ${
                isActive
                  ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white'
                  : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeSubTab !== 'logs' ? (
        <QuestionBankAdminModule
          selectedStudentId={selectedStudentId}
          activeTab={activeSubTab}
        />
      ) : (
        <>
      {rows.length === 0 ? (
        <EmptyChartState
          title="Nenhum lote de questões registrado"
          description="Lance o primeiro bloco de exercícios para acompanhar volume e aproveitamento por dificuldade."
          actionLabel="Registrar Questões"
          onAction={() => setDrawerOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className={`${CARD_CLASS} p-5 min-w-0`}>
            <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Volume Mensal (Acertos vs. Erros)
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
              Total de questões resolvidas por período
            </p>
            <div className="h-64 sm:h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byMonth} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    {...PORTAL_TOOLTIP_PROPS}
                    content={<PortalChartTooltip unit=" q" showDeltaKey="deltaVolume" />}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="acertos" name="Acertos" stackId="a" fill="#22C55E" {...chartAnim} />
                  <Bar
                    dataKey="erros"
                    name="Erros"
                    stackId="a"
                    fill="#EF4444"
                    radius={[6, 6, 0, 0]}
                    {...chartAnim}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={`${CARD_CLASS} p-5 min-w-0`}>
            <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Aproveitamento por Dificuldade
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
              Cores semânticas: Verde ≥ 80% · Âmbar 60–79% · Vermelho &lt; 60%
            </p>
            <div className="h-64 sm:h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byDifficulty} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit="%" />} />
                  <Bar dataKey="aproveitamento" name="Aproveitamento" radius={[6, 6, 0, 0]} {...chartAnim}>
                    {byDifficulty.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      <section className={`${CARD_CLASS} overflow-visible`}>
        {rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-[#94A3B8]">
            Nenhum lote de questões registrado para o filtro atual.
          </div>
        ) : (
          <div className="w-full">
            <div className="hidden sm:flex items-center justify-between gap-4 px-5 py-2.5 border-b border-slate-200/80 dark:border-white/[0.06] text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
              <span className="flex-1 min-w-0">Disciplina / Aluno</span>
              <div className="shrink-0 flex items-center gap-5">
                <span className="w-24 text-right">Data</span>
                <span className="w-24 text-right">Acertos</span>
                <span className="w-10 text-right">
                  <span className="sr-only">Ações</span>
                </span>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {rows.map((q) => {
                const st = state.students.find((s) => s.id === q.studentId);
                const sub = state.subjects.find((s) => s.id === q.subjectId);
                const top = sub?.topics.find((t) => t.id === q.topicId);
                const pct = Math.round((q.correctAnswers / q.totalQuestions) * 100);
                const cleanName = (st?.fullName ?? '—').replace(' (Demo)', '');
                return (
                  <div
                    key={q.id}
                    className="px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-3 sm:gap-4 w-full hover:bg-slate-50/60 dark:hover:bg-[#1B2436]/40 color-transition last:rounded-b-2xl"
                  >
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {sub?.name ?? 'Disciplina'}
                        {top ? ` · ${top.title}` : ''}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                        {cleanName} · {q.sourceBoard} ({q.difficulty})
                      </div>
                      <div className="sm:hidden font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        {q.logDate}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2.5 sm:gap-5">
                      <span className="hidden sm:inline w-24 text-right font-mono text-xs text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                        {q.logDate}
                      </span>
                      <div className="sm:w-24 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className={`text-xs sm:text-sm font-bold ${semanticPerformanceTextClass(pct)}`}>
                          {pct}%
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          {q.correctAnswers}/{q.totalQuestions}
                        </div>
                      </div>
                      <RowActionsMenu
                        label={`Ações para lote de questões de ${sub?.name ?? 'disciplina'}`}
                        isOpen={openMenuId === q.id}
                        onToggle={() => setOpenMenuId((prev) => (prev === q.id ? null : q.id))}
                        onClose={() => setOpenMenuId(null)}
                        items={[
                          {
                            id: 'delete',
                            label: 'Excluir registro',
                            icon: <Trash2 className="w-4 h-4" />,
                            tone: 'danger',
                            onClick: () => {
                              deleteQuestionLog(q.id);
                              notify('Registro de questões removido');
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
      </section>
        </>
      )}

      {/* Slide-over: Registrar Questões */}
      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Registrar Lote de Questões"
        subtitle="O aproveitamento atualiza automaticamente o Mapa de Domínio do assunto."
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
              form="questions-drawer-form"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer"
            >
              Salvar Questões
            </button>
          </div>
        }
      >
        <form id="questions-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="q-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Aluno
              </label>
              <select
                id="q-st"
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
              <label htmlFor="q-date" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Data
              </label>
              <input
                id="q-date"
                type="date"
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="q-sub" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Disciplina
              </label>
              <select
                id="q-sub"
                value={subjectId}
                onChange={(e) => {
                  setSubjectId(e.target.value);
                  setTopicId('');
                }}
                className={INPUT_CLASS}
              >
                {state.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>{sub.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="q-top" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Assunto
              </label>
              <select
                id="q-top"
                value={topicId}
                onChange={(e) => setTopicId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Geral da disciplina</option>
                {selectedSubject?.topics.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090E1A]/50 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">Acertos no lote</span>
              <span className={`font-mono font-extrabold tabular-nums ${semanticPerformanceTextClass(previewPct)}`}>
                {correctAnswers} / {totalQuestions} ({previewPct}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="q-tot" className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                  Total de questões
                </label>
                <input
                  id="q-tot"
                  type="number"
                  min={1}
                  value={totalQuestions}
                  onChange={(e) => {
                    const tot = Math.max(1, Number(e.target.value) || 1);
                    setTotalQuestions(tot);
                    if (correctAnswers > tot) setCorrectAnswers(tot);
                  }}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label htmlFor="q-cor" className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                  Acertos
                </label>
                <input
                  id="q-cor"
                  type="number"
                  min={0}
                  max={totalQuestions}
                  value={correctAnswers}
                  onChange={(e) =>
                    setCorrectAnswers(Math.min(totalQuestions, Math.max(0, Number(e.target.value) || 0)))
                  }
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
            </div>
            <input
              type="range"
              aria-label="Ajustar acertos pelo slider"
              min={0}
              max={totalQuestions}
              value={correctAnswers}
              onChange={(e) => setCorrectAnswers(Number(e.target.value))}
              className="w-full h-2 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="q-diff" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Dificuldade
              </label>
              <select
                id="q-diff"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as QuestionLog['difficulty'])}
                className={INPUT_CLASS}
              >
                <option value="Fácil">Fácil</option>
                <option value="Média">Média</option>
                <option value="Difícil">Difícil</option>
                <option value="Mista">Mista</option>
              </select>
            </div>
            <div>
              <label htmlFor="q-board" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Banca / Origem
              </label>
              <input
                id="q-board"
                type="text"
                value={sourceBoard}
                onChange={(e) => setSourceBoard(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label htmlFor="q-obs" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Observações (opcional)
            </label>
            <input
              id="q-obs"
              type="text"
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="Ex.: Erros concentrados em interpretação de enunciado"
              className={INPUT_CLASS}
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

export function AttendanceModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addAttendance, deleteAttendance, notify } = usePortal();
  const chartAnim = useChartAnimationProps();
  const defaultSt =
    selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [studentId, setStudentId] = useState(defaultSt);
  const [subjectId, setSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [classDate, setClassDate] = useState(new Date().toISOString().slice(0, 10));
  const [classTime, setClassTime] = useState('14:00');
  const [status, setStatus] = useState<AttendanceStatus>('Presença');
  const [contentTaught, setContentTaught] = useState('');
  const [observations, setObservations] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !subjectId || !contentTaught.trim()) return;
    addAttendance({
      studentId: sid,
      subjectId,
      classDate,
      classTime,
      status,
      contentTaught: contentTaught.trim(),
      observations: observations.trim(),
      isPublished: true,
    });
    notify(
      status === 'Falta'
        ? 'Falta registrada na aba do aluno'
        : `Frequência (${status}) registrada no diário`
    );
    setContentTaught('');
    setObservations('');
    setDrawerOpen(false);
  };

  const rows = state.attendance
    .filter((a) => selectedStudentId === 'all' || a.studentId === selectedStudentId)
    .sort((a, b) => b.classDate.localeCompare(a.classDate));

  const stats = calculateAttendanceStats(rows);
  const chartData = [
    { name: 'Presença', valor: stats.presences, color: '#22C55E' },
    { name: 'Falta', valor: stats.unjustifiedAbsences, color: '#EF4444' },
    { name: 'Falta Justificada', valor: stats.justifiedAbsences, color: '#06B6D4' },
    { name: 'Doença', valor: stats.illnessAbsences, color: '#64748B' },
    { name: 'Atraso', valor: stats.delays, color: '#F59E0B' },
    { name: 'Saída Antecipada', valor: stats.earlyDepartures, color: '#EC4899' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Frequência e Diário de Classe
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Separação rigorosa entre presenças, faltas não justificadas, justificadas e doença.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 ui-interactive cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Lançar Falta / Aula
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className={`${CARD_CLASS} p-4`}>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Frequência Efetiva</div>
          <div
            className={`text-2xl font-bold tabular-nums mt-1 ${semanticPerformanceTextClass(stats.attendanceRatePct)}`}
          >
            {stats.attendanceRatePct !== null ? `${stats.attendanceRatePct}%` : '—'}
          </div>
        </div>
        <div className={`${CARD_CLASS} p-4`}>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Presenças</div>
          <div className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {stats.presences}
          </div>
        </div>
        <div className={`${CARD_CLASS} p-4`}>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Faltas Não Justif.</div>
          <div className="text-2xl font-bold tabular-nums text-red-600 dark:text-red-400 mt-1">
            {stats.unjustifiedAbsences}
          </div>
        </div>
        <div className={`${CARD_CLASS} p-4`}>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Justif. / Doença</div>
          <div className="text-2xl font-bold tabular-nums text-cyan-600 dark:text-cyan-400 mt-1">
            {stats.justifiedAbsences + stats.illnessAbsences}
          </div>
        </div>
        <div className={`${CARD_CLASS} p-4 col-span-2 md:col-span-1`}>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Atrasos / Saídas</div>
          <div className="text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {stats.delays + stats.earlyDepartures}
          </div>
        </div>
      </div>

      {stats.unjustifiedAbsences > 0 && (
        <div className="p-3.5 rounded-2xl bg-red-50/80 dark:bg-red-950/30 border border-red-200/80 dark:border-red-900/50 flex items-center gap-3 text-xs text-red-800 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Alerta automático ativo no painel do estudante: {stats.unjustifiedAbsences} falta(s) não
            justificada(s) (última em {stats.latestAbsenceDate}).
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`lg:col-span-5 ${CARD_CLASS} p-5 min-w-0`}>
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Distribuição de Frequência
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
            Ocorrências registradas no diário de classe
          </p>
          {rows.length === 0 ? (
            <EmptyChartState
              title="Nenhuma aula registrada"
              description="Lance a primeira aula ou falta no diário."
              actionLabel="Lançar Falta / Aula"
              onAction={() => setDrawerOpen(true)}
            />
          ) : (
            <div className="h-64 sm:h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 11 }} />
                  <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" aula(s)" />} />
                  <Bar dataKey="valor" name="Ocorrências" radius={[0, 6, 6, 0]} {...chartAnim}>
                    {chartData.map((d, i) => (
                      <Cell key={i} fill={d.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className={`lg:col-span-7 ${CARD_CLASS} overflow-visible min-w-0`}>
          {rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-[#94A3B8]">
              Nenhum registro de aula encontrado.
            </div>
          ) : (
            <div className="w-full">
              <div className="hidden sm:flex items-center justify-between gap-4 px-5 py-2.5 border-b border-slate-200/80 dark:border-white/[0.06] text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
                <span className="flex-1 min-w-0">Aula / Aluno</span>
                <div className="shrink-0 flex items-center gap-4">
                  <span className="w-28 text-right">Situação</span>
                  <span className="w-10 text-right">
                    <span className="sr-only">Ações</span>
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {rows.map((a) => {
                  const st = state.students.find((s) => s.id === a.studentId);
                  const sub = state.subjects.find((s) => s.id === a.subjectId);
                  const cleanName = (st?.fullName ?? '—').replace(' (Demo)', '');
                  return (
                    <div
                      key={a.id}
                      className="px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-3 sm:gap-4 w-full hover:bg-slate-50/60 dark:hover:bg-[#1B2436]/40 color-transition last:rounded-b-2xl"
                    >
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                          {cleanName} · {sub?.name ?? 'Aula'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                          {a.contentTaught}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-[#94A3B8]">
                          <span>
                            {a.classDate} · {a.classTime}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2.5 sm:gap-4">
                        <span
                          className={`text-xs font-semibold text-right whitespace-nowrap ${
                            a.status === 'Falta'
                              ? 'text-red-600 dark:text-red-400'
                              : a.status === 'Presença'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {a.status}
                        </span>
                        <RowActionsMenu
                          label={`Ações para aula de ${cleanName}`}
                          isOpen={openMenuId === a.id}
                          onToggle={() => setOpenMenuId((prev) => (prev === a.id ? null : a.id))}
                          onClose={() => setOpenMenuId(null)}
                          items={[
                            {
                              id: 'delete',
                              label: 'Excluir registro',
                              icon: <Trash2 className="w-4 h-4" />,
                              tone: 'danger',
                              onClick: () => {
                                deleteAttendance(a.id);
                                notify('Registro de frequência removido');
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
        </div>
      </div>

      {/* Slide-over: Lançar Falta / Aula */}
      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Registrar Aula ou Falta"
        subtitle="O lançamento reflete imediatamente na frequência e na faixa de alertas do estudante."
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
              form="attendance-drawer-form"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer"
            >
              Confirmar Registro
            </button>
          </div>
        }
      >
        <form id="attendance-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="att-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Aluno
              </label>
              <select
                id="att-st"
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
              <label htmlFor="att-sub" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Disciplina
              </label>
              <select
                id="att-sub"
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="att-date" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Data
              </label>
              <input
                id="att-date"
                type="date"
                value={classDate}
                onChange={(e) => setClassDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="att-time" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Horário
              </label>
              <input
                id="att-time"
                type="time"
                value={classTime}
                onChange={(e) => setClassTime(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="att-status" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Situação
              </label>
              <select
                id="att-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                className={INPUT_CLASS}
              >
                <option value="Presença">Presença</option>
                <option value="Falta">Falta</option>
                <option value="Falta Justificada">Falta Justificada</option>
                <option value="Doença">Doença</option>
                <option value="Atraso">Atraso</option>
                <option value="Saída Antecipada">Saída Antecipada</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="att-cont" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Conteúdo ministrado *
            </label>
            <input
              id="att-cont"
              type="text"
              required
              value={contentTaught}
              onChange={(e) => setContentTaught(e.target.value)}
              placeholder="Ex.: Eletrodinâmica — Leis de Ohm e circuitos mistos"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="att-obs" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Observações / justificativa
            </label>
            <textarea
              id="att-obs"
              rows={2}
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="Anotação adicional sobre a aula ou ausência..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
