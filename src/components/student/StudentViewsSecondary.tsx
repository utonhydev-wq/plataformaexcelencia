import React, { useState } from 'react';
import { Award, Check, Download, KeyRound } from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import { DEFAULT_PDF_BLOCKS, exportStudentInstitutionalPdf } from '../../services/exportService';
import type { Student } from '../../types/academic';
import { calculateProductivityIndex } from '../../utils/academicMetrics';

const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';
const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC]';

export function StudentReadingsView({ student }: { student: Student }) {
  const { state } = usePortal();
  const rows = state.readings.filter((r) => r.studentId === student.id && r.isPublished);
  const totalPages = rows.reduce((a, b) => a + b.pagesRead, 0);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Minhas Leituras
        </h2>
        <span className="font-mono text-sm font-bold text-[#241EA8] dark:text-[#818CF8]">
          {totalPages} páginas acumuladas
        </span>
      </div>
      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.id} className={`${CARD_CLASS} p-4 sm:p-5`}>
            <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              {r.bookTitle} {r.author ? `— ${r.author}` : ''}
            </div>
            <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
              {r.readingDate} · {r.pagesRead} páginas · {r.chaptersCompleted}
              {r.relatedActivity ? ` · ${r.relatedActivity}` : ''}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StudentActivitiesView({ student }: { student: Student }) {
  const { state } = usePortal();
  const rows = state.activities.filter((a) => a.studentId === student.id && a.isPublished);
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
        Minhas Atividades
      </h2>
      <div className="space-y-3">
        {rows.map((a) => (
          <div
            key={a.id}
            className={`${CARD_CLASS} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}
          >
            <div>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                {a.category} · Prazo: {a.dueDate}
              </div>
              <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</div>
              {a.description && (
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">{a.description}</p>
              )}
            </div>
            <div className="text-right text-xs">
              <div className="font-bold text-[#241EA8] dark:text-[#818CF8]">{a.status}</div>
              {a.score !== undefined && (
                <div className="font-mono text-slate-500 dark:text-[#94A3B8]">
                  Nota: {a.score}/{a.maxScore}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StudentPlanningView({ student }: { student: Student }) {
  const { state } = usePortal();
  const rows = state.schedules
    .filter((s) => s.studentId === student.id && s.isPublished)
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
        Meu Planejamento
      </h2>
      <div className="space-y-3">
        {rows.map((sc) => {
          const sub = state.subjects.find((s) => s.id === sc.subjectId);
          return (
            <div
              key={sc.id}
              className={`${CARD_CLASS} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}
            >
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-[#94A3B8]">
                  {sc.scheduledDate} · {sc.estimatedMinutes} min · Prioridade {sc.priority}
                </div>
                <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  {sub?.name}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">{sc.notes}</div>
              </div>
              <span className="text-xs font-semibold text-[#241EA8] dark:text-[#818CF8]">
                {sc.status}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StudentGoalsView({ student }: { student: Student }) {
  const { state } = usePortal();
  const rows = state.goals.filter((g) => g.studentId === student.id && g.isPublished);
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
        Minhas Metas
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rows.map((g) => {
          const pct = Math.min(100, Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100));
          return (
            <div key={g.id} className={`${CARD_CLASS} p-5 space-y-2.5`}>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                {g.category} · Prazo: {g.dueDate} · {g.status}
              </div>
              <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{g.title}</div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-[#1B2436] overflow-hidden">
                <div className="h-full bg-[#241EA8] dark:bg-[#3B49DF]" style={{ width: `${pct}%` }} />
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {g.currentValue} / {g.targetValue} {g.unit} ({pct}%)
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StudentProductivityView({ student }: { student: Student }) {
  const { state } = usePortal();
  const prod = calculateProductivityIndex({
    questions: state.questions.filter((q) => q.studentId === student.id && q.isPublished),
    essays: state.essays.filter((e) => e.studentId === student.id && e.isPublished),
    readings: state.readings.filter((r) => r.studentId === student.id && r.isPublished),
    activities: state.activities.filter((a) => a.studentId === student.id && a.isPublished),
    goals: state.goals.filter((g) => g.studentId === student.id && g.isPublished),
    attendance: state.attendance.filter((a) => a.studentId === student.id && a.isPublished),
    settings: state.settings,
  });

  return (
    <div className="space-y-5">
      <div className={`${CARD_CLASS} p-5 flex items-center justify-between gap-4`}>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Minha Produtividade
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Mede constância e entregas sem penalizar atividades não propostas.
          </p>
        </div>
        <div className="text-3xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
          {prod.index !== null ? `${prod.index}/100` : '—'}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {prod.breakdown.map((b) => (
          <div key={b.key} className={`${CARD_CLASS} p-4`}>
            <div className="text-xs text-slate-500 dark:text-[#94A3B8]">{b.label}</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#0F172A] dark:text-[#F8FAFC] mt-1">
              {b.score !== null ? `${b.score}%` : 'Não proposto'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
              Peso aplicado: {b.weightUsed}%
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StudentAchievementsView({ student }: { student: Student }) {
  const { state } = usePortal();
  const rows = state.achievements.filter((a) => a.studentId === student.id && a.isAuthorized);
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
        Minhas Conquistas
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-[#94A3B8]">Nenhuma conquista liberada ainda.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rows.map((a) => (
            <div key={a.id} className={`${CARD_CLASS} p-5 flex items-start gap-3`}>
              <Award className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  {a.milestoneCategory} · {a.earnedDate}
                </div>
                <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{a.description}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function StudentBulletinsView({ student }: { student: Student }) {
  const { state, recordAuditExport, notify } = usePortal();
  const rows = state.bulletins.filter((b) => b.studentId === student.id && b.isAuthorized);
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
        Meus Boletins Publicados
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
          Nenhum boletim liberado ainda pelo professor.
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((b) => (
            <div
              key={b.id}
              className={`${CARD_CLASS} p-5 flex flex-wrap items-center justify-between gap-4`}
            >
              <div>
                <div className="text-xs font-mono text-[#241EA8] dark:text-[#818CF8]">
                  {b.periodType} · {b.periodStart} a {b.periodEnd}
                </div>
                <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  {b.periodLabel}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{b.teacherSummary}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  exportStudentInstitutionalPdf(student, state, DEFAULT_PDF_BLOCKS, false);
                  recordAuditExport(`Boletim PDF baixado pelo aluno ${student.studentCode}`);
                  notify('Boletim PDF baixado');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" /> Baixar PDF
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function StudentNoticesView({ student }: { student: Student }) {
  const { state, markNoticeReadByStudent, notify } = usePortal();
  const rows = state.notices.filter(
    (n) => n.isPublished && (n.studentId === null || n.studentId === student.id)
  );
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
        Meus Avisos
      </h2>
      <div className="space-y-3">
        {rows.map((n) => {
          const isRead = n.readByStudentIds.includes(student.id);
          return (
            <div
              key={n.id}
              className={`${CARD_CLASS} p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3`}
            >
              <div className="space-y-1">
                <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  <strong
                    className={
                      n.priority === 'Urgente'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-[#241EA8] dark:text-[#818CF8]'
                    }
                  >
                    {n.noticeType}
                  </strong>{' '}
                  · {n.createdAt} {n.validUntil ? `· Válido até ${n.validUntil}` : ''}
                </div>
                <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{n.title}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {n.message}
                </p>
              </div>
              <button
                type="button"
                disabled={isRead}
                onClick={() => {
                  markNoticeReadByStudent(n.id, student.id);
                  notify('Leitura do aviso confirmada');
                }}
                className={`min-h-[42px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 ${
                  isRead
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/60'
                    : 'bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white cursor-pointer'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                {isRead ? 'Leitura Confirmada' : 'Confirmar Leitura'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StudentHistoryView({
  student,
  isPreview,
}: {
  student: Student;
  isPreview: boolean;
}) {
  const { state, changeOwnStudentPassword, notify } = usePortal();
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [passMsg, setPassMsg] = useState<string | null>(null);

  const timeline = [
    ...state.essays
      .filter((e) => e.studentId === student.id && e.isPublished)
      .map((e) => ({
        date: e.sentAt.slice(0, 10),
        type: 'Redação',
        detail: `${e.theme} — Nota ${e.totalScore}/${e.maxScore}`,
      })),
    ...state.assessments
      .filter((a) => a.studentId === student.id && a.isPublished)
      .map((a) => ({
        date: a.assessmentDate,
        type: 'Avaliação',
        detail: `${a.title} — ${a.score}/${a.maxScore}`,
      })),
    ...state.comments
      .filter(
        (c) =>
          c.studentId === student.id && c.visibility === 'public_student' && !c.isDiaryEntry
      )
      .map((c) => ({
        date: c.commentDate,
        type: 'Comentário Pedagógico',
        detail: c.title,
      })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await changeOwnStudentPassword(currPass, newPass);
    setPassMsg(res.ok ? 'Senha atualizada com sucesso.' : res.error ?? 'Erro ao atualizar senha.');
    if (res.ok) {
      notify('Senha de acesso atualizada');
      setCurrPass('');
      setNewPass('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Meu Histórico Publicado
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
          Linha cronológica de todos os registros liberados pelo Prof. Felipe Henry.
        </p>
      </div>

      <div className={`${CARD_CLASS} divide-y divide-slate-100 dark:divide-white/[0.06]`}>
        {timeline.map((item, idx) => (
          <div key={idx} className="p-4 flex flex-wrap items-center justify-between gap-2 text-sm">
            <div>
              <span className="text-xs font-semibold text-[#241EA8] dark:text-[#818CF8] mr-2">
                {item.type}
              </span>
              <span className="text-[#0F172A] dark:text-[#F8FAFC]">{item.detail}</span>
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">{item.date}</span>
          </div>
        ))}
      </div>

      {!isPreview && student.allowPasswordChange && (
        <form onSubmit={handlePasswordChange} className={`${CARD_CLASS} p-5 space-y-3 max-w-lg`}>
          <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
            Alterar Minha Senha de Acesso
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="password"
              required
              aria-label="Senha atual"
              value={currPass}
              onChange={(e) => setCurrPass(e.target.value)}
              placeholder="Senha atual"
              className={INPUT_CLASS}
            />
            <input
              type="password"
              required
              aria-label="Nova senha"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="Nova senha (mín. 6 caracteres)"
              className={INPUT_CLASS}
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold cursor-pointer"
          >
            Atualizar Senha
          </button>
          {passMsg && <p className="text-xs font-medium text-[#241EA8] dark:text-[#818CF8]">{passMsg}</p>}
        </form>
      )}
    </div>
  );
}
