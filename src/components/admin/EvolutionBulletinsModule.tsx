import React, { useMemo, useState } from 'react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { Award, Bell, CheckCircle2, Download, FileCheck, Mail, Plus, Trash2, TrendingUp } from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import { sendPortalEmailNotification } from '../../services/emailService';
import { DEFAULT_PDF_BLOCKS, exportStudentInstitutionalPdf } from '../../services/exportService';
import type { AcademicBulletin, NoticeType } from '../../types/academic';
import { analyzeTrend, calculateSubjectPerformance } from '../../utils/academicMetrics';
import {
  PORTAL_TOOLTIP_PROPS,
  PortalChartTooltip,
  useChartAnimationProps,
} from '../common/ChartPrimitives';
import { RowActionsMenu } from '../common/RowActionsMenu';
import { CustomSelect } from '../CustomSelect';
import { SlideOverDrawer } from '../common/SlideOverDrawer';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';
const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';

export const BULLETIN_18_BLOCKS = [
  '01. Capa Institucional 2027',
  '02. Identificação do Estudante e Objetivo',
  '03. Média Acadêmica Geral (Notas + Redações)',
  '04. Evolução de Avaliações e Simulados',
  '05. Redações ENEM — Notas e Competências C1–C5',
  '06. Tribunal do Santo Ofício (Prazos e Entregas)',
  '07. Diagnóstico Detalhado de Desvios C1–C5',
  '08. Desempenho por Disciplina e Área',
  '09. Banco de Questões e Aproveitamento %',
  '10. Mapa de Domínio Curricular (Níveis 1–6)',
  '11. Mapa de Dificuldades e Plano de Revisão',
  '12. Frequência e Diário de Classe (Faltas vs. Justificadas)',
  '13. Leituras e Repertório Acumulado',
  '14. Atividades Extracurriculares',
  '15. Índice de Produtividade Acadêmica',
  '16. Metas Individuais e Planejamento',
  '17. Conquistas Autorizadas',
  '18. Parecer Pedagógico Final — Prof. Felipe Henry',
];

