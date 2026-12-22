import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight, Bell, FileText, Image as ImageIcon, Scale, Search, Target } from 'lucide-react';
import { COMPETENCY_META, ESSAY_DIAGNOSTIC_CRITERIA } from '../../data/curriculumCatalog';
import { usePortal } from '../../services/dataStore';
import { MASTERY_LABELS, type MasteryLevel, type Student, type StudentModuleId } from '../../types/academic';
import {
  calculateAcademicAverage,
  calculateAnonymousClassBenchmark,
  calculateAttendanceStats,
  calculateEssayDelayDays,
  calculateProductivityIndex,
  calculateSubjectPerformance,
} from '../../utils/academicMetrics';
import {
  LIVE_CLASS_SUBJECT_ID,
  formatIsoDateToBr,
  mergeAttendanceWithLiveClasses,
} from '../../utils/liveClassUtils';
import { computeCombinedStudentQuestionMetrics } from '../../utils/questionBankUtils';
import { MASTERY_CELL_CLASSES } from '../admin/MasteryDifficultyProductivityModule';
import {
  EmptyChartState,
  GpuProgressBar,
  PORTAL_TOOLTIP_PROPS,
  PortalChartTooltip,
  masteryLevelColor,
  semanticPerformanceColor,
  semanticPerformanceLabel,
  semanticPerformanceTextClass,
  useChartAnimationProps,
} from '../common/ChartPrimitives';
import { StudentDashboardSkeleton } from '../common/DashboardSkeletons';
import { ImageLightbox } from '../common/ImageLightbox';
import { CustomSelect } from '../CustomSelect';
import { ReportCover2026 } from '../common/ReportCover2026';
import { StudentQuestionBankView } from './StudentQuestionBankView';

const MONTH_OPTIONS = [
  { value: 'all', label: 'Todo o ciclo 2027' },
  { value: '2027-01', label: 'Janeiro 2027' },
  { value: '2027-02', label: 'Fevereiro 2027' },
  { value: '2027-03', label: 'Março 2027' },
  { value: '2027-04', label: 'Abril 2027' },
  { value: '2027-05', label: 'Maio 2027' },
  { value: '2027-06', label: 'Junho 2027' },
];

