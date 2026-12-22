import React from 'react';
import { Printer } from 'lucide-react';
import type { PortalState, QuestionLog, Student } from '../../types/academic';
import { usePortal } from '../../services/dataStore';
import {
  calculateAcademicAverage,
  calculateAttendanceStats,
  calculateProductivityIndex,
  calculateSubjectPerformance,
} from '../../utils/academicMetrics';
import {
  getStudentLiveClassReportSummary,
  mergeAttendanceWithLiveClasses,
} from '../../utils/liveClassUtils';
import { computeCombinedStudentQuestionMetrics } from '../../utils/questionBankUtils';
import { BrandLogo, FourStripeBar } from './BrandMark';

function formatReportPrintTitle(fullName: string): string {
  const sanitized = fullName
    .replace(/\s*\(Demo\)\s*/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `Relatorio_Plataforma_Excelencia_2027_${sanitized || 'Aluno'}`;
}

export function ReportCover2026({
  student,
  state,
  isTeacherCopy,
  onExported,
}: {
  student: Student;
  state: PortalState;
  isTeacherCopy: boolean;
  onExported?: () => void;
}) {
  const { studentQuestionRecords } = usePortal();
  const publishedOnly = !isTeacherCopy;
  const stAssess = state.assessments.filter(
    (a) => a.studentId === student.id && (!publishedOnly || a.isPublished)
  );
  const stEssays = state.essays.filter(
    (e) => e.studentId === student.id && (!publishedOnly || e.isPublished)
  );
  const stAtt = mergeAttendanceWithLiveClasses(
    state.attendance.filter(
      (a) => a.studentId === student.id && (!publishedOnly || a.isPublished)
    ),
    state.liveClasses,
    state.liveClassAttendances,
    [student]
  );
  const liveClassSummary = getStudentLiveClassReportSummary(
    student,
    state.liveClasses,
    state.liveClassAttendances
  );
  const stQ = state.questions.filter(
    (q) => q.studentId === student.id && (!publishedOnly || q.isPublished)
  );
  const combinedQuestionStats = computeCombinedStudentQuestionMetrics({
    manualLogs: stQ,
    studentQuestionRecords,
    studentIds: [student.id, student.authUid],
  });
  const effectiveQuestionsForProd: QuestionLog[] =
    combinedQuestionStats.bankAnsweredCount > 0
      ? [
          ...stQ,
          {
            id: `bank-summary-${student.id}`,
            studentId: student.id,
            subjectId: state.subjects[0]?.id ?? '',
            logDate: new Date().toISOString().slice(0, 10),
            totalQuestions: combinedQuestionStats.bankAnsweredCount,
            correctAnswers: combinedQuestionStats.bankCorrectCount,
            difficulty: 'Mista',
            sourceBoard: 'ENEM',
            observations: '',
            isPublished: true,
          },
        ]
      : stQ;
  const stRead = state.readings.filter(
    (r) => r.studentId === student.id && (!publishedOnly || r.isPublished)
  );
  const stAct = state.activities.filter(
    (a) => a.studentId === student.id && (!publishedOnly || a.isPublished)
  );
  const stGoals = state.goals.filter(
    (g) => g.studentId === student.id && (!publishedOnly || g.isPublished)
  );
  const stComments = state.comments.filter(
    (c) =>
      c.studentId === student.id &&
      (!publishedOnly || (c.visibility === 'public_student' && !c.isDiaryEntry))
  );

  const acad = calculateAcademicAverage(stAssess, stEssays, state.settings);
  const att = calculateAttendanceStats(stAtt);
  const prod = calculateProductivityIndex({
    questions: effectiveQuestionsForProd,
    essays: stEssays,
    readings: stRead,
    activities: stAct,
    goals: stGoals,
    attendance: stAtt,
    settings: state.settings,
  });
  const subjPerf = calculateSubjectPerformance(student.id, state, publishedOnly).filter(
    (s) => s.combinedPct !== null || s.questionsTotal > 0
  );

  const handlePrint = () => {
    const previousTitle = document.title;
    const nextTitle = formatReportPrintTitle(student.fullName);
    let restored = false;

    const restoreTitle = () => {
      if (restored) return;
      restored = true;
      document.title = previousTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };

    document.title = nextTitle;
    window.addEventListener('afterprint', restoreTitle);
    window.print();
    window.setTimeout(restoreTitle, 1000);
    onExported?.();
  };

  return (
    <div className="space-y-6 print:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print print:hidden">
        <div>
          <h2 className="text-lg font-bold text-[#111322] dark:text-white">
            Relatório Institucional 2027
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Visualização fiel à identidade oficial da Plataforma Excelência, pronta para impressão ou PDF.
          </p>
        </div>
        <div className="flex items-center w-full sm:w-auto">
          <button
            type="button"
            onClick={handlePrint}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl bg-[#3B49DF] hover:bg-[#4F5CEB] text-white text-sm font-semibold flex items-center justify-center gap-2 text-center leading-snug color-transition cursor-pointer"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>Imprimir / PDF</span>
          </button>
        </div>
      </div>

      {/* CAPA DIGITALIZADA 2027 — FIEL AO ANEXO PDF */}
      <article className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl overflow-hidden print-avoid-break">
        <div className="relative min-h-[360px] sm:min-h-[420px] p-6 sm:p-10 flex flex-col justify-between">
          {/* Topo Direito — Logo Oficial Plataforma Excelência */}
          <div className="flex justify-end">
            <BrandLogo size="pdf" />
          </div>

          {/* Bloco Central — 4 Faixas Laterais + 2027 + Relatório do aluno */}
          <div className="flex items-stretch gap-5 sm:gap-8 my-6">
            <FourStripeBar orientation="vertical" className="w-8 sm:w-12 shrink-0 min-h-[160px]" />
            <div className="flex-1 flex flex-col justify-center max-w-xl">
              <span className="font-mono text-2xl sm:text-3xl font-extrabold text-[#06B6D4] tracking-widest mb-2">
                2027
              </span>
              <div className="h-[3px] bg-[#111322] dark:bg-slate-200 w-full mb-4" />
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#111322] dark:text-white leading-[1.06]">
                Relatório do
                <br />
                aluno
              </h1>
              <div className="h-[3px] bg-[#111322] dark:bg-slate-200 w-full mt-5" />
            </div>
          </div>

          {/* Rodapé da Capa — Nome + Código */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800/80">
            <div className="text-center sm:text-left">
              <div className="text-xl sm:text-2xl font-bold text-[#111322] dark:text-white">
                {student.fullName}
              </div>
              <div className="text-xs font-mono tracking-widest text-[#241EA8] dark:text-[#817CF9] uppercase mt-0.5">
                {student.studentCode} · {student.targetCourse} ({student.targetInstitution})
              </div>
            </div>
            {isTeacherCopy && (
              <span className="text-[11px] tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                *Uso exclusivo do professor
              </span>
            )}
          </div>
        </div>
      </article>

      {/* CONSOLIDADO DOS DADOS REAIS DO ALUNO */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-6 space-y-6">
        <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] border-b border-slate-200/80 dark:border-white/[0.08] pb-3">
          Síntese Consolidada do Ciclo 2027
        </h3>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-[#090E1A]/60 border border-slate-200/70 dark:border-white/[0.06]">
            <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Média Acadêmica</div>
            <div className="text-2xl font-bold tabular-nums text-[#241EA8] dark:text-[#818CF8] mt-1">
              {acad.overallPct !== null ? `${acad.overallPct}%` : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
              Notas + Redações
            </div>
          </div>

          <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-[#090E1A]/60 border border-slate-200/70 dark:border-white/[0.06]">
            <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Média em Redações</div>
            <div className="text-2xl font-bold tabular-nums text-[#111322] dark:text-white mt-1">
              {acad.essaysAvgScore !== null ? `${acad.essaysAvgScore}` : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {stEssays.length} redação(ões)
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF9F7] dark:bg-[#0F111A] border border-slate-200/70 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Frequência</div>
            <div className="text-2xl font-bold tabular-nums text-[#111322] dark:text-white mt-1">
              {att.attendanceRatePct !== null ? `${att.attendanceRatePct}%` : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {att.unjustifiedAbsences} falta(s) · {att.justifiedAbsences + att.illnessAbsences} justif.
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF9F7] dark:bg-[#0F111A] border border-slate-200/70 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Índice de Produtividade</div>
            <div className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
              {prod.index !== null ? `${prod.index}/100` : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {combinedQuestionStats.totalQuestions > 0
                ? `${combinedQuestionStats.correctAnswers}/${combinedQuestionStats.totalQuestions} questões (${combinedQuestionStats.accuracyPct}%)`
                : 'Independente da nota'}
            </div>
          </div>
        </div>

        {/* Consolidado de Questões ENEM (respostas interativas do aluno) */}
        {combinedQuestionStats.bankAnsweredCount > 0 && (
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090E1A]/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 print-avoid-break">
            <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Banco de Questões ENEM (Respostas Individuais)
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-slate-600 dark:text-slate-300">
                Respondidas: <strong>{combinedQuestionStats.bankAnsweredCount}</strong>
              </span>
              <span className="text-emerald-700 dark:text-emerald-400">
                Acertos: <strong>{combinedQuestionStats.bankCorrectCount}</strong>
              </span>
              <span className="text-rose-600 dark:text-rose-400">
                Erros:{' '}
                <strong>
                  {combinedQuestionStats.bankAnsweredCount - combinedQuestionStats.bankCorrectCount}
                </strong>
              </span>
              <span className="font-semibold text-[#241EA8] dark:text-[#818CF8]">
                {Math.round(
                  (combinedQuestionStats.bankCorrectCount /
                    combinedQuestionStats.bankAnsweredCount) *
                    100
                )}
                % de acerto
              </span>
            </div>
          </div>
        )}

        {/* Lista responsiva de Desempenho por Disciplina — zero scroll horizontal */}
        {subjPerf.length > 0 && (
          <div className="space-y-2.5">
            <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Desempenho por Disciplina
            </h4>
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] overflow-hidden">
              <div className="hidden sm:flex items-center justify-between gap-4 px-4 py-2.5 bg-slate-50/70 dark:bg-[#090E1A]/50 border-b border-slate-200/80 dark:border-white/[0.06] text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                <span className="flex-1 min-w-0">Disciplina / Área</span>
                <div className="shrink-0 flex items-center gap-6">
                  <span className="w-20 text-right">Questões</span>
                  <span className="w-24 text-right">Aproveitamento</span>
                  <span className="w-20 text-right">Domínio</span>
                </div>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {subjPerf.map((s) => (
                  <div
                    key={s.subjectId}
                    className="px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {s.subjectName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                        {s.area}
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center justify-between sm:justify-end gap-4 sm:gap-6 text-xs sm:text-sm tabular-nums">
                      <span className="sm:w-20 sm:text-right text-slate-600 dark:text-slate-300">
                        <span className="sm:hidden text-[11px] text-slate-400 mr-1">Questões:</span>
                        {s.questionsCorrect}/{s.questionsTotal}
                      </span>
                      <span className="sm:w-24 sm:text-right font-semibold text-[#241EA8] dark:text-[#818CF8]">
                        {s.combinedPct !== null ? `${s.combinedPct}%` : '—'}
                      </span>
                      <span className="sm:w-20 sm:text-right text-slate-600 dark:text-slate-300">
                        <span className="sm:hidden text-[11px] text-slate-400 mr-1">Domínio:</span>
                        {s.masteryAvg !== null ? `${s.masteryAvg}/6` : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Participação em Aulas ao Vivo (concluídas e canceladas) */}
        {liveClassSummary.entries.length > 0 && (
          <div className="space-y-2.5 print-avoid-break">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Participação em Aulas ao Vivo
              </h4>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-[#94A3B8]">
                {liveClassSummary.presentCount} presença(s) em {liveClassSummary.totalConcluded} aula(s) concluída(s)
                {liveClassSummary.presenceRatePct !== null
                  ? ` (${liveClassSummary.presenceRatePct}%)`
                  : ''}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] overflow-hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
              {liveClassSummary.entries.slice(0, 8).map((entry) => (
                <div
                  key={entry.sessionId}
                  className="px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {entry.title}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] tabular-nums">
                      {entry.dateLabel} · {entry.startHm}
                      {entry.endHm !== '—' ? ` – ${entry.endHm}` : ''}
                      {entry.durationLabel !== '—' ? ` (${entry.durationLabel})` : ''}
                    </div>
                  </div>
                  <div className="shrink-0 font-semibold tabular-nums">
                    {entry.status === 'cancelled' ? (
                      <span className="text-amber-700 dark:text-amber-400">
                        Cancelada pelo professor
                      </span>
                    ) : entry.present ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Presença confirmada às {entry.joinedAtHm}
                      </span>
                    ) : entry.justified ? (
                      <span className="text-amber-700 dark:text-amber-300">
                        Falta justificada{entry.justification ? ` (${entry.justification})` : ''}
                      </span>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400">
                        Falta
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pareceres Recentes */}
        {stComments.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-[#111322] dark:text-white">
              Anotações Pedagógicas do Prof. Felipe Henry
            </h4>
            <div className="space-y-2.5">
              {stComments.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAF9F7] dark:bg-[#0F111A]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
                    <span className="font-semibold text-[#111322] dark:text-slate-100">{c.title}</span>
                    <span className="font-mono">{c.commentDate}</span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{c.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
