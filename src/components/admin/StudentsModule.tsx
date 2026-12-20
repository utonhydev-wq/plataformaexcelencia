import React, { useMemo, useState } from 'react';
import {
  Archive,
  CalendarX2,
  Eye,
  KeyRound,
  Lock,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  UserPlus,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import { sendPortalEmailNotification } from '../../services/emailService';
import type { AttendanceStatus, Student, StudentStatus } from '../../types/academic';
import {
  calculateAcademicAverage,
  calculateAttendanceStats,
  generateNextStudentCode,
  generateStudentPassword,
} from '../../utils/academicMetrics';
import { semanticPerformanceTextClass } from '../common/ChartPrimitives';
import { ReportCover2026 } from '../common/ReportCover2026';
import { RowActionsMenu } from '../common/RowActionsMenu';
import { SlideOverDrawer } from '../common/SlideOverDrawer';

const STATUS_LABELS: Record<StudentStatus, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  blocked: 'Bloqueado',
  archived: 'Arquivado',
};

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

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';
const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';

export function StudentsModule({
  onPreviewStudent,
}: {
  onPreviewStudent: (studentId: string) => void;
}) {
  const { state, addStudent, updateStudent, deleteStudent, addAttendance, notify } = usePortal();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Slide-over rápido: Lançar Falta / Frequência
  const [absenceStudent, setAbsenceStudent] = useState<Student | null>(null);
  const [attSubjectId, setAttSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('Falta');
  const [attContent, setAttContent] = useState('');
  const [attObs, setAttObs] = useState('');

  const [fullName, setFullName] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [demoPassword, setDemoPassword] = useState(() => generateStudentPassword());
  const [targetCourse, setTargetCourse] = useState('');
  const [targetInstitution, setTargetInstitution] = useState('');
  const [enrollmentDate, setEnrollmentDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<StudentStatus>('active');
  const [allowPasswordChange, setAllowPasswordChange] = useState(true);
  const [reportPublished, setReportPublished] = useState(true);
  const [sendWelcomeEmail, setSendWelcomeEmail] = useState(true);
  const [notesPrivate, setNotesPrivate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setFullName('');
    setLoginEmail('');
    setDemoPassword(generateStudentPassword());
    setTargetCourse('');
    setTargetInstitution('');
    setEnrollmentDate(new Date().toISOString().slice(0, 10));
    setStatus('active');
    setAllowPasswordChange(true);
    setReportPublished(true);
    setSendWelcomeEmail(true);
    setNotesPrivate('');
    setFormError(null);
  };

  const openEdit = (s: Student) => {
    setEditingId(s.id);
    setFullName(s.fullName);
    setLoginEmail(s.loginEmail);
    setDemoPassword(s.demoPassword ?? '');
    setTargetCourse(s.targetCourse);
    setTargetInstitution(s.targetInstitution);
    setEnrollmentDate(s.enrollmentDate);
    setStatus(s.status);
    setAllowPasswordChange(s.allowPasswordChange);
    setReportPublished(s.reportPublished);
    setSendWelcomeEmail(false);
    setNotesPrivate(s.notesPrivate);
    setFormError(null);
    setDrawerOpen(true);
  };

  const handleResendAccessEmail = async (s: Student) => {
    const cleanName = s.fullName.replace(' (Demo)', '');
    const mailRes = await sendPortalEmailNotification({
      type: 'welcome',
      to: s.loginEmail,
      studentName: cleanName,
      studentCode: s.studentCode,
      loginEmail: s.loginEmail,
      initialPassword: s.demoPassword || undefined,
    });
    if (mailRes.ok) {
      notify(`Dados de acesso reenviados por e-mail para ${s.loginEmail}`);
    } else {
      notify(mailRes.error || 'Falha ao enviar dados de acesso por e-mail.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = fullName.trim();
    const cleanEmail = loginEmail.trim().toLowerCase();
    const cleanPassword = demoPassword.trim();

    if (!cleanName || !cleanEmail) {
      const msg = 'Nome completo e e-mail de login são obrigatórios.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }
    if (!editingId && cleanPassword.length < 6) {
      const msg = 'A senha do novo aluno deve conter no mínimo 6 caracteres.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }
    if (editingId && cleanPassword.length > 0 && cleanPassword.length < 6) {
      const msg = 'A nova senha do aluno deve conter no mínimo 6 caracteres.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }
    const emailConflict = state.students.find(
      (s) => s.loginEmail.toLowerCase() === cleanEmail && s.id !== editingId
    );
    if (emailConflict) {
      const msg = 'Já existe um aluno cadastrado com este e-mail de login.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const res = await updateStudent(editingId, {
          fullName: cleanName,
          loginEmail: cleanEmail,
          demoPassword: cleanPassword || undefined,
          targetCourse: targetCourse.trim(),
          targetInstitution: targetInstitution.trim(),
          enrollmentDate,
          status,
          allowPasswordChange,
          reportPublished,
          notesPrivate,
        });
        if (!res.ok) {
          const msg = res.error ?? 'Não foi possível atualizar o cadastro do aluno.';
          setFormError(msg);
          notify(msg, 'error');
          return;
        }
        const currentStudent = state.students.find((x) => x.id === editingId);
        notify('Cadastro e acesso do aluno atualizados');
        if (sendWelcomeEmail) {
          void sendPortalEmailNotification({
            type: 'welcome',
            to: cleanEmail,
            studentName: cleanName,
            studentCode: currentStudent?.studentCode,
            loginEmail: cleanEmail,
            initialPassword: cleanPassword || currentStudent?.demoPassword || undefined,
          }).then((mailRes) => {
            if (mailRes.ok) {
              notify(`Dados de acesso enviados por e-mail para ${cleanEmail}`);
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
          targetCourse: targetCourse.trim() || 'A definir',
          targetInstitution: targetInstitution.trim() || 'ENEM / Vestibulares',
          enrollmentDate,
          status,
          allowPasswordChange,
          reportPublished,
          notesPrivate,
        });
        if (!res.student) {
          const msg = res.error ?? 'Não foi possível cadastrar o estudante no Firebase.';
          setFormError(msg);
          notify(msg, 'error');
          return;
        }
        notify(`Aluno ${res.student.fullName} cadastrado com sucesso`);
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

      resetForm();
      setDrawerOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const copyCredentials = async (s: Student) => {
    const text = `Portal de Desempenho Acadêmico — Plataforma Excelência\nEstudante: ${s.fullName}\nCódigo Individual: ${s.studentCode}\nE-mail de Login: ${s.loginEmail}\nSenha Individual: ${s.demoPassword ?? '(definida no Firebase Auth)'}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // fallback silencioso
    }
    notify('Credenciais de acesso copiadas para a área de transferência');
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
        ? `Falta registrada para ${absenceStudent.fullName.split(' ')[0]}`
        : `${attStatus} registrada para ${absenceStudent.fullName.split(' ')[0]}`
    );
    setAbsenceStudent(null);
    setAttContent('');
    setAttObs('');
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.students
      .filter((s) => {
        const matchesSearch =
          !q ||
          s.fullName.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.loginEmail.toLowerCase().includes(q);
        const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
        return matchesSearch && matchesStatus;
      })
      .map((student) => {
        const stAssess = state.assessments.filter((a) => a.studentId === student.id);
        const stEssays = state.essays.filter((e) => e.studentId === student.id);
        const stAtt = state.attendance.filter((a) => a.studentId === student.id);
        const acad = calculateAcademicAverage(stAssess, stEssays, state.settings);
        const att = calculateAttendanceStats(stAtt);
        return {
          student,
          averagePct: acad.overallPct,
          absences: att.unjustifiedAbsences,
        };
      });
  }, [state, search, statusFilter]);

  const nextCodePreview = generateNextStudentCode(state.students);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Gestão de Alunos
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Código sequencial automático, credenciais individuais e controle de publicação.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setDrawerOpen(true);
          }}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 ui-interactive cursor-pointer self-start sm:self-auto"
        >
          <UserPlus className="w-4 h-4" />
          Novo Aluno
        </button>
      </div>

      {/* Filtros da lista */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Buscar aluno por nome, código ou e-mail"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, código PE-2027-XXXX ou e-mail..."
            className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111827] text-sm text-[#0F172A] dark:text-[#F8FAFC]"
          />
        </div>
        <select
          aria-label="Filtrar por situação"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sm:w-48 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111827] text-sm text-[#0F172A] dark:text-[#F8FAFC]"
        >
          <option value="all">Todas as situações</option>
          <option value="active">Ativos</option>
          <option value="inactive">Inativos</option>
          <option value="blocked">Bloqueados</option>
          <option value="archived">Arquivados</option>
        </select>
      </div>

      {/* Lista fluida de Alunos — zero rolagem horizontal no mobile e desktop */}
      <section className={`${CARD_CLASS} overflow-visible`}>
        {filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              {state.students.length === 0
                ? 'Nenhum aluno cadastrado ainda'
                : 'Nenhum aluno corresponde aos critérios de busca'}
            </p>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] max-w-sm mx-auto">
              {state.students.length === 0
                ? 'Cadastre o primeiro estudante para criar o acesso individual no Firebase e começar a lançar avaliações e redações.'
                : 'Tente alterar o filtro ou limpar o campo de busca.'}
            </p>
            {state.students.length === 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setDrawerOpen(true);
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 ui-interactive cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Cadastrar Primeiro Aluno
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="w-full">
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
              {filteredRows.map(({ student: s, averagePct, absences }) => {
                const cleanName = s.fullName.replace(' (Demo)', '');
                return (
                  <div
                    key={s.id}
                    className="px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-2 sm:gap-4 w-full hover:bg-slate-50/70 dark:hover:bg-[#1B2436]/40 color-transition last:rounded-b-2xl"
                  >
                    <div className="flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#241EA8]/10 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#8C95FF] font-semibold text-xs flex items-center justify-center shrink-0">
                        {getInitials(cleanName)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                            {cleanName}
                          </h3>
                          <span
                            className={`hidden sm:inline text-[11px] font-semibold shrink-0 ${
                              s.status === 'active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : s.status === 'blocked'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-slate-500 dark:text-[#94A3B8]'
                            }`}
                          >
                            · {STATUS_LABELS[s.status]}
                          </span>
                        </div>
                        <div className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                          <span className="font-mono">{s.studentCode}</span>
                          <span className="hidden md:inline"> · {s.loginEmail}</span>
                          <span className="hidden lg:inline">
                            {' '}
                            · {s.targetCourse} ({s.targetInstitution})
                          </span>
                          {!s.reportPublished && <span> · Rascunho</span>}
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
                        isOpen={openMenuId === s.id}
                        onToggle={() =>
                          setOpenMenuId((prev) => (prev === s.id ? null : s.id))
                        }
                        onClose={() => setOpenMenuId(null)}
                        items={[
                          {
                            id: 'report',
                            label: 'Ver Relatório',
                            icon: <Eye className="w-4 h-4 text-[#241EA8] dark:text-[#7C86FF]" />,
                            onClick: () => onPreviewStudent(s.id),
                          },
                          {
                            id: 'absence',
                            label: 'Lançar Falta',
                            icon: <CalendarX2 className="w-4 h-4 text-red-500" />,
                            onClick: () => {
                              setAbsenceStudent(s);
                              setAttStatus('Falta');
                              setAttContent('');
                              setAttObs('');
                            },
                          },
                          {
                            id: 'credentials',
                            label: 'Acesso / Login',
                            icon: <KeyRound className="w-4 h-4 text-slate-500 dark:text-slate-300" />,
                            onClick: () => void copyCredentials(s),
                          },
                          {
                            id: 'resend-email',
                            label: 'Reenviar acesso por e-mail',
                            icon: <Mail className="w-4 h-4 text-[#241EA8] dark:text-[#7C86FF]" />,
                            onClick: () => void handleResendAccessEmail(s),
                          },
                          {
                            id: 'edit',
                            label: 'Editar aluno',
                            icon: <Pencil className="w-4 h-4 text-slate-500 dark:text-slate-300" />,
                            dividerBefore: true,
                            onClick: () => openEdit(s),
                          },
                          {
                            id: 'toggle-block',
                            label: s.status === 'blocked' ? 'Reativar acesso' : 'Bloquear acesso',
                            icon:
                              s.status === 'blocked' ? (
                                <Unlock className="w-4 h-4 text-emerald-500" />
                              ) : (
                                <Lock className="w-4 h-4 text-amber-500" />
                              ),
                            onClick: async () => {
                              const nextStatus = s.status === 'blocked' ? 'active' : 'blocked';
                              const res = await updateStudent(s.id, { status: nextStatus });
                              if (!res.ok) {
                                notify(res.error ?? 'Falha ao atualizar status do aluno', 'error');
                                return;
                              }
                              notify(
                                nextStatus === 'blocked'
                                  ? `Acesso de ${cleanName} bloqueado`
                                  : `Acesso de ${cleanName} reativado`
                              );
                            },
                          },
                          {
                            id: 'archive',
                            label: s.status === 'archived' ? 'Desarquivar aluno' : 'Arquivar aluno',
                            icon: <Archive className="w-4 h-4 text-slate-500 dark:text-slate-300" />,
                            onClick: async () => {
                              const nextStatus = s.status === 'archived' ? 'active' : 'archived';
                              const res = await updateStudent(s.id, { status: nextStatus });
                              if (!res.ok) {
                                notify(res.error ?? 'Falha ao atualizar situação do aluno', 'error');
                                return;
                              }
                              notify(
                                nextStatus === 'archived'
                                  ? `Aluno ${cleanName} arquivado`
                                  : `Aluno ${cleanName} reativado`
                              );
                            },
                          },
                          {
                            id: 'delete',
                            label: 'Excluir cadastro',
                            icon: <Trash2 className="w-4 h-4" />,
                            tone: 'danger',
                            onClick: async () => {
                              const res = await deleteStudent(s.id);
                              if (res.ok) {
                                notify(`Cadastro de ${cleanName} excluído`);
                              } else {
                                notify(res.error ?? 'Falha ao excluir estudante', 'error');
                              }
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

      {/* Slide-over: Novo / Editar Aluno */}
      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editingId ? 'Editar Cadastro do Estudante' : 'Cadastrar Novo Estudante'}
        subtitle={
          editingId
            ? state.students.find((x) => x.id === editingId)?.studentCode
            : `Próximo código automático: ${nextCodePreview}`
        }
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
              form="student-drawer-form"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Confirmar Cadastro'}
            </button>
          </div>
        }
      >
        <form id="student-drawer-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="st-name" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              Nome completo *
            </label>
            <input
              id="st-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ex.: Beatriz Almeida Costa"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="st-email" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              E-mail de login individual *
            </label>
            <input
              id="st-email"
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="beatriz.costa@aluno.excelencia.edu.br"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="st-pass" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              {editingId ? 'Nova senha (opcional — mín. 6 caracteres)' : 'Senha individual (mín. 6 caracteres) *'}
            </label>
            <div className="flex gap-2">
              <input
                id="st-pass"
                type="text"
                required={!editingId}
                minLength={editingId ? undefined : 6}
                value={demoPassword}
                onChange={(e) => setDemoPassword(e.target.value)}
                placeholder={
                  editingId
                    ? 'Deixe em branco para manter a senha atual'
                    : 'Mínimo 6 caracteres'
                }
                className={`flex-1 ${INPUT_CLASS} font-mono`}
              />
              <button
                type="button"
                onClick={() => setDemoPassword(generateStudentPassword())}
                aria-label="Gerar nova senha segura"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-[#1B2436] inline-flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="st-course" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                Curso pretendido
              </label>
              <input
                id="st-course"
                type="text"
                value={targetCourse}
                onChange={(e) => setTargetCourse(e.target.value)}
                placeholder="Ex.: Medicina, Direito"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="st-inst" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                Instituição pretendida
              </label>
              <input
                id="st-inst"
                type="text"
                value={targetInstitution}
                onChange={(e) => setTargetInstitution(e.target.value)}
                placeholder="Ex.: USP / UNICAMP"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="st-date" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                Data de matrícula
              </label>
              <input
                id="st-date"
                type="date"
                value={enrollmentDate}
                onChange={(e) => setEnrollmentDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="st-status" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                Situação de matrícula
              </label>
              <select
                id="st-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as StudentStatus)}
                className={INPUT_CLASS}
              >
                <option value="active">Ativo</option>
                <option value="inactive">Inativo</option>
                <option value="blocked">Bloqueado</option>
                <option value="archived">Arquivado</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={reportPublished}
                onChange={(e) => setReportPublished(e.target.checked)}
                className="w-4 h-4 accent-[#3B49DF]"
              />
              Relatório publicado para visualização do aluno
            </label>
            <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={allowPasswordChange}
                onChange={(e) => setAllowPasswordChange(e.target.checked)}
                className="w-4 h-4 accent-[#3B49DF]"
              />
              Permitir troca de senha pelo estudante
            </label>
            <label className="flex items-center gap-2.5 text-xs font-medium text-[#0F172A] dark:text-slate-100 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={sendWelcomeEmail}
                onChange={(e) => setSendWelcomeEmail(e.target.checked)}
                className="w-4 h-4 accent-[#3B49DF]"
              />
              <Mail className="w-3.5 h-3.5 text-[#241EA8] dark:text-[#818CF8] shrink-0" />
              Enviar dados de acesso por e-mail para o aluno
            </label>
          </div>

          <div>
            <label htmlFor="st-notes" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              Observações privadas do professor (invisíveis ao aluno)
            </label>
            <textarea
              id="st-notes"
              rows={2}
              value={notesPrivate}
              onChange={(e) => setNotesPrivate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>

          {formError && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {formError}
            </p>
          )}
        </form>
      </SlideOverDrawer>

      {/* Slide-over rápido: Lançar Falta / Frequência */}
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
              <label htmlFor="sm-qa-status" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                Situação
              </label>
              <select
                id="sm-qa-status"
                value={attStatus}
                onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
                className={INPUT_CLASS}
              >
                <option value="Falta">Falta (não justificada)</option>
                <option value="Falta Justificada">Falta Justificada</option>
                <option value="Doença">Doença</option>
                <option value="Presença">Presença</option>
                <option value="Atraso">Atraso</option>
              </select>
            </div>
            <div>
              <label htmlFor="sm-qa-date" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                Data
              </label>
              <input
                id="sm-qa-date"
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label htmlFor="sm-qa-sub" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              Disciplina
            </label>
            <select
              id="sm-qa-sub"
              value={attSubjectId}
              onChange={(e) => setAttSubjectId(e.target.value)}
              className={INPUT_CLASS}
            >
              {state.subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sm-qa-cont" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              Conteúdo ministrado *
            </label>
            <input
              id="sm-qa-cont"
              type="text"
              required
              value={attContent}
              onChange={(e) => setAttContent(e.target.value)}
              placeholder="Ex.: Revisão de Funções e Logaritmos"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="sm-qa-obs" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              Observação / Reposição
            </label>
            <textarea
              id="sm-qa-obs"
              rows={2}
              value={attObs}
              onChange={(e) => setAttObs(e.target.value)}
              placeholder="Orientações de reposição para o aluno"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAbsenceStudent(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer"
            >
              Salvar na aba do aluno
            </button>
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

export function IndividualReportsModule({
  selectedStudentId,
  onSelectStudent,
}: {
  selectedStudentId: string;
  onSelectStudent: (id: string) => void;
}) {
  const { state, updateStudent, recordAuditExport, notify } = usePortal();
  const [notifyByEmail, setNotifyByEmail] = useState(true);
  const student =
    state.students.find((s) => s.id === selectedStudentId) ?? state.students[0];

  if (!student) {
    return (
      <div className={`${CARD_CLASS} p-8 text-center text-sm text-slate-500 dark:text-[#94A3B8]`}>
        Cadastre um aluno no módulo "Gestão de alunos" para visualizar relatórios individuais.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className={`${CARD_CLASS} p-4 flex flex-wrap items-center justify-between gap-4 no-print print:hidden`}>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="ind-rep-st" className="text-xs font-semibold text-slate-600 dark:text-[#94A3B8]">
            Prontuário de:
          </label>
          <select
            id="ind-rep-st"
            value={student.id}
            onChange={(e) => onSelectStudent(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC]"
          >
            {state.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName} ({s.studentCode})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={notifyByEmail}
              onChange={(e) => setNotifyByEmail(e.target.checked)}
              className="w-4 h-4 accent-[#3B49DF]"
            />
            <Mail className="w-3.5 h-3.5 text-[#241EA8] dark:text-[#818CF8]" />
            Notificar aluno por e-mail
          </label>
          <button
            type="button"
            onClick={async () => {
              const willPublish = !student.reportPublished;
              const res = await updateStudent(student.id, {
                reportPublished: willPublish,
              });
              if (!res.ok) {
                notify(res.error ?? 'Falha ao atualizar visibilidade do relatório', 'error');
                return;
              }
              notify(
                willPublish
                  ? 'Relatório publicado para o aluno'
                  : 'Relatório movido para rascunho privado'
              );
              if (willPublish && notifyByEmail && student.loginEmail) {
                void sendPortalEmailNotification({
                  type: 'report_published',
                  to: student.loginEmail,
                  studentName: student.fullName,
                }).then((mailRes) => {
                  if (mailRes.ok) {
                    notify(`Notificação de relatório enviada para ${student.loginEmail}`);
                  } else {
                    notify(
                      `Relatório publicado, mas o e-mail falhou: ${mailRes.error ?? 'erro SMTP.'}`,
                      'error'
                    );
                  }
                });
              }
            }}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              student.reportPublished
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-slate-200 dark:bg-[#1B2436] text-slate-800 dark:text-slate-200'
            }`}
          >
            {student.reportPublished
              ? 'Publicado para o aluno (Clique p/ Ocultar)'
              : 'Rascunho privado (Clique p/ Publicar)'}
          </button>
        </div>
      </div>

      <ReportCover2026
        student={student}
        state={state}
        isTeacherCopy={true}
        onExported={() => {
          recordAuditExport(`PDF Individual — ${student.studentCode}`);
          notify('Relatório PDF gerado');
        }}
      />
    </div>
  );
}
