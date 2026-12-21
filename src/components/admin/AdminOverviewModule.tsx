import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarX2,
  Eye,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import { sendPortalEmailNotification } from '../../services/emailService';
import type { AdminModuleId, AttendanceStatus, Student, StudentStatus } from '../../types/academic';
import {
  calculateAcademicAverage,
  calculateAttendanceStats,
  generateNextStudentCode,
  generateStudentPassword,
} from '../../utils/academicMetrics';
import { computeStaggerDelayMs } from '../../utils/motionConfig';
import { mergeAttendanceWithLiveClasses } from '../../utils/liveClassUtils';
import { semanticPerformanceTextClass } from '../common/ChartPrimitives';
import { AdminOverviewSkeleton } from '../common/DashboardSkeletons';
import { GoogleMeetIcon } from '../common/GoogleMeetIcon';
import { RowActionsMenu } from '../common/RowActionsMenu';
import { CustomSelect } from '../CustomSelect';
import { SlideOverDrawer } from '../common/SlideOverDrawer';

function getInitials(name: string): string {
  const parts = name
    .replace(' (Demo)', '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AdminOverviewModule({
  onSelectStudent,
  onNavigate,
  onPreviewStudent,
  onOpenStartLiveClass,
}: {
  selectedStudentId: string;
  onSelectStudent: (id: string) => void;
  onNavigate: (mod: AdminModuleId) => void;
  onPreviewStudent?: (studentId: string) => void;
  onOpenStartLiveClass?: () => void;
}) {
  const { state, isLoadingData, allAlerts, addStudent, updateStudent, addAttendance, notify } = usePortal();
  const [search, setSearch] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Slide-over: Novo Aluno / Editar Acesso
  const [studentDrawerOpen, setStudentDrawerOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [fullName, setFullName] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [demoPassword, setDemoPassword] = useState(() => generateStudentPassword());
  const [targetCourse, setTargetCourse] = useState('');
  const [targetInstitution, setTargetInstitution] = useState('');
  const [status, setStatus] = useState<StudentStatus>('active');
  const [reportPublished, setReportPublished] = useState(true);
  const [sendWelcomeEmail, setSendWelcomeEmail] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);

  // Slide-over: Lançar Falta / Presença Rápida
  const [absenceStudent, setAbsenceStudent] = useState<Student | null>(null);
  const [attSubjectId, setAttSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('Falta');
  const [attContent, setAttContent] = useState('');
  const [attObs, setAttObs] = useState('');

  const openNewStudentDrawer = () => {
    setEditingStudent(null);
    setFullName('');
    setLoginEmail('');
    setDemoPassword(generateStudentPassword());
    setTargetCourse('');
    setTargetInstitution('');
    setStatus('active');
    setReportPublished(true);
    setSendWelcomeEmail(true);
    setFormError(null);
    setStudentDrawerOpen(true);
  };

  const openEditAccessDrawer = (st: Student) => {
    setEditingStudent(st);
    setFullName(st.fullName);
    setLoginEmail(st.loginEmail);
    setDemoPassword(st.demoPassword ?? '');
    setTargetCourse(st.targetCourse);
    setTargetInstitution(st.targetInstitution);
    setStatus(st.status);
    setReportPublished(st.reportPublished);
    setSendWelcomeEmail(false);
    setFormError(null);
    setStudentDrawerOpen(true);
  };

  const handleResendAccessEmail = async (st: Student) => {
    const cleanName = st.fullName.replace(' (Demo)', '');
    const mailRes = await sendPortalEmailNotification({
      type: 'welcome',
      to: st.loginEmail,
      studentName: cleanName,
      studentCode: st.studentCode,
      loginEmail: st.loginEmail,
      initialPassword: st.demoPassword || undefined,
    });
    if (mailRes.ok) {
      notify(`Dados de acesso reenviados por e-mail para ${st.loginEmail}`);
    } else {
      notify(mailRes.error || 'Falha ao enviar dados de acesso por e-mail.', 'error');
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = fullName.trim();
    const cleanEmail = loginEmail.trim().toLowerCase();
    const cleanPassword = demoPassword.trim();

    if (!cleanName || !cleanEmail) {
      const msg = 'Nome completo e e-mail de acesso são obrigatórios.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }
    if (!editingStudent && cleanPassword.length < 6) {
      const msg = 'A senha do novo aluno deve conter no mínimo 6 caracteres.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }
    if (editingStudent && cleanPassword.length > 0 && cleanPassword.length < 6) {
      const msg = 'A nova senha do aluno deve conter no mínimo 6 caracteres.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }
    const conflict = state.students.find(
      (s) =>
        s.loginEmail.toLowerCase() === cleanEmail &&
        s.id !== editingStudent?.id
    );
    if (conflict) {
      const msg = 'Já existe um aluno cadastrado com este e-mail.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }

    setSavingStudent(true);
    try {
      if (editingStudent) {
        const res = await updateStudent(editingStudent.id, {
          fullName: cleanName,
          loginEmail: cleanEmail,
          demoPassword: cleanPassword || undefined,
          targetCourse: targetCourse.trim() || editingStudent.targetCourse,
          targetInstitution: targetInstitution.trim() || editingStudent.targetInstitution,
          status,
          reportPublished,
        });
        if (!res.ok) {
          const msg = res.error ?? 'Não foi possível atualizar o acesso do aluno.';
          setFormError(msg);
          notify(msg, 'error');
          return;
        }
        notify(`Acesso de ${cleanName} atualizado com sucesso`);
        if (sendWelcomeEmail) {
          void sendPortalEmailNotification({
            type: 'welcome',
            to: cleanEmail,
            studentName: cleanName,
            studentCode: editingStudent.studentCode,
            loginEmail: cleanEmail,
            initialPassword: cleanPassword || editingStudent.demoPassword || undefined,
          }).then((mailRes) => {
            if (mailRes.ok) {
              notify(`E-mail de acesso enviado para ${cleanEmail}`);
            } else {
              notify(
                `Cadastro salvo, mas o e-mail não foi enviado: ${mailRes.error ?? 'erro SMTP.'}`,
                'error'
              );
            }
          });
        }
      } else {
        const res = await addStudent({
          fullName: cleanName,
          loginEmail: cleanEmail,
          demoPassword: cleanPassword,
          targetCourse: targetCourse.trim() || 'ENEM / Vestibulares',
          targetInstitution: targetInstitution.trim() || 'A definir',
          enrollmentDate: new Date().toISOString().slice(0, 10),
          status,
          allowPasswordChange: true,
          reportPublished,
          notesPrivate: '',
        });
        if (!res.student) {
          const msg = res.error ?? 'Não foi possível cadastrar o aluno no Firebase.';
          setFormError(msg);
          notify(msg, 'error');
          return;
        }
        notify(`Aluno ${res.student.studentCode} cadastrado com sucesso`);
        if (sendWelcomeEmail) {
          const createdStudent = res.student;
          void sendPortalEmailNotification({
            type: 'welcome',
            to: cleanEmail,
            studentName: createdStudent.fullName,
            studentCode: createdStudent.studentCode,
            loginEmail: cleanEmail,
            initialPassword: cleanPassword,
          }).then((mailRes) => {
            if (mailRes.ok) {
              notify(`Dados de acesso enviados por e-mail para ${cleanEmail}`);
            } else {
              notify(
                `Aluno cadastrado, mas o e-mail não foi enviado: ${mailRes.error ?? 'erro SMTP.'}`,
                'error'
              );
            }
          });
        }
      }
      setStudentDrawerOpen(false);
    } finally {
      setSavingStudent(false);
    }
  };

  const handleSaveQuickAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!absenceStudent || !attContent.trim()) return;
    addAttendance({
      studentId: absenceStudent.id,
      subjectId: attSubjectId || state.subjects[0]?.id || '',
      classDate: attDate,
      classTime: '14:00',
      status: attStatus,
      contentTaught: attContent.trim(),
      observations: attObs.trim(),
      isPublished: true,
    });
    notify(
      attStatus === 'Falta'
        ? `Falta registrada na aba de ${absenceStudent.fullName.split(' ')[0]}`
        : `${attStatus} registrada na aba de ${absenceStudent.fullName.split(' ')[0]}`
    );
    setAbsenceStudent(null);
    setAttContent('');
    setAttObs('');
  };

  // Frequência unificada (diário manual + presenças automáticas de aulas ao vivo, excluindo canceladas)
  const mergedAttendance = useMemo(
    () =>
      mergeAttendanceWithLiveClasses(
        state.attendance,
        state.liveClasses,
        state.liveClassAttendances,
        state.students
      ),
    [state.attendance, state.liveClasses, state.liveClassAttendances, state.students]
  );

  // KPIs enxutos da turma (4 cards)
  const kpis = useMemo(() => {
    const activeStudents = state.students.filter((s) => s.status === 'active').length;
    const acad = calculateAcademicAverage(state.assessments, state.essays, state.settings);
    const att = calculateAttendanceStats(mergedAttendance);
    const pendingAlerts = allAlerts.filter((a) => a.status === 'Pendente');
    return { activeStudents, acad, att, pendingAlerts };
  }, [state, mergedAttendance, allAlerts]);

  // Dados por aluno para a tabela limpa
  const studentRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.students
      .filter(
        (s) =>
          !q ||
          s.fullName.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.loginEmail.toLowerCase().includes(q)
      )
      .map((st) => {
        const stAssess = state.assessments.filter((a) => a.studentId === st.id);
        const stEssays = state.essays.filter((e) => e.studentId === st.id);
        const stAtt = mergedAttendance.filter((a) => a.studentId === st.id);
        const acad = calculateAcademicAverage(stAssess, stEssays, state.settings);
        const att = calculateAttendanceStats(stAtt);
        return {
          student: st,
          averagePct: acad.overallPct,
          essayAvg: acad.essaysAvgScore,
          absences: att.unjustifiedAbsences,
          attendanceRate: att.attendanceRatePct,
        };
      });
  }, [state, mergedAttendance, search]);

  const recentAlerts = useMemo(
    () =>
      allAlerts
        .filter((a) => a.status === 'Pendente' || a.status === 'Em acompanhamento')
        .slice(0, 5),
    [allAlerts]
  );

  if (isLoadingData) {
    return <AdminOverviewSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho objetivo com busca rápida + botão primário "+ Novo Aluno" */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Painel do Professor
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5">
            Visão enxuta da turma, acessos rápidos e acompanhamento de alertas.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <div className="relative min-w-0 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Buscar aluno por nome ou código"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar aluno ou código..."
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827] text-base sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 color-transition"
            />
          </div>
          <div className="flex items-center gap-2.5">
            {onOpenStartLiveClass && (
              <button
                type="button"
                onClick={onOpenStartLiveClass}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-[#1B2436] border border-slate-200 dark:border-white/[0.12] text-[#0F172A] dark:text-[#F8FAFC] text-sm font-semibold inline-flex items-center justify-center gap-2 ui-interactive cursor-pointer whitespace-nowrap shadow-xs"
              >
                <GoogleMeetIcon className="w-[18px] h-[18px] shrink-0" />
                <span>Aula ao Vivo</span>
              </button>
            )}
            <button
              type="button"
              onClick={openNewStudentDrawer}
              className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 ui-interactive cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Novo Aluno
            </button>
          </div>
        </div>
      </section>

      {/* 4 KPIs essenciais da turma (stagger 40ms apenas na montagem inicial) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div
          style={{ '--stagger-delay': `${computeStaggerDelayMs(0)}ms` } as React.CSSProperties}
          className="min-w-0 kpi-stagger bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-4 xl:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
        >
          <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] truncate">Alunos Ativos</div>
          <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC] mt-2">
            {kpis.activeStudents}
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 tabular-nums truncate">
            de {state.students.length} cadastrado(s)
          </div>
        </div>

        <div
          style={{ '--stagger-delay': `${computeStaggerDelayMs(1)}ms` } as React.CSSProperties}
          className="min-w-0 kpi-stagger bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-4 xl:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
        >
          <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] truncate">Média da Turma</div>
          <div
            className={`text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${semanticPerformanceTextClass(
              kpis.acad.overallPct
            )}`}
          >
            {kpis.acad.overallPct !== null ? `${kpis.acad.overallPct}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 tabular-nums truncate">
            Redação: {kpis.acad.essaysAvgScore ?? '—'} pts
          </div>
        </div>

        <div
          style={{ '--stagger-delay': `${computeStaggerDelayMs(2)}ms` } as React.CSSProperties}
          className="min-w-0 kpi-stagger bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-4 xl:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
        >
          <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] truncate">
            Frequência Média
          </div>
          <div
            className={`text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${semanticPerformanceTextClass(
              kpis.att.attendanceRatePct
            )}`}
          >
            {kpis.att.attendanceRatePct !== null ? `${kpis.att.attendanceRatePct}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 tabular-nums truncate">
            {kpis.att.unjustifiedAbsences} falta(s) não justif.
          </div>
        </div>

        <div
          style={{ '--stagger-delay': `${computeStaggerDelayMs(3)}ms` } as React.CSSProperties}
          className="min-w-0 kpi-stagger bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-4 xl:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none"
        >
          <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] truncate">
            Alertas Pendentes
          </div>
          <div
            className={`text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${
              kpis.pendingAlerts.length > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {kpis.pendingAlerts.length}
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 tabular-nums truncate">
            {recentAlerts.length} ativo(s) no painel
          </div>
        </div>
      </section>

      {/* Tabela limpa de Alunos + Bloco lateral compacto de Alertas Recentes */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-4 xl:gap-6 items-start">
        <section className="min-w-0 bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none overflow-visible">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">Alunos</h3>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                Resumo de média, faltas e ações individuais
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="text-xs font-semibold text-[#241EA8] dark:text-[#7C86FF] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              Ver todos
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {studentRows.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                {state.students.length === 0
                  ? 'Nenhum aluno cadastrado ainda'
                  : 'Nenhum aluno encontrado'}
              </p>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] max-w-sm mx-auto">
                {state.students.length === 0
                  ? 'Crie o primeiro estudante para gerar o acesso no Firebase Authentication e iniciar o acompanhamento.'
                  : 'Ajuste o termo da busca ou cadastre um novo estudante.'}
              </p>
              {state.students.length === 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={openNewStudentDrawer}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 color-transition cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    Cadastrar Primeiro Aluno
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="w-full">
              {/* Cabeçalho alinhado sem rolagem horizontal */}
              <div className="px-3.5 sm:px-5 py-2.5 border-b border-slate-200 dark:border-white/[0.06] flex items-center justify-between gap-2 sm:gap-4 text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
                <span className="flex-1 min-w-0">Estudante</span>
                <div className="shrink-0 flex items-center gap-2.5 sm:gap-5">
                  <span className="w-12 sm:w-16 text-right">Média</span>
                  <span className="w-10 sm:w-12 text-right">Faltas</span>
                  <span className="w-10 text-right">
                    <span className="sr-only">Ações</span>
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {studentRows.map(({ student, averagePct, absences }) => {
                  const cleanName = student.fullName.replace(' (Demo)', '');
                  return (
                    <div
                      key={student.id}
                      className="px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-2 sm:gap-4 w-full hover:bg-slate-50/70 dark:hover:bg-[#1B2436]/40 color-transition last:rounded-b-2xl"
                    >
                      <div className="flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3">
                        <div className="w-9 h-9 rounded-full bg-[#241EA8]/10 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#8C95FF] font-semibold text-xs flex items-center justify-center shrink-0">
                          {getInitials(cleanName)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                            {cleanName}
                          </div>
                          <div className="text-[11px] sm:text-xs font-mono text-slate-500 dark:text-[#94A3B8] truncate">
                            {student.studentCode}
                            {!student.reportPublished && ' · Rascunho'}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2.5 sm:gap-5">
                        <span
                          className={`w-12 sm:w-16 text-right font-mono text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap ${semanticPerformanceTextClass(
                            averagePct
                          )}`}
                        >
                          {averagePct !== null ? `${averagePct}%` : '—'}
                        </span>

                        <span
                          className={`w-10 sm:w-12 text-right font-mono text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap ${
                            absences > 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-600 dark:text-[#94A3B8]'
                          }`}
                        >
                          {absences}
                        </span>

                        <RowActionsMenu
                          label={`Ações para ${cleanName}`}
                          isOpen={openMenuId === student.id}
                          onToggle={() =>
                            setOpenMenuId((prev) => (prev === student.id ? null : student.id))
                          }
                          onClose={() => setOpenMenuId(null)}
                          items={[
                            {
                              id: 'report',
                              label: 'Ver Relatório',
                              icon: <Eye className="w-4 h-4 text-[#241EA8] dark:text-[#7C86FF]" />,
                              onClick: () => {
                                if (onPreviewStudent) {
                                  onPreviewStudent(student.id);
                                } else {
                                  onSelectStudent(student.id);
                                  onNavigate('individual_reports');
                                }
                              },
                            },
                            {
                              id: 'absence',
                              label: 'Lançar Falta',
                              icon: <CalendarX2 className="w-4 h-4 text-red-500" />,
                              onClick: () => {
                                setAbsenceStudent(student);
                                setAttStatus('Falta');
                                setAttContent('');
                                setAttObs('');
                              },
                            },
                            {
                              id: 'access',
                              label: 'Acesso / Login',
                              icon: <KeyRound className="w-4 h-4 text-slate-500 dark:text-slate-300" />,
                              onClick: () => openEditAccessDrawer(student),
                            },
                            {
                              id: 'resend-email',
                              label: 'Reenviar acesso por e-mail',
                              icon: <Mail className="w-4 h-4 text-[#241EA8] dark:text-[#7C86FF]" />,
                              dividerBefore: true,
                              onClick: () => void handleResendAccessEmail(student),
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

        {/* Bloco lateral compacto: Alertas Recentes */}
        <section className="min-w-0 bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Alertas Recentes
              </h3>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Prioridades automáticas da turma
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-semibold text-[#241EA8] dark:text-[#7C86FF] hover:underline cursor-pointer shrink-0"
            >
              Abrir todos
            </button>
          </div>

          {recentAlerts.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
              Nenhum alerta pendente no momento.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {recentAlerts.map((al) => {
                const st = state.students.find((s) => s.id === al.studentId);
                return (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => {
                      onSelectStudent(al.studentId);
                      onNavigate('alerts');
                    }}
                    className="w-full text-left py-3 first:pt-0 last:pb-0 flex items-start gap-3 hover:opacity-85 ui-press cursor-pointer"
                  >
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        al.severity === 'Crítica' ? 'text-red-500' : 'text-amber-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {st?.fullName.replace(' (Demo)', '') ?? 'Aluno'} · {al.alertType}
                      </div>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8] line-clamp-2 mt-0.5">
                        {al.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Slide-over: Novo Aluno ou Editar Acesso */}
      <SlideOverDrawer
        open={studentDrawerOpen}
        onClose={() => setStudentDrawerOpen(false)}
        title={editingStudent ? 'Editar Acesso do Aluno' : 'Cadastrar Novo Aluno'}
        subtitle={
          editingStudent
            ? `Código individual: ${editingStudent.studentCode}`
            : `Próximo código automático: ${generateNextStudentCode(state.students)}`
        }
      >
        <form id="quick-student-form" onSubmit={handleSaveStudent} className="space-y-4">
          <div>
            <label htmlFor="ov-st-name" className="block text-xs font-semibold mb-1.5">
              Nome completo *
            </label>
            <input
              id="ov-st-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ex.: Mariana Costa Silva"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>

          <div>
            <label htmlFor="ov-st-email" className="block text-xs font-semibold mb-1.5">
              E-mail de acesso *
            </label>
            <input
              id="ov-st-email"
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="aluno@plataformaexcelencia.edu.br"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>

          <div>
            <label htmlFor="ov-st-pass" className="block text-xs font-semibold mb-1.5">
              {editingStudent ? 'Nova senha (opcional — mín. 6 caracteres)' : 'Senha individual (mín. 6 caracteres) *'}
            </label>
            <div className="flex gap-2">
              <input
                id="ov-st-pass"
                type="text"
                required={!editingStudent}
                minLength={editingStudent ? undefined : 6}
                value={demoPassword}
                onChange={(e) => setDemoPassword(e.target.value)}
                placeholder={
                  editingStudent
                    ? 'Deixe em branco para manter a senha atual'
                    : 'Mínimo 6 caracteres'
                }
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm font-mono"
              />
              <button
                type="button"
                onClick={() => setDemoPassword(generateStudentPassword())}
                aria-label="Gerar nova senha"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#1B2436] inline-flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ov-st-course" className="block text-xs font-semibold mb-1.5">
                Curso pretendido
              </label>
              <input
                id="ov-st-course"
                type="text"
                value={targetCourse}
                onChange={(e) => setTargetCourse(e.target.value)}
                placeholder="Ex.: Medicina"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm"
              />
            </div>
            <div>
              <label htmlFor="ov-st-inst" className="block text-xs font-semibold mb-1.5">
                Instituição
              </label>
              <input
                id="ov-st-inst"
                type="text"
                value={targetInstitution}
                onChange={(e) => setTargetInstitution(e.target.value)}
                placeholder="Ex.: USP / UNICAMP"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ov-st-status" className="block text-xs font-semibold mb-1.5">
              Situação da matrícula
            </label>
            <CustomSelect
              id="ov-st-status"
              aria-label="Situação da matrícula"
              value={status}
              onChange={(val) => setStatus(val as StudentStatus)}
              options={[
                { value: 'active', label: 'Ativo' },
                { value: 'inactive', label: 'Inativo' },
                { value: 'blocked', label: 'Bloqueado' },
                { value: 'archived', label: 'Arquivado' },
              ]}
              className="w-full"
            />
          </div>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090E1A]/50 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                {reportPublished ? 'Publicado para o aluno' : 'Rascunho privado'}
              </div>
              <div className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                Controla se o estudante visualiza seu relatório no portal
              </div>
            </div>
            <input
              type="checkbox"
              checked={reportPublished}
              onChange={(e) => setReportPublished(e.target.checked)}
              className="w-5 h-5 accent-[#241EA8]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090E1A]/50 cursor-pointer">
            <div className="flex items-start gap-2.5 min-w-0">
              <Mail className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  Enviar dados de acesso por e-mail para o aluno
                </div>
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  Envia e-mail de boas-vindas com login, código e senha inicial
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={sendWelcomeEmail}
              onChange={(e) => setSendWelcomeEmail(e.target.checked)}
              className="w-5 h-5 accent-[#3B49DF] shrink-0"
            />
          </label>

          {formError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setStudentDrawerOpen(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-[#1B2436] text-xs font-semibold ui-press cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingStudent}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold ui-interactive cursor-pointer disabled:opacity-60"
            >
              {savingStudent
                ? 'Salvando...'
                : editingStudent
                  ? 'Salvar Alterações'
                  : 'Confirmar Cadastro'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Slide-over: Lançar Falta / Aula Rápida */}
      <SlideOverDrawer
        open={Boolean(absenceStudent)}
        onClose={() => setAbsenceStudent(null)}
        title="Registrar Frequência"
        subtitle={
          absenceStudent
            ? `${absenceStudent.fullName.replace(' (Demo)', '')} · ${absenceStudent.studentCode}`
            : ''
        }
      >
        <form onSubmit={handleSaveQuickAttendance} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="qa-status" className="block text-xs font-semibold mb-1.5">
                Situação
              </label>
              <CustomSelect
                id="qa-status"
                aria-label="Situação"
                value={attStatus}
                onChange={(val) => setAttStatus(val as AttendanceStatus)}
                options={[
                  { value: 'Falta', label: 'Falta (não justificada)' },
                  { value: 'Falta Justificada', label: 'Falta Justificada' },
                  { value: 'Doença', label: 'Doença' },
                  { value: 'Presença', label: 'Presença' },
                  { value: 'Atraso', label: 'Atraso' },
                ]}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="qa-date" className="block text-xs font-semibold mb-1.5">
                Data
              </label>
              <input
                id="qa-date"
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="qa-sub" className="block text-xs font-semibold mb-1.5">
              Disciplina
            </label>
            <CustomSelect
              id="qa-sub"
              aria-label="Disciplina"
              value={attSubjectId}
              onChange={setAttSubjectId}
              options={state.subjects.map((sub) => ({
                value: sub.id,
                label: sub.name,
              }))}
              className="w-full"
            />
          </div>

          <div>
            <label htmlFor="qa-cont" className="block text-xs font-semibold mb-1.5">
              Conteúdo ministrado *
            </label>
            <input
              id="qa-cont"
              type="text"
              required
              value={attContent}
              onChange={(e) => setAttContent(e.target.value)}
              placeholder="Ex.: Revisão de Funções e Logaritmos"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>

          <div>
            <label htmlFor="qa-obs" className="block text-xs font-semibold mb-1.5">
              Observação / Reposição
            </label>
            <textarea
              id="qa-obs"
              rows={2}
              value={attObs}
              onChange={(e) => setAttObs(e.target.value)}
              placeholder="Orientações de reposição para o aluno"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAbsenceStudent(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-[#1B2436] text-xs font-semibold ui-press cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold ui-interactive cursor-pointer"
            >
              Salvar na aba do aluno
            </button>
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