export function EvolutionModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state } = usePortal();
  const chartAnim = useChartAnimationProps();
  const student = state.students.find((s) => s.id === selectedStudentId) ?? state.students[0];

  const stEssays = useMemo(
    () =>
      state.essays
        .filter((e) => e.studentId === student?.id && e.isDelivered && !e.isAnnulled)
        .sort((a, b) => a.sentAt.localeCompare(b.sentAt)),
    [state.essays, student]
  );

  const stAssess = useMemo(
    () =>
      state.assessments
        .filter((a) => a.studentId === student?.id)
        .sort((a, b) => a.assessmentDate.localeCompare(b.assessmentDate)),
    [state.assessments, student]
  );

  const essayTrend = analyzeTrend(stEssays.map((e) => e.totalScore));
  const assessTrend = analyzeTrend(
    stAssess.map((a) => Math.round((a.score / Math.max(1, a.maxScore)) * 100))
  );

  const radarData = useMemo(() => {
    if (!student) return [];
    const perf = calculateSubjectPerformance(student.id, state);
    const areas = ['Linguagens', 'Ciências Humanas', 'Ciências da Natureza', 'Matemática'];
    const rows = areas.map((area) => {
      const subset = perf.filter((p) => p.area === area && p.combinedPct !== null);
      const avg =
        subset.length > 0
          ? Math.round(subset.reduce((a, b) => a + (b.combinedPct ?? 0), 0) / subset.length)
          : 0;
      return { area, desempenho: avg };
    });
    const essayAvgPct =
      stEssays.length > 0
        ? Math.round(
            stEssays.reduce((a, e) => a + (e.totalScore / e.maxScore) * 100, 0) / stEssays.length
          )
        : 0;
    rows.push({ area: 'Redação', desempenho: essayAvgPct });
    return rows;
  }, [student, state, stEssays]);

  if (!student) return null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Evolução Comparativa — {student.fullName}
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
          Diferencia evolução consistente de oscilações pontuais nas 5 grandes áreas do ENEM.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={`${CARD_CLASS} p-5 space-y-2`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-[#94A3B8]">
              Tendência em Redações
            </span>
            <TrendingUp className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
          </div>
          <div className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">{essayTrend.label}</div>
          <div className="text-xs font-mono text-slate-500 dark:text-[#94A3B8] tabular-nums">
            1º vs. Último: {essayTrend.deltaFirstLast > 0 ? '+' : ''}
            {essayTrend.deltaFirstLast} pts · Inclinação: {essayTrend.slope}/ciclo
          </div>
        </div>

        <div className={`${CARD_CLASS} p-5 space-y-2`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-[#94A3B8]">
              Tendência em Avaliações
            </span>
            <TrendingUp className="w-4 h-4 text-cyan-500" />
          </div>
          <div className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">{assessTrend.label}</div>
          <div className="text-xs font-mono text-slate-500 dark:text-[#94A3B8] tabular-nums">
            1º vs. Último: {assessTrend.deltaFirstLast > 0 ? '+' : ''}
            {assessTrend.deltaFirstLast}% · Inclinação: {assessTrend.slope}/ciclo
          </div>
        </div>
      </div>

      <div className={`${CARD_CLASS} p-5 min-w-0`}>
        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Radar Interdisciplinar (5 Grandes Áreas)
        </h3>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
          Equilíbrio percentual entre Linguagens, Humanas, Natureza, Matemática e Redação
        </p>
        <div className="h-60 sm:h-72 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={radarData}>
              <PolarGrid stroke="rgba(148,163,184,0.25)" />
              <PolarAngleAxis dataKey="area" tick={{ fontSize: 12 }} />
              <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
              <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit="%" />} />
              <Radar
                name="Aproveitamento"
                dataKey="desempenho"
                stroke="#3B49DF"
                fill="#3B49DF"
                fillOpacity={0.25}
                {...chartAnim}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export function BulletinsModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addBulletin, toggleBulletinAuthorization, deleteBulletin, recordAuditExport, notify } =
    usePortal();
  const defaultSt = selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [studentId, setStudentId] = useState(defaultSt);
  const [periodType, setPeriodType] = useState<AcademicBulletin['periodType']>('Bimestral');
  const [periodLabel, setPeriodLabel] = useState('2º Bimestre 2027 (Abr–Mai)');
  const [periodStart, setPeriodStart] = useState('2027-04-01');
  const [periodEnd, setPeriodEnd] = useState('2027-05-31');
  const [teacherSummary, setTeacherSummary] = useState('');
  const [notifyByEmail, setNotifyByEmail] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !periodLabel.trim()) return;
    addBulletin({
      studentId: sid,
      periodType,
      periodLabel: periodLabel.trim(),
      periodStart,
      periodEnd,
      teacherSummary:
        teacherSummary.trim() || 'Boletim consolidado automaticamente para revisão do Prof. Felipe Henry.',
      isAuthorized: false,
    });
    notify('Rascunho de boletim gerado — revise e libere ao aluno');
    setTeacherSummary('');
    setDrawerOpen(false);
  };

  const rows = state.bulletins.filter(
    (b) => selectedStudentId === 'all' || b.studentId === selectedStudentId
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Boletins Acadêmicos
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Fechamento mensal, bimestral, semestral ou anual com 18 blocos e liberação controlada.
          </p>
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
            onClick={() => setDrawerOpen(true)}
            className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 text-center leading-snug cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Novo Boletim
          </button>
        </div>
      </div>

      <details className={`${CARD_CLASS} p-4`}>
        <summary className="text-xs font-bold text-[#241EA8] dark:text-[#818CF8] cursor-pointer">
          Ver os 18 blocos incluídos automaticamente em cada boletim
        </summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-3 text-xs text-slate-600 dark:text-slate-300">
          {BULLETIN_18_BLOCKS.map((b) => (
            <div key={b}>{b}</div>
          ))}
        </div>
      </details>

      <div className="space-y-3">
        {rows.map((b) => {
          const st = state.students.find((s) => s.id === b.studentId);
          return (
            <div
              key={b.id}
              className={`${CARD_CLASS} p-4 sm:p-5 flex items-start justify-between gap-3`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-xs text-slate-500 dark:text-[#94A3B8] flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono font-bold text-[#241EA8] dark:text-[#818CF8]">
                    {b.periodType}
                  </span>
                  <span>·</span>
                  <span className="truncate">{st?.fullName}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {b.periodStart} a {b.periodEnd}
                  </span>
                  <span>·</span>
                  <span
                    className={
                      b.isAuthorized
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-amber-600 dark:text-amber-400 font-semibold'
                    }
                  >
                    {b.isAuthorized ? 'Publicado para o aluno' : 'Rascunho'}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] break-words">
                  {b.periodLabel}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                  {b.teacherSummary}
                </p>
              </div>
              <div className="shrink-0">
                <RowActionsMenu
                  label={`Ações do boletim ${b.periodLabel}`}
                  isOpen={openMenuId === b.id}
                  onToggle={() => setOpenMenuId((cur) => (cur === b.id ? null : b.id))}
                  onClose={() => setOpenMenuId(null)}
                  items={[
                    {
                      id: 'toggle-auth',
                      label: b.isAuthorized ? 'Revogar Liberação' : 'Autorizar e Liberar',
                      icon: <FileCheck className="w-4 h-4" />,
                      tone: 'accent',
                      onClick: () => {
                        const willAuthorize = !b.isAuthorized;
                        toggleBulletinAuthorization(b.id);
                        notify(
                          willAuthorize
                            ? 'Boletim autorizado e liberado ao aluno'
                            : 'Liberação do boletim revogada'
                        );
                        if (willAuthorize && notifyByEmail && st?.loginEmail) {
                          void sendPortalEmailNotification({
                            type: 'report_published',
                            to: st.loginEmail,
                            studentName: st.fullName,
                            periodLabel: b.periodLabel,
                          }).then((mailRes) => {
                            if (mailRes.ok) {
                              notify(`Notificação do relatório enviada para ${st.loginEmail}`);
                            } else {
                              notify(
                                `Boletim liberado, mas o e-mail falhou: ${mailRes.error ?? 'erro SMTP.'}`,
                                'error'
                              );
                            }
                          });
                        }
                      },
                    },
                    ...(st
                      ? [
                          {
                            id: 'pdf',
                            label: 'Baixar PDF',
                            icon: <Download className="w-4 h-4" />,
                            onClick: () => {
                              exportStudentInstitutionalPdf(st, state, DEFAULT_PDF_BLOCKS, true);
                              recordAuditExport(`Boletim PDF ${b.periodLabel} — ${st.studentCode}`);
                              notify('PDF do boletim gerado');
                            },
                          },
                        ]
                      : []),
                    {
                      id: 'delete',
                      label: 'Excluir boletim',
                      icon: <Trash2 className="w-4 h-4" />,
                      tone: 'danger',
                      dividerBefore: true,
                      onClick: () => {
                        deleteBulletin(b.id);
                        notify('Boletim excluído');
                      },
                    },
                  ]}
                />
              </div>
            </div>
          );
        })}
      </div>

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Gerar Novo Boletim"
        subtitle="O boletim é criado como rascunho privado até sua liberação explícita."
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDrawerOpen(false)} className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer">
              Cancelar
            </button>
            <button type="submit" form="bulletin-drawer-form" className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer">
              Gerar Rascunho
            </button>
          </div>
        }
      >
        <form id="bulletin-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bl-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Aluno</label>
              <CustomSelect
                id="bl-st"
                value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
                disabled={selectedStudentId !== 'all'}
                onChange={setStudentId}
                options={state.students.map((s) => ({ value: s.id, label: s.fullName }))}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="bl-type" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Periodicidade</label>
              <CustomSelect
                id="bl-type"
                value={periodType}
                onChange={(val) => setPeriodType(val as AcademicBulletin['periodType'])}
                options={[
                  { value: 'Mensal', label: 'Mensal' },
                  { value: 'Bimestral', label: 'Bimestral' },
                  { value: 'Semestral', label: 'Semestral' },
                  { value: 'Anual', label: 'Anual' },
                ]}
                className="w-full"
              />
            </div>
          </div>
          <div>
            <label htmlFor="bl-lbl" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Rótulo do período *</label>
            <input id="bl-lbl" type="text" required value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} className={INPUT_CLASS} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bl-start" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Início</label>
              <input id="bl-start" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="bl-end" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Término</label>
              <input id="bl-end" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} className={INPUT_CLASS} />
            </div>
          </div>
          <div>
            <label htmlFor="bl-sum" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Síntese pedagógica</label>
            <textarea id="bl-sum" rows={3} value={teacherSummary} onChange={(e) => setTeacherSummary(e.target.value)} placeholder="Parecer do Prof. Felipe Henry para o período..." className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm" />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