export function StudentDashboardView({
  student,
  onNavigate,
}: {
  student: Student;
  onNavigate: (m: StudentModuleId) => void;
}) {
  const { state, studentQuestionRecords, isLoadingData } = usePortal();
  const chartAnim = useChartAnimationProps();
  const [selectedMonth, setSelectedMonth] = useState<string>('all');

  const matchMonth = (iso: string) => selectedMonth === 'all' || iso.startsWith(selectedMonth);

  // Estritamente dados publicados do próprio aluno filtrados pelo mês escolhido
  const assess = state.assessments.filter(
    (a) => a.studentId === student.id && a.isPublished && matchMonth(a.assessmentDate)
  );
  const essays = state.essays
    .filter((e) => e.studentId === student.id && e.isPublished && matchMonth(e.sentAt))
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  const attendanceAll = mergeAttendanceWithLiveClasses(
    state.attendance.filter((a) => a.studentId === student.id && a.isPublished),
    state.liveClasses,
    state.liveClassAttendances,
    [student]
  );
  const attendance = attendanceAll.filter((a) => matchMonth(a.classDate));
  const publishedManualQuestions = state.questions.filter(
    (q) => q.studentId === student.id && q.isPublished
  );
  const goals = state.goals.filter((g) => g.studentId === student.id && g.isPublished);
  const notices = state.notices.filter(
    (n) => n.isPublished && (n.studentId === null || n.studentId === student.id)
  );

  const acad = calculateAcademicAverage(assess, essays, state.settings);
  const att = calculateAttendanceStats(attendance);
  const combinedQuestionMetrics = computeCombinedStudentQuestionMetrics({
    manualLogs: publishedManualQuestions,
    studentQuestionRecords,
    studentIds: [student.id, student.authUid],
    monthPrefix: selectedMonth,
  });
  const totalQuestionsMonth = combinedQuestionMetrics.totalQuestions;
  const questionsAccPct = combinedQuestionMetrics.accuracyPct;
  const unreadNotices = notices.filter((n) => !n.readByStudentIds.includes(student.id));

  // Série unificada de evolução (avaliações em % + redações convertidas para %)
  const evolutionSeries = useMemo(() => {
    const points: { date: string; label: string; scorePct: number; origin: string }[] = [];
    assess.forEach((a) => {
      points.push({
        date: a.assessmentDate,
        label: a.assessmentDate.slice(5),
        scorePct: Math.round((a.score / Math.max(1, a.maxScore)) * 100),
        origin: a.title,
      });
    });
    essays
      .filter((e) => e.isDelivered && !e.isAnnulled)
      .forEach((e) => {
        points.push({
          date: e.sentAt.slice(0, 10),
          label: e.sentAt.slice(5, 10),
          scorePct: Math.round(e.totalScore / 10),
          origin: `Redação (${e.totalScore}/1000)`,
        });
      });

    points.sort((a, b) => a.date.localeCompare(b.date));
    return points.map((p, idx) => ({
      ...p,
      delta: idx > 0 ? p.scorePct - points[idx - 1].scorePct : 0,
    }));
  }, [assess, essays]);

  const firstName = student.fullName.replace(' (Demo)', '').split(' ')[0];

  if (isLoadingData) {
    return <StudentDashboardSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho simples com saudação, código e seletor de mês */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Olá, {firstName}
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5 flex flex-wrap items-center gap-x-2">
            <span className="font-mono font-semibold text-[#241EA8] dark:text-[#7C86FF]">
              {student.studentCode}
            </span>
            <span aria-hidden="true">·</span>
            <span>{student.targetCourse}</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <label htmlFor="st-month-filter" className="sr-only">
            Selecionar mês
          </label>
          <CustomSelect
            id="st-month-filter"
            aria-label="Selecionar mês"
            value={selectedMonth}
            onChange={setSelectedMonth}
            options={MONTH_OPTIONS}
            className="w-full sm:w-52 !bg-white dark:!bg-[#111827] !border-slate-200 dark:!border-white/[0.08] text-xs sm:text-sm font-medium"
          />
        </div>
      </section>

      {/* Aviso discreto exibido apenas quando houver falta sem justificativa no período */}
      {att.unjustifiedAbsences > 0 && (
        <section
          role="alert"
          className="rounded-2xl border border-amber-200/80 dark:border-amber-800/45 bg-amber-50/75 dark:bg-amber-950/25 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <p className="text-xs sm:text-sm text-amber-950 dark:text-amber-100 leading-snug">
              {att.unjustifiedAbsences === 1
                ? `Você tem 1 falta sem justificativa (em ${formatIsoDateToBr(att.latestAbsenceDate)}). Confira na sua frequência para acompanhar o conteúdo.`
                : `Você tem ${att.unjustifiedAbsences} faltas sem justificativa (última em ${formatIsoDateToBr(att.latestAbsenceDate)}). Confira na sua frequência para acompanhar o conteúdo.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('s_attendance')}
            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-300/80 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer color-transition self-start sm:self-auto"
          >
            Ver frequência
          </button>
        </section>
      )}

      {/* 4 cards de KPI enxutos — entrada escalonada sutil (0/40/80/120ms) apenas no mount inicial */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className="kpi-stagger bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
          style={{ animationDelay: '0ms' }}
        >
          <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">Média Geral</div>
          <div
            className={`text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${semanticPerformanceTextClass(
              acad.overallPct
            )}`}
          >
            {acad.overallPct !== null ? `${acad.overallPct}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
            Avaliações + Redações
          </div>
        </div>

        <div
          className="kpi-stagger bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
          style={{ animationDelay: '40ms' }}
        >
          <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">Redação</div>
          <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC] mt-2">
            {acad.essaysAvgScore ?? '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
            {essays.length} corrigida(s)
          </div>
        </div>

        <div
          className="kpi-stagger bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
          style={{ animationDelay: '80ms' }}
        >
          <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">Frequência</div>
          <div
            className={`text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${semanticPerformanceTextClass(
              att.attendanceRatePct
            )}`}
          >
            {att.attendanceRatePct !== null ? `${att.attendanceRatePct}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
            {att.presences} presença(s)
          </div>
        </div>

        <div
          className="kpi-stagger bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
          style={{ animationDelay: '120ms' }}
        >
          <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
            Questões no Mês
          </div>
          <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC] mt-2">
            {totalQuestionsMonth}
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
            {questionsAccPct !== null ? `${questionsAccPct}% de acerto` : 'Sem registros'}
          </div>
        </div>
      </section>

      {/* 2 blocos principais lado a lado: Evolução + Próximas Metas / Avisos Recentes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 min-w-0 bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Evolução Acadêmica
              </h3>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                Aproveitamento consolidado (%) das avaliações e redações no período selecionado
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('s_performance')}
              className="text-xs font-semibold text-[#241EA8] dark:text-[#7C86FF] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              Detalhes
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-64 sm:h-72 w-full min-w-0">
            {evolutionSeries.length === 0 ? (
              <EmptyChartState
                title="Sem lançamentos publicados neste período"
                description="Selecione outro mês acima ou aguarde novas correções publicadas pelo Prof. Felipe Henry."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={evolutionSeries}
                  margin={{ top: 10, right: 16, left: -16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94A3B8' }} unit="%" />
                  <Tooltip
                    {...PORTAL_TOOLTIP_PROPS}
                    content={<PortalChartTooltip unit="%" showDeltaKey="delta" />}
                  />
                  <Line
                    type="monotone"
                    dataKey="scorePct"
                    name="Aproveitamento"
                    stroke="#3B49DF"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#3B49DF', strokeWidth: 2, stroke: '#ffffff' }}
                    activeDot={{ r: 6 }}
                    {...chartAnim}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="lg:col-span-5 min-w-0 bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none space-y-5">
          {/* Próximas Metas */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
                <Target className="w-4 h-4 text-[#241EA8] dark:text-[#7C86FF]" />
                Próximas Metas
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('s_goals')}
                className="text-xs font-semibold text-[#241EA8] dark:text-[#7C86FF] hover:underline cursor-pointer"
              >
                Ver todas
              </button>
            </div>

            {goals.length === 0 ? (
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Nenhuma meta ativa publicada ainda.
              </p>
            ) : (
              <div className="space-y-3">
                {goals.slice(0, 3).map((g) => {
                  const pct = Math.min(
                    100,
                    Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100)
                  );
                  return (
                    <div key={g.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">
                          {g.title}
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-[#475569] dark:text-[#94A3B8] shrink-0">
                          {pct}%
                        </span>
                      </div>
                      <GpuProgressBar
                        value={pct}
                        max={100}
                        color={semanticPerformanceColor(pct)}
                        heightClass="h-1.5"
                        label={`Progresso de ${g.title}`}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 dark:border-white/[0.08]" />

          {/* Avisos Recentes */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#241EA8] dark:text-[#7C86FF]" />
                Avisos Recentes
                {unreadNotices.length > 0 && (
                  <span className="font-mono text-xs text-[#241EA8] dark:text-[#7C86FF]">
                    ({unreadNotices.length})
                  </span>
                )}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('s_notices')}
                className="text-xs font-semibold text-[#241EA8] dark:text-[#7C86FF] hover:underline cursor-pointer"
              >
                Abrir
              </button>
            </div>

            {notices.length === 0 ? (
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Nenhum aviso publicado no momento.
              </p>
            ) : (
              <div className="space-y-2.5">
                {notices.slice(0, 2).map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#1B2436]/50 border border-slate-200/70 dark:border-white/[0.06] text-xs"
                  >
                    <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{n.title}</div>
                    <p className="text-[#475569] dark:text-[#94A3B8] mt-0.5 line-clamp-2 leading-relaxed">
                      {n.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export function StudentReportView({ student }: { student: Student }) {
  const { state, recordAuditExport } = usePortal();
  if (!student.reportPublished) {
    return (
      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-8 text-center space-y-2">
        <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Relatório 2027 em atualização
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
          O Prof. Felipe Henry ainda não liberou a publicação do seu relatório consolidado.
        </p>
      </div>
    );
  }
  return (
    <ReportCover2026
      student={student}
      state={state}
      isTeacherCopy={false}
      onExported={() => recordAuditExport(`Download PDF pelo aluno ${student.studentCode}`)}
    />
  );
}

export function StudentPerformanceView({ student }: { student: Student }) {
  const { state } = usePortal();
  const chartAnim = useChartAnimationProps();
  const assess = state.assessments.filter((a) => a.studentId === student.id && a.isPublished);
  const essays = state.essays
    .filter((e) => e.studentId === student.id && e.isPublished)
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  const attendance = state.attendance.filter((a) => a.studentId === student.id && a.isPublished);
  const readings = state.readings
    .filter((r) => r.studentId === student.id && r.isPublished)
    .sort((a, b) => a.readingDate.localeCompare(b.readingDate));

  const acad = calculateAcademicAverage(assess, essays, state.settings);
  const att = calculateAttendanceStats(attendance);
  const classBench = calculateAnonymousClassBenchmark(state);
  const subjPerf = calculateSubjectPerformance(student.id, state, true).filter(
    (s) => s.combinedPct !== null
  );

  const radarData = useMemo(() => {
    const areas = ['Linguagens', 'Ciências Humanas', 'Ciências da Natureza', 'Matemática'];
    const base = areas.map((area) => {
      const sub = subjPerf.filter((p) => p.area === area);
      const val = sub.length
        ? Math.round(sub.reduce((a, b) => a + (b.combinedPct ?? 0), 0) / sub.length)
        : 0;
      return { area, meuDesempenho: val };
    });
    base.push({ area: 'Redação', meuDesempenho: acad.essaysPct ?? 0 });
    return base;
  }, [subjPerf, acad.essaysPct]);

  const essayLine = essays.map((e, i) => ({
    name: `Red. ${String(i + 1).padStart(2, '0')}`,
    nota: e.totalScore,
  }));

  let accPages = 0;
  const readingArea = readings.map((r) => {
    accPages += r.pagesRead;
    return { data: r.readingDate, acumulado: accPages };
  });

  const comparisonData = classBench.allowed
    ? [
        {
          indicador: 'Média Acadêmica %',
          Voce: acad.overallPct ?? 0,
          MediaAnonimaTurma: classBench.avgAcademicPct ?? 0,
        },
        {
          indicador: 'Frequência %',
          Voce: att.attendanceRatePct ?? 0,
          MediaAnonimaTurma: classBench.avgAttendancePct ?? 0,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#111322] dark:text-white">Meu Desempenho</h2>
        <p className="text-xs text-slate-500">
          Evolução individual com gráficos reais e comparação estritamente anônima (nenhum dado de colegas é exibido).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 min-w-0">
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-3">Evolução em Redação (Linha)</h3>
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={essayLine} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 1000]} tick={{ fontSize: 11 }} />
                <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" pts" />} />
                <Line
                  type="monotone"
                  dataKey="nota"
                  name="Minha Nota"
                  stroke="#241EA8"
                  strokeWidth={2.5}
                  {...chartAnim}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 min-w-0">
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-3">Equilíbrio por Grande Área (Radar)</h3>
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(148,163,184,0.3)" />
                <PolarAngleAxis dataKey="area" tick={{ fontSize: 11 }} />
                <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit="%" />} />
                <Radar
                  dataKey="meuDesempenho"
                  name="Aproveitamento %"
                  stroke="#06B6D4"
                  fill="#06B6D4"
                  fillOpacity={0.25}
                  {...chartAnim}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 min-w-0">
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-3">Aproveitamento por Disciplina (Barras Horizontais)</h3>
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjPerf} layout="vertical" margin={{ left: 8, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="subjectName" width={96} tick={{ fontSize: 11 }} />
                <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit="%" />} />
                <Bar dataKey="combinedPct" name="Aproveitamento %" radius={[0, 4, 4, 0]} {...chartAnim}>
                  {subjPerf.map((s, i) => (
                    <Cell key={i} fill={s.colorHex} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 min-w-0">
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-3">Leitura Acumulada (Área)</h3>
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={readingArea} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="data" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" págs" />} />
                <Area
                  type="monotone"
                  dataKey="acumulado"
                  name="Páginas"
                  stroke="#22C55E"
                  fill="#22C55E"
                  fillOpacity={0.2}
                  {...chartAnim}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Comparação anônima com a turma (somente se permitido e acima do mínimo LGPD) */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 min-w-0">
        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-1">
          Referência Anônima da Turma (Privacidade LGPD)
        </h3>
        {!classBench.allowed ? (
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            A comparação anônima com a turma está oculta para proteger a privacidade (mínimo exigido: {classBench.minRequired} alunos ativos).
          </p>
        ) : (
          <div className="h-60 sm:h-72 w-full min-w-0 mt-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="indicador" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit="%" />} />
                <Bar dataKey="Voce" name="Seu Resultado" fill="#241EA8" radius={[4, 4, 0, 0]} {...chartAnim} />
                <Bar
                  dataKey="MediaAnonimaTurma"
                  name="Média Anônima da Turma"
                  fill="#94A3B8"
                  radius={[4, 4, 0, 0]}
                  {...chartAnim}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

export function StudentSubjectsView({ student }: { student: Student }) {
  const { state } = usePortal();
  const chartAnim = useChartAnimationProps();
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'curricular' | 'priority'>('curricular');

  const perf = useMemo(() => {
    const base = calculateSubjectPerformance(student.id, state, true).filter(
      (p) =>
        !search.trim() ||
        p.subjectName.toLowerCase().includes(search.toLowerCase()) ||
        p.area.toLowerCase().includes(search.toLowerCase())
    );
    if (sortBy === 'priority') {
      return [...base].sort((a, b) => (a.combinedPct ?? 999) - (b.combinedPct ?? 999));
    }
    return base;
  }, [student.id, state, search, sortBy]);

  const chartRows = perf
    .filter((p) => p.combinedPct !== null)
    .map((p) => ({
      name: p.subjectName,
      aproveitamento: p.combinedPct ?? 0,
      color: semanticPerformanceColor(p.combinedPct ?? 0),
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A] dark:text-[#F8FAFC]">Minhas Disciplinas</h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Verde (≥ 80% consolidado) · Âmbar (60%–79% em evolução) · Vermelho (&lt; 60% prioridade)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 sm:w-52">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Buscar disciplina"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar disciplina..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827] text-xs sm:text-sm"
            />
          </div>
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setSortBy('curricular')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer color-transition whitespace-nowrap ${
                sortBy === 'curricular'
                  ? 'bg-white dark:bg-[#3B49DF] text-[#0F172A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              Ordem curricular
            </button>
            <button
              type="button"
              onClick={() => setSortBy('priority')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer color-transition whitespace-nowrap ${
                sortBy === 'priority'
                  ? 'bg-white dark:bg-[#3B49DF] text-[#0F172A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              Prioridades
            </button>
          </div>
        </div>
      </div>

      {/* Gráfico intuitivo por disciplina */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 sm:p-6">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Aproveitamento por Disciplina (%)
          </h3>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Combinação das avaliações e questões publicadas
          </p>
        </div>
        <div className="h-64 sm:h-72 w-full min-w-0">
          {chartRows.length === 0 ? (
            <EmptyChartState
              title="Nenhuma disciplina avaliada ainda"
              description="Assim que avaliações ou listas de questões forem publicadas, seu desempenho aparecerá aqui."
            />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 20, left: 16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#94A3B8' }} unit="%" />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit="%" />} />
                <Bar dataKey="aproveitamento" name="Aproveitamento" radius={[0, 6, 6, 0]} {...chartAnim}>
                  {chartRows.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {perf.map((p) => (
          <div
            key={p.subjectId}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-sm text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {p.subjectName}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] shrink-0">
                {p.area}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={`text-2xl font-bold tabular-nums ${semanticPerformanceTextClass(
                  p.combinedPct
                )}`}
              >
                {p.combinedPct !== null ? `${p.combinedPct}%` : '—'}
              </span>
              {p.combinedPct !== null && (
                <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  {semanticPerformanceLabel(p.combinedPct)}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 dark:text-[#94A3B8] font-mono tabular-nums">
              Questões: {p.questionsCorrect}/{p.questionsTotal} · Domínio:{' '}
              {p.masteryAvg !== null ? `${p.masteryAvg}/6` : '—'}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StudentMasteryView({ student }: { student: Student }) {
  const { state } = usePortal();
  const [subjectId, setSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'curricular' | 'priority'>('curricular');

  const subject = state.subjects.find((s) => s.id === subjectId) ?? state.subjects[0];
  const map = new Map(
    state.mastery
      .filter((m) => m.studentId === student.id && m.isPublished)
      .map((m) => [m.topicId, m])
  );

  if (!subject) return null;

  const visibleTopics = useMemo(() => {
    const filtered = subject.topics.filter(
      (t) => !search.trim() || t.title.toLowerCase().includes(search.toLowerCase())
    );
    if (sortBy === 'priority') {
      return [...filtered].sort((a, b) => {
        const la = map.get(a.id)?.masteryLevel ?? 1;
        const lb = map.get(b.id)?.masteryLevel ?? 1;
        return la - lb;
      });
    }
    return filtered;
  }, [subject.topics, search, sortBy, map]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A] dark:text-[#F8FAFC]">Meu Mapa de Domínio</h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Acompanhe seu domínio por assunto e identifique prioridades de revisão
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CustomSelect
            aria-label="Filtrar disciplina"
            value={subject.id}
            onChange={setSubjectId}
            options={state.subjects.map((sub) => ({ value: sub.id, label: sub.name }))}
            className="w-full sm:w-48 !bg-white dark:!bg-[#111827] !border-slate-200 dark:!border-white/[0.08] text-xs sm:text-sm"
          />

          <div className="relative min-w-0 sm:w-48">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Buscar assunto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar assunto..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827] text-xs sm:text-sm"
            />
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setSortBy('curricular')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                sortBy === 'curricular'
                  ? 'bg-white dark:bg-[#3B49DF] text-[#0F172A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              Ordem curricular
            </button>
            <button
              type="button"
              onClick={() => setSortBy('priority')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                sortBy === 'priority'
                  ? 'bg-white dark:bg-[#3B49DF] text-[#0F172A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              Prioridades
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {visibleTopics.map((t) => {
          const rec = map.get(t.id);
          const lvl: MasteryLevel = rec?.masteryLevel ?? 1;
          return (
            <div key={t.id} className={`rounded-2xl border p-4 space-y-2 color-transition ${MASTERY_CELL_CLASSES[lvl]}`}>
              <div className="flex justify-between gap-2 text-sm font-bold">
                <span>{t.title}</span>
                <span className="font-mono tabular-nums shrink-0">N{lvl}/6</span>
              </div>
              <GpuProgressBar
                value={lvl}
                max={6}
                color={masteryLevelColor(lvl)}
                heightClass="h-1.5"
                trackClassName="bg-black/10 dark:bg-white/10"
                label={`Domínio de ${t.title}: nível ${lvl} de 6`}
              />
              <div className="text-xs opacity-90">{MASTERY_LABELS[lvl]}</div>
              {rec?.recommendations && (
                <p className="text-xs pt-1 opacity-90">Recomendação: {rec.recommendations}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StudentDifficultiesView({ student }: { student: Student }) {
  const { state } = usePortal();
  const rows = state.difficulties.filter((d) => d.studentId === student.id && d.isPublished);
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-bold text-[#111322] dark:text-white">
        Minhas Dificuldades e Plano de Revisão
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhum ponto de dificuldade pendente no momento.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((d) => {
            const sub = state.subjects.find((s) => s.id === d.subjectId);
            return (
              <div
                key={d.id}
                className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 space-y-1.5"
              >
                <div className="text-xs text-slate-500">
                  <strong className="text-[#241EA8] dark:text-[#817CF9]">{sub?.name}</strong> ·
                  Prioridade {d.priority} · Situação: {d.status} · Reavaliação: {d.reassessmentDue}
                </div>
                <div className="text-sm font-bold text-[#111322] dark:text-white">
                  {d.problemDescription}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Plano de revisão: {d.revisionPlan}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function StudentEssaysView({ student }: { student: Student }) {
  const { state } = usePortal();
  const chartAnim = useChartAnimationProps();
  const [comp, setComp] = useState<'c1' | 'c2' | 'c3' | 'c4' | 'c5'>('c1');
  const [lightbox, setLightbox] = useState<{ label: string; dataUrl: string } | null>(null);
  const essays = state.essays
    .filter((e) => e.studentId === student.id && e.isPublished)
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));

  const fieldMap = {
    c1: 'diagnosticsC1',
    c2: 'diagnosticsC2',
    c3: 'diagnosticsC3',
    c4: 'diagnosticsC4',
    c5: 'diagnosticsC5',
  } as const;

  const diagRows = ESSAY_DIAGNOSTIC_CRITERIA[comp]
    .map((c) => ({
      name: c,
      count: essays.reduce((acc, e) => acc + (e[fieldMap[comp]]?.[c] ?? 0), 0),
    }))
    .filter((r) => r.count > 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#111322] dark:text-white">
          Minhas Redações (ENEM, Tribunal do Santo Ofício & Fotos)
        </h2>
        <p className="text-xs text-slate-500">
          Notas por competência, prazos de entrega, diagnóstico C1–C5 e folhas corrigidas.
        </p>
      </div>

      {/* Lista e Tribunal do Santo Ofício */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {essays.map((e, i) => {
          const delay = calculateEssayDelayDays(e.dueAt, e.submittedAt);
          return (
            <div
              key={e.id}
              className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono font-bold text-[#241EA8] dark:text-[#817CF9]">
                  Redação {String(i + 1).padStart(2, '0')} · {e.completionMinutes} min
                </span>
                <span className="font-mono font-bold text-base text-[#111322] dark:text-white">
                  {e.totalScore}/{e.maxScore}
                </span>
              </div>
              <h3 className="text-sm font-bold text-[#111322] dark:text-white">{e.theme}</h3>
              <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                C1: {e.c1Score} · C2: {e.c2Score} · C3: {e.c3Score} · C4: {e.c4Score} · C5:{' '}
                {e.c5Score}
              </div>
              <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0F111A] border border-slate-200/80 dark:border-slate-800 text-xs space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-[#111322] dark:text-slate-100">
                  <Scale className="w-3.5 h-3.5 text-[#241EA8]" /> Tribunal do Santo Ofício
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  Prazo: {e.dueAt.slice(0, 10)} · Entrega: {e.submittedAt?.slice(0, 10) ?? 'Pendente'} ·
                  Atraso: {delay} dia(s) · Entregue: {e.isDelivered ? 'Sim' : 'Não'}
                </div>
              </div>
              {e.recommendations && (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  <strong>Recomendações:</strong> {e.recommendations}
                </p>
              )}
              {e.essayImages.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {e.essayImages.map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setLightbox({ label: img.label, dataUrl: img.dataUrl })}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[#241EA8] ui-press cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#241EA8]" />
                      Ver Foto da Redação
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Diagnóstico por Competência */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Diagnóstico por Competência ({comp.toUpperCase()})
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {COMPETENCY_META.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setComp(m.key)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                  comp === m.key
                    ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white'
                    : 'bg-slate-100 dark:bg-[#1B2436] text-slate-600 dark:text-slate-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {diagRows.length === 0 ? (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">
            Nenhum desvio registrado nesta competência até o momento.
          </p>
        ) : (
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={diagRows} layout="vertical" margin={{ left: 8, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={135} tick={{ fontSize: 11 }} />
                <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" ocorr." />} />
                <Bar dataKey="count" name="Ocorrências" fill="#EC4899" radius={[0, 4, 4, 0]} {...chartAnim} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <ImageLightbox image={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}

export function StudentQuestionsView({ student }: { student: Student }) {
  const { state } = usePortal();
  const rows = state.questions.filter((q) => q.studentId === student.id && q.isPublished);
  const totalQ = rows.reduce((a, b) => a + b.totalQuestions, 0);
  const totalC = rows.reduce((a, b) => a + b.correctAnswers, 0);

  const manualBatchesNode = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Lotes Registrados pelo Professor
        </h3>
        <span className="font-mono text-sm font-bold text-[#241EA8] dark:text-[#818CF8] tabular-nums">
          {totalC}/{totalQ} acertos ({totalQ > 0 ? Math.round((totalC / totalQ) * 100) : 0}%)
        </span>
      </div>
      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl overflow-hidden">
        <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-5 py-3 border-b border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold text-slate-500 dark:text-[#94A3B8]">
          <div className="col-span-3">Data</div>
          <div className="col-span-3">Disciplina</div>
          <div className="col-span-3">Banca / Dif.</div>
          <div className="col-span-3 text-right">Resultado</div>
        </div>
        {rows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
            Nenhuma lista de questões registrada até o momento.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {rows.map((q) => {
              const sub = state.subjects.find((s) => s.id === q.subjectId);
              const pct = Math.round((q.correctAnswers / Math.max(1, q.totalQuestions)) * 100);
              return (
                <div
                  key={q.id}
                  className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 sm:grid sm:grid-cols-12"
                >
                  <div className="min-w-0 flex-1 sm:col-span-9 sm:grid sm:grid-cols-9 sm:items-center sm:gap-3">
                    <div className="sm:col-span-3 font-mono text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
                      {q.logDate}
                    </div>
                    <div className="sm:col-span-3 text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {sub?.name}
                    </div>
                    <div className="sm:col-span-3 text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                      {q.sourceBoard} · {q.difficulty}
                    </div>
                  </div>
                  <div className="sm:col-span-3 text-right font-mono text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums shrink-0">
                    {q.correctAnswers}/{q.totalQuestions}{' '}
                    <span className="text-xs text-[#241EA8] dark:text-[#818CF8]">({pct}%)</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <StudentQuestionBankView
      student={student}
      manualBatchesNode={manualBatchesNode}
      manualBatchesCount={rows.length}
    />
  );
}

export function StudentAttendanceView({ student }: { student: Student }) {
  const { state } = usePortal();
  const chartAnim = useChartAnimationProps();
  const rows = mergeAttendanceWithLiveClasses(
    state.attendance.filter((a) => a.studentId === student.id && a.isPublished),
    state.liveClasses,
    state.liveClassAttendances,
    [student]
  ).sort((a, b) => b.classDate.localeCompare(a.classDate));
  const stats = calculateAttendanceStats(rows);

  const chartData = [
    { name: 'Presença', valor: stats.presences, fill: '#22C55E' },
    { name: 'Falta', valor: stats.unjustifiedAbsences, fill: '#EF4444' },
    { name: 'Justif.', valor: stats.justifiedAbsences, fill: '#06B6D4' },
    { name: 'Doença', valor: stats.illnessAbsences, fill: '#64748B' },
    { name: 'Atraso', valor: stats.delays, fill: '#F59E0B' },
  ];

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">Minha Frequência</h2>

      {stats.unjustifiedAbsences > 0 && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/45 flex items-center gap-3 text-xs sm:text-sm text-amber-950 dark:text-amber-100"
        >
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            {stats.unjustifiedAbsences === 1
              ? `Você tem 1 falta sem justificativa (em ${formatIsoDateToBr(stats.latestAbsenceDate)}).`
              : `Você tem ${stats.unjustifiedAbsences} faltas sem justificativa (última em ${formatIsoDateToBr(stats.latestAbsenceDate)}).`}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 min-w-0">
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-3">
            Resumo de Frequência ({stats.attendanceRatePct ?? 0}%)
          </h3>
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" aula(s)" />} />
                <Bar dataKey="valor" name="Aulas" radius={[4, 4, 0, 0]} {...chartAnim}>
                  {chartData.map((d, i) => (
                    <Cell key={i} fill={d.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl overflow-hidden min-w-0">
          <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-5 py-3 border-b border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold text-slate-500 dark:text-[#94A3B8]">
            <div className="col-span-4">Data</div>
            <div className="col-span-5">Disciplina / Conteúdo</div>
            <div className="col-span-3 text-right">Situação</div>
          </div>
          {rows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
              Nenhum registro de frequência publicado.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {rows.map((a) => {
                const isLiveAuto = a.subjectId === LIVE_CLASS_SUBJECT_ID;
                const sub = isLiveAuto
                  ? null
                  : state.subjects.find((s) => s.id === a.subjectId);
                return (
                  <div
                    key={a.id}
                    className="px-4 sm:px-5 py-3 flex items-start justify-between gap-3 sm:grid sm:grid-cols-12 sm:items-center"
                  >
                    <div className="min-w-0 flex-1 sm:col-span-9 sm:grid sm:grid-cols-9 sm:items-center sm:gap-3">
                      <div className="sm:col-span-4 font-mono text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
                        {formatIsoDateToBr(a.classDate)} · {a.classTime}
                      </div>
                      <div className="sm:col-span-5 min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                          {isLiveAuto ? 'Aula ao Vivo' : sub?.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                          {a.contentTaught}
                        </div>
                        {a.status === 'Falta Justificada' && a.justification && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300">
                            Justificativa: {a.justification}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="sm:col-span-3 text-right text-xs font-bold shrink-0">
                      <span
                        className={
                          a.status === 'Falta'
                            ? 'text-red-600 dark:text-red-400'
                            : a.status === 'Presença'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {a.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