export function AchievementsModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addAchievement, toggleAchievementAuthorization, deleteAchievement, notify } = usePortal();
  const defaultSt = selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [studentId, setStudentId] = useState(defaultSt);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [milestoneCategory, setMilestoneCategory] = useState('Desempenho');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !title.trim()) return;
    addAchievement({
      studentId: sid,
      title: title.trim(),
      description: description.trim(),
      milestoneCategory,
      earnedDate: new Date().toISOString().slice(0, 10),
      isAuthorized: false,
    });
    notify('Marco acadêmico criado');
    setTitle('');
    setDescription('');
  };

  const rows = state.achievements.filter(
    (a) => selectedStudentId === 'all' || a.studentId === selectedStudentId
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Conquistas e Reconhecimento
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
          Marcos individuais saudáveis exibidos ao estudante após sua autorização.
        </p>
      </div>

      <form onSubmit={handleAdd} className={`${CARD_CLASS} p-4 grid grid-cols-1 sm:grid-cols-12 gap-3`}>
        <CustomSelect
          aria-label="Aluno"
          value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
          disabled={selectedStudentId !== 'all'}
          onChange={setStudentId}
          options={state.students.map((s) => ({ value: s.id, label: s.fullName }))}
          className="sm:col-span-3 w-full"
        />
        <input type="text" required aria-label="Título da conquista" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título do marco *" className={`sm:col-span-3 ${INPUT_CLASS}`} />
        <input type="text" aria-label="Descrição da conquista" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição motivacional" className={`sm:col-span-4 ${INPUT_CLASS}`} />
        <button type="submit" className="sm:col-span-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold cursor-pointer">
          Criar Marco
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rows.map((a) => {
          const st = state.students.find((s) => s.id === a.studentId);
          return (
            <div key={a.id} className={`${CARD_CLASS} p-4 flex items-start justify-between gap-3`}>
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <Award className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-slate-500 dark:text-[#94A3B8] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span className="truncate">{st?.fullName}</span>
                    <span>·</span>
                    <span>{a.milestoneCategory}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{a.earnedDate}</span>
                  </div>
                  <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 break-words">
                    {a.title}
                  </h4>
                  {a.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                      {a.description}
                    </p>
                  )}
                  <div className="mt-2">
                    <span
                      className={`text-[11px] font-semibold ${
                        a.isAuthorized
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {a.isAuthorized ? 'Autorizada ao aluno' : 'Rascunho privado'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="shrink-0">
                <RowActionsMenu
                  label={`Ações da conquista ${a.title}`}
                  isOpen={openMenuId === a.id}
                  onToggle={() => setOpenMenuId((cur) => (cur === a.id ? null : a.id))}
                  onClose={() => setOpenMenuId(null)}
                  items={[
                    {
                      id: 'toggle-auth',
                      label: a.isAuthorized ? 'Ocultar do aluno' : 'Autorizar exibição',
                      icon: <CheckCircle2 className="w-4 h-4" />,
                      tone: 'accent',
                      onClick: () => {
                        toggleAchievementAuthorization(a.id);
                        notify(a.isAuthorized ? 'Conquista ocultada' : 'Conquista liberada ao aluno');
                      },
                    },
                    {
                      id: 'delete',
                      label: 'Excluir conquista',
                      icon: <Trash2 className="w-4 h-4" />,
                      tone: 'danger',
                      dividerBefore: true,
                      onClick: () => {
                        deleteAchievement(a.id);
                        notify('Conquista removida');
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
  );
}

export function NoticesModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addNotice, deleteNotice, notify } = usePortal();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [targetStudent, setTargetStudent] = useState<string>(
    selectedStudentId === 'all' ? 'all' : selectedStudentId
  );
  const [noticeType, setNoticeType] = useState<NoticeType>('Geral');
  const [priority, setPriority] = useState<'Normal' | 'Alta' | 'Urgente'>('Normal');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [validUntil, setValidUntil] = useState('2027-06-30');
  const [notifyByEmail, setNotifyByEmail] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const emailTargetStudents = useMemo(() => {
    if (targetStudent === 'all') {
      return state.students.filter((s) => s.status === 'active' && Boolean(s.loginEmail));
    }
    const found = state.students.find((s) => s.id === targetStudent);
    return found && found.loginEmail ? [found] : [];
  }, [state.students, targetStudent]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanMessage = message.trim();
    if (!cleanTitle || !cleanMessage) return;

    addNotice({
      studentId: targetStudent === 'all' ? null : targetStudent,
      noticeType,
      title: cleanTitle,
      message: cleanMessage,
      priority,
      validUntil,
      isPublished: true,
    });
    notify('Aviso publicado para os estudantes');

    if (notifyByEmail) {
      const recipients = emailTargetStudents.map((s) => s.loginEmail);
      if (recipients.length === 0) {
        notify('Aviso salvo, mas não há alunos ativos com e-mail cadastrado para notificar.', 'info');
      } else {
        void sendPortalEmailNotification({
          type: 'notice',
          recipients,
          noticeTitle: cleanTitle,
          noticeMessage: cleanMessage,
          noticeType,
          noticePriority: priority,
        }).then((mailRes) => {
          if (mailRes.ok) {
            const count = mailRes.sentCount ?? recipients.length;
            notify(
              count === 1
                ? `Aviso enviado por e-mail para ${recipients[0]}`
                : `Aviso enviado por e-mail para ${count} alunos ativos`
            );
          } else {
            notify(
              `Aviso salvo no portal, mas o e-mail falhou: ${mailRes.error ?? 'erro SMTP.'}`,
              'error'
            );
          }
        });
      }
    }

    setTitle('');
    setMessage('');
    setNotifyByEmail(true);
    setDrawerOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Avisos e Comunicados
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Comunicados gerais ou individuais com rastreamento de leitura.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 text-center leading-snug cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          Novo Aviso
        </button>
      </div>

      <div className="space-y-3">
        {state.notices.map((n) => {
          const target = n.studentId
            ? state.students.find((s) => s.id === n.studentId)?.fullName ?? 'Aluno'
            : 'Turma Completa (Geral)';
          return (
            <div
              key={n.id}
              className={`${CARD_CLASS} p-4 sm:p-5 flex items-start justify-between gap-3`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-xs text-slate-500 dark:text-[#94A3B8] flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span
                    className={`font-bold ${
                      n.priority === 'Urgente'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-[#241EA8] dark:text-[#818CF8]'
                    }`}
                  >
                    {n.noticeType} ({n.priority})
                  </span>
                  <span>·</span>
                  <span className="truncate">Para: {target}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">{n.createdAt}</span>
                  <span>·</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    Lido por {n.readByStudentIds.length} aluno(s)
                  </span>
                </div>
                <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] break-words">
                  {n.title}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                  {n.message}
                </p>
              </div>
              <div className="shrink-0">
                <RowActionsMenu
                  label={`Ações do aviso ${n.title}`}
                  isOpen={openMenuId === n.id}
                  onToggle={() => setOpenMenuId((cur) => (cur === n.id ? null : n.id))}
                  onClose={() => setOpenMenuId(null)}
                  items={[
                    {
                      id: 'delete',
                      label: 'Excluir aviso',
                      icon: <Trash2 className="w-4 h-4" />,
                      tone: 'danger',
                      onClick: () => {
                        deleteNotice(n.id);
                        notify('Aviso excluído');
                      },
                    },
                  ]}
                />
              </div>
            </div>
          );
        })}
      </div>

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Publicar Novo Aviso"
        subtitle="O comunicado aparecerá imediatamente na tela inicial e na aba Avisos."
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDrawerOpen(false)} className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer">
              Cancelar
            </button>
            <button type="submit" form="notice-drawer-form" className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer">
              <Bell className="w-4 h-4" /> Publicar Aviso
            </button>
          </div>
        }
      >
        <form id="notice-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="nt-dest" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Destinatário</label>
              <CustomSelect
                id="nt-dest"
                value={targetStudent}
                onChange={setTargetStudent}
                options={[
                  { value: 'all', label: 'Todos os alunos (Geral)' },
                  ...state.students.map((s) => ({ value: s.id, label: s.fullName })),
                ]}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="nt-type" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Tipo</label>
              <CustomSelect
                id="nt-type"
                value={noticeType}
                onChange={(val) => setNoticeType(val as NoticeType)}
                options={[
                  'Geral',
                  'Individual',
                  'Urgente',
                  'Lembrete',
                  'Ausência',
                  'Baixo Desempenho',
                  'Nova Redação',
                ].map((t) => ({ value: t, label: t }))}
                className="w-full"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="nt-prio" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Prioridade</label>
              <CustomSelect
                id="nt-prio"
                value={priority}
                onChange={(val) => setPriority(val as 'Normal' | 'Alta' | 'Urgente')}
                options={[
                  { value: 'Normal', label: 'Normal' },
                  { value: 'Alta', label: 'Alta' },
                  { value: 'Urgente', label: 'Urgente' },
                ]}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="nt-val" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Válido até</label>
              <input id="nt-val" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={INPUT_CLASS} />
            </div>
          </div>
          <div>
            <label htmlFor="nt-title" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Título *</label>
            <input id="nt-title" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título do comunicado" className={INPUT_CLASS} />
          </div>
          <div>
            <label htmlFor="nt-msg" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Mensagem *</label>
            <textarea id="nt-msg" rows={3} required value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Mensagem clara ao estudante..." className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm" />
          </div>
          <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090E1A]/50 cursor-pointer">
            <div className="flex items-start gap-2.5 min-w-0">
              <Mail className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  Notificar alunos por e-mail
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {emailTargetStudents.length > 0
                    ? `Dispara cópia oculta para ${emailTargetStudents.length} destinatário(s) ativo(s)`
                    : 'Nenhum destinatário ativo com e-mail encontrado neste filtro'}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={notifyByEmail}
              onChange={(e) => setNotifyByEmail(e.target.checked)}
              className="w-5 h-5 accent-[#3B49DF] shrink-0"
            />
          </label>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
