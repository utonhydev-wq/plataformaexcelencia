import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, Eye, EyeOff, Lock, Plus, Trash2 } from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import type {
  ActivityCategory,
  ActivityStatus,
  BehaviorRecord,
  BehaviorType,
} from '../../types/academic';
import {
  EmptyChartState,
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

const ACTIVITY_CATEGORIES: ActivityCategory[] = [
  'Pesquisa',
  'Leitura complementar',
  'Resumo',
  'Seminário',
  'Produção textual',
  'Exercícios adicionais',
  'Simulados',
  'Projetos interdisciplinares',
  'Atividades de revisão',
];

const BEHAVIOR_TYPES: BehaviorType[] = [
  'Conversas excessivas',
  'Desatenção',
  'Atrasos',
  'Desrespeito',
  'Descumprimento de atividades',
  'Comportamento inadequado',
  'Interrupções recorrentes',
  'Conduta positiva',
  'Participação exemplar',
];

export function ReadingsModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addReading, deleteReading, notify } = usePortal();
  const chartAnim = useChartAnimationProps();
  const defaultSt = selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [studentId, setStudentId] = useState(defaultSt);
  const [bookTitle, setBookTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [readingDate, setReadingDate] = useState(new Date().toISOString().slice(0, 10));
  const [pagesRead, setPagesRead] = useState('45');
  const [chaptersCompleted, setChaptersCompleted] = useState('');
  const [relatedActivity, setRelatedActivity] = useState('');
  const [isPublished, setIsPublished] = useState(true);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !bookTitle.trim()) return;
    addReading({
      studentId: sid,
      bookTitle: bookTitle.trim(),
      author: author.trim(),
      readingDate,
      pagesRead: Math.max(1, Number(pagesRead) || 1),
      chaptersCompleted: chaptersCompleted.trim(),
      relatedActivity: relatedActivity.trim(),
      isPublished,
    });
    notify(isPublished ? 'Leitura salva e publicada para o aluno' : 'Leitura salva em rascunho');
    setBookTitle('');
    setAuthor('');
    setChaptersCompleted('');
    setRelatedActivity('');
    setDrawerOpen(false);
  };

  const rows = state.readings
    .filter((r) => selectedStudentId === 'all' || r.studentId === selectedStudentId)
    .sort((a, b) => a.readingDate.localeCompare(b.readingDate));

  const accumulatedChart = useMemo(() => {
    let acc = 0;
    return rows.map((r) => {
      acc += r.pagesRead;
      return { data: r.readingDate, paginas: r.pagesRead, acumulado: acc };
    });
  }, [rows]);

  const totalPages = rows.reduce((a, b) => a + b.pagesRead, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Leituras e Repertório
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Total acumulado: <strong className="font-mono text-[#241EA8] dark:text-[#818CF8]">{totalPages} páginas</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 ui-interactive cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Nova Leitura
        </button>
      </div>

      <div className={`${CARD_CLASS} p-5 min-w-0`}>
        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Evolução Acumulada de Páginas Lidas
        </h3>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
          Crescimento contínuo do repertório literário e sociocultural
        </p>
        {accumulatedChart.length === 0 ? (
          <EmptyChartState
            title="Nenhuma leitura registrada"
            actionLabel="Nova Leitura"
            onAction={() => setDrawerOpen(true)}
          />
        ) : (
          <div className="h-64 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={accumulatedChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="data" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" págs" />} />
                <Area
                  type="monotone"
                  dataKey="acumulado"
                  name="Páginas Acumuladas"
                  stroke="#06B6D4"
                  fill="#06B6D4"
                  fillOpacity={0.18}
                  {...chartAnim}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        {rows.map((r) => {
          const st = state.students.find((s) => s.id === r.studentId);
          return (
            <div
              key={r.id}
              className={`${CARD_CLASS} p-4 flex flex-wrap items-center justify-between gap-3`}
            >
              <div>
                <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  {r.bookTitle} {r.author ? `— ${r.author}` : ''}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                  {st?.fullName} · {r.readingDate} · {r.pagesRead} páginas
                  {r.chaptersCompleted ? ` · ${r.chaptersCompleted}` : ''}
                  {r.relatedActivity ? ` · ${r.relatedActivity}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  deleteReading(r.id);
                  notify('Leitura removida');
                }}
                aria-label={`Excluir leitura ${r.bookTitle}`}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Registrar Leitura"
        subtitle="Acompanhe livros, páginas lidas e repertório sociocultural."
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsPublished((v) => !v)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                isPublished
                  ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-white/[0.1] bg-slate-100 dark:bg-[#1B2436] text-slate-700 dark:text-slate-300'
              }`}
            >
              {isPublished ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              {isPublished ? 'Publicado' : 'Rascunho'}
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="reading-drawer-form"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer"
              >
                Salvar Leitura
              </button>
            </div>
          </div>
        }
      >
        <form id="reading-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rd-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Aluno</label>
              <CustomSelect
                id="rd-st"
                value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
                disabled={selectedStudentId !== 'all'}
                onChange={setStudentId}
                options={state.students.map((s) => ({ value: s.id, label: s.fullName }))}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="rd-date" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Data</label>
              <input id="rd-date" type="date" value={readingDate} onChange={(e) => setReadingDate(e.target.value)} className={INPUT_CLASS} />
            </div>
          </div>
          <div>
            <label htmlFor="rd-book" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Livro / Material *</label>
            <input id="rd-book" type="text" required value={bookTitle} onChange={(e) => setBookTitle(e.target.value)} placeholder="Ex.: Memórias Póstumas de Brás Cubas" className={INPUT_CLASS} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rd-author" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Autor</label>
              <input id="rd-author" type="text" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Machado de Assis" className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="rd-pages" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Páginas lidas</label>
              <input id="rd-pages" type="number" min={1} value={pagesRead} onChange={(e) => setPagesRead(e.target.value)} className={`${INPUT_CLASS} font-mono tabular-nums`} />
            </div>
          </div>
          <div>
            <label htmlFor="rd-chap" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Capítulos concluídos</label>
            <input id="rd-chap" type="text" value={chaptersCompleted} onChange={(e) => setChaptersCompleted(e.target.value)} placeholder="Ex.: Capítulos 1 a 10" className={INPUT_CLASS} />
          </div>
          <div>
            <label htmlFor="rd-rel" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Atividade relacionada</label>
            <input id="rd-rel" type="text" value={relatedActivity} onChange={(e) => setRelatedActivity(e.target.value)} placeholder="Ex.: Repertório para Redação e Literatura" className={INPUT_CLASS} />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

export function ActivitiesModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addActivity, updateActivityStatus, deleteActivity, notify } = usePortal();
  const chartAnim = useChartAnimationProps();
  const defaultSt = selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [studentId, setStudentId] = useState(defaultSt);
  const [subjectId, setSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ActivityCategory>('Pesquisa');
  const [dueDate, setDueDate] = useState('2027-06-15');
  const [description, setDescription] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !title.trim()) return;
    addActivity({
      studentId: sid,
      subjectId: subjectId || undefined,
      title: title.trim(),
      description: description.trim(),
      category,
      assignedDate: new Date().toISOString().slice(0, 10),
      dueDate,
      status: 'Pendente',
      maxScore: 10,
      comments: '',
      isPublished: true,
    });
    notify('Atividade extracurricular criada e publicada');
    setTitle('');
    setDescription('');
    setDrawerOpen(false);
  };

  const rows = state.activities.filter(
    (a) => selectedStudentId === 'all' || a.studentId === selectedStudentId
  );

  const statusCounts = useMemo(() => {
    const statuses: ActivityStatus[] = [
      'Pendente',
      'Em andamento',
      'Entregue',
      'Avaliada',
      'Entregue com atraso',
      'Não entregue',
    ];
    return statuses.map((st) => ({
      name: st,
      quantidade: rows.filter((r) => r.status === st).length,
    }));
  }, [rows]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Atividades Extracurriculares
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Pesquisas, seminários, resumos e projetos com controle de entrega.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 ui-interactive cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Nova Atividade
        </button>
      </div>

      <div className={`${CARD_CLASS} p-5 min-w-0`}>
        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-3">
          Status das Atividades
        </h3>
        <div className="h-60 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={statusCounts} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip />} />
              <Bar dataKey="quantidade" name="Atividades" fill="#3B49DF" radius={[6, 6, 0, 0]} {...chartAnim} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="space-y-2.5">
        {rows.map((act) => {
          const st = state.students.find((s) => s.id === act.studentId);
          const cleanName = (st?.fullName ?? 'Aluno').replace(' (Demo)', '');
          const statusColor =
            act.status === 'Avaliada' || act.status === 'Entregue'
              ? 'text-emerald-600 dark:text-emerald-400'
              : act.status === 'Não entregue' || act.status === 'Entregue com atraso'
                ? 'text-red-600 dark:text-red-400'
                : 'text-amber-600 dark:text-amber-400';

          return (
            <div
              key={act.id}
              className={`${CARD_CLASS} p-4 flex items-center justify-between gap-3 w-full`}
            >
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                  {act.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5 truncate">
                  {cleanName} · {act.category} · Prazo: <span className="font-mono">{act.dueDate}</span>
                  {act.score !== undefined ? ` · Nota: ${act.score}/${act.maxScore}` : ''}
                </div>
                <div className={`text-[11px] font-semibold mt-1 ${statusColor}`}>{act.status}</div>
              </div>
              <div className="shrink-0">
                <RowActionsMenu
                  label={`Ações para atividade ${act.title}`}
                  isOpen={openMenuId === act.id}
                  onToggle={() => setOpenMenuId((prev) => (prev === act.id ? null : act.id))}
                  onClose={() => setOpenMenuId(null)}
                  items={[
                    ...(['Entregue', 'Avaliada', 'Em andamento', 'Pendente', 'Entregue com atraso', 'Não entregue'] as ActivityStatus[])
                      .filter((statusOption) => statusOption !== act.status)
                      .map((statusOption) => ({
                        id: `status-${statusOption}`,
                        label: `Marcar: ${statusOption}`,
                        icon: <Check className="w-4 h-4 text-[#241EA8] dark:text-[#7C86FF]" />,
                        onClick: () => {
                          updateActivityStatus(act.id, statusOption);
                          notify(`Situação atualizada para ${statusOption}`);
                        },
                      })),
                    {
                      id: 'delete',
                      label: 'Excluir atividade',
                      icon: <Trash2 className="w-4 h-4" />,
                      tone: 'danger',
                      dividerBefore: true,
                      onClick: () => {
                        deleteActivity(act.id);
                        notify('Atividade removida');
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
        title="Nova Atividade Extracurricular"
        subtitle="Atribua pesquisas, projetos ou listas complementares com prazo."
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDrawerOpen(false)} className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer">
              Cancelar
            </button>
            <button type="submit" form="activity-drawer-form" className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer">
              Criar Atividade
            </button>
          </div>
        }
      >
        <form id="activity-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="act-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Aluno</label>
              <CustomSelect
                id="act-st"
                value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
                disabled={selectedStudentId !== 'all'}
                onChange={setStudentId}
                options={state.students.map((s) => ({ value: s.id, label: s.fullName }))}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="act-cat" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Categoria</label>
              <CustomSelect
                id="act-cat"
                value={category}
                onChange={(val) => setCategory(val as ActivityCategory)}
                options={ACTIVITY_CATEGORIES.map((c) => ({ value: c, label: c }))}
                className="w-full"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="act-sub" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Disciplina</label>
              <CustomSelect
                id="act-sub"
                value={subjectId}
                onChange={setSubjectId}
                options={state.subjects.map((sub) => ({ value: sub.id, label: sub.name }))}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="act-due" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Prazo</label>
              <input id="act-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={INPUT_CLASS} />
            </div>
          </div>
          <div>
            <label htmlFor="act-title" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Nome da atividade *</label>
            <input id="act-title" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Projeto Interdisciplinar — Transição Energética" className={INPUT_CLASS} />
          </div>
          <div>
            <label htmlFor="act-desc" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Descrição</label>
            <textarea id="act-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm" />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

export function BehaviorModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addBehavior, toggleBehaviorAck, deleteBehavior, notify } = usePortal();
  const defaultSt = selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [studentId, setStudentId] = useState(defaultSt);
  const [recordType, setRecordType] = useState<BehaviorType>('Conduta positiva');
  const [severity, setSeverity] = useState<BehaviorRecord['severity']>('Positiva');
  const [actionTaken, setActionTaken] = useState('');
  const [observation, setObservation] = useState('');
  const [isPublished, setIsPublished] = useState(false);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid) return;
    const isPraise =
      recordType === 'Conduta positiva' || recordType === 'Participação exemplar';
    addBehavior({
      studentId: sid,
      recordDate: new Date().toISOString().slice(0, 10),
      recordType,
      polarity: isPraise ? 'praise' : 'warning',
      severity: isPraise ? 'Positiva' : severity,
      actionTaken: actionTaken.trim(),
      observation: observation.trim(),
      studentAcknowledged: false,
      isPublished,
    });
    notify(isPublished ? 'Registro de conduta salvo e publicado' : 'Registro confidencial salvo');
    setActionTaken('');
    setObservation('');
    setDrawerOpen(false);
  };

  const rows = state.behaviors.filter(
    (b) => selectedStudentId === 'all' || b.studentId === selectedStudentId
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Comportamento, Advertências e Elogios
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Registros confidenciais de conduta — estritamente desvinculados das médias acadêmicas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Novo Registro
        </button>
      </div>

      <div className="space-y-3">
        {rows.map((b) => {
          const st = state.students.find((s) => s.id === b.studentId);
          return (
            <div
              key={b.id}
              className={`${CARD_CLASS} p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-bold ${
                      b.polarity === 'praise'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {b.recordType} ({b.severity})
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{st?.fullName}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-slate-500 dark:text-[#94A3B8]">{b.recordDate}</span>
                  {!b.isPublished && (
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-[#94A3B8]">
                      <Lock className="w-3 h-3" /> Confidencial
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{b.observation}</p>
                {b.actionTaken && (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Providência: {b.actionTaken}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    toggleBehaviorAck(b.id);
                    notify('Status de ciência atualizado');
                  }}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                    b.studentAcknowledged
                      ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  {b.studentAcknowledged ? 'Ciência confirmada' : 'Marcar ciência'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteBehavior(b.id);
                    notify('Registro removido');
                  }}
                  aria-label="Excluir registro comportamental"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Registrar Conduta ou Elogio"
        subtitle="Por padrão fica confidencial ao professor; ative a publicação se desejar compartilhar."
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsPublished((v) => !v)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                isPublished
                  ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-white/[0.1] bg-slate-100 dark:bg-[#1B2436] text-slate-700 dark:text-slate-300'
              }`}
            >
              {isPublished ? <Eye className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              {isPublished ? 'Visível ao aluno' : 'Confidencial (privado)'}
            </button>
            <button
              type="submit"
              form="behavior-drawer-form"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer"
            >
              Salvar Registro
            </button>
          </div>
        }
      >
        <form id="behavior-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div>
            <label htmlFor="bh-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Aluno</label>
            <CustomSelect
              id="bh-st"
              value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
              disabled={selectedStudentId !== 'all'}
              onChange={setStudentId}
              options={state.students.map((s) => ({ value: s.id, label: s.fullName }))}
              className="w-full"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bh-type" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Tipo</label>
              <CustomSelect
                id="bh-type"
                value={recordType}
                onChange={(val) => setRecordType(val as BehaviorType)}
                options={BEHAVIOR_TYPES.map((t) => ({ value: t, label: t }))}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="bh-sev" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Gravidade</label>
              <CustomSelect
                id="bh-sev"
                value={severity}
                onChange={(val) => setSeverity(val as BehaviorRecord['severity'])}
                options={[
                  { value: 'Positiva', label: 'Positiva (Elogio)' },
                  { value: 'Leve', label: 'Leve' },
                  { value: 'Moderada', label: 'Moderada' },
                  { value: 'Grave', label: 'Grave' },
                ]}
                className="w-full"
              />
            </div>
          </div>
          <div>
            <label htmlFor="bh-act" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Providência / orientação</label>
            <input id="bh-act" type="text" value={actionTaken} onChange={(e) => setActionTaken(e.target.value)} className={INPUT_CLASS} />
          </div>
          <div>
            <label htmlFor="bh-obs" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Observação detalhada</label>
            <textarea id="bh-obs" rows={3} value={observation} onChange={(e) => setObservation(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm" />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

export function CommentsModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addComment, deleteComment, notify } = usePortal();
  const defaultSt = selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [studentId, setStudentId] = useState(defaultSt);
  const [subjectId, setSubjectId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<'public_student' | 'private_teacher'>('public_student');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !title.trim() || !body.trim()) return;
    addComment({
      studentId: sid,
      subjectId: subjectId || undefined,
      commentDate: new Date().toISOString().slice(0, 10),
      title: title.trim(),
      body: body.trim(),
      visibility,
      isDiaryEntry: visibility === 'private_teacher',
    });
    notify(
      visibility === 'public_student'
        ? 'Parecer publicado na área do aluno'
        : 'Anotação salva no diário privado'
    );
    setTitle('');
    setBody('');
    setDrawerOpen(false);
  };

  const rows = state.comments.filter(
    (c) => selectedStudentId === 'all' || c.studentId === selectedStudentId
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Comentários Pedagógicos
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Devolutivas públicas ao estudante e anotações restritas ao diário do professor.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Novo Comentário
        </button>
      </div>

      <div className="space-y-3">
        {rows.map((c) => {
          const st = state.students.find((s) => s.id === c.studentId);
          const sub = state.subjects.find((s) => s.id === c.subjectId);
          return (
            <div key={c.id} className={`${CARD_CLASS} p-4 sm:p-5 space-y-1.5`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 dark:text-[#94A3B8] flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {st?.fullName}
                    </span>
                    {sub && (
                      <>
                        <span>·</span>
                        <span>{sub.name}</span>
                      </>
                    )}
                    <span>·</span>
                    <span className="font-mono">{c.commentDate}</span>
                    <span>·</span>
                    <span
                      className={
                        c.visibility === 'public_student'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-amber-600 dark:text-amber-400 font-semibold'
                      }
                    >
                      {c.visibility === 'public_student' ? 'Publicado p/ Aluno' : 'Privado (Diário)'}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">
                    {c.title}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    deleteComment(c.id);
                    notify('Comentário excluído');
                  }}
                  aria-label={`Excluir comentário ${c.title}`}
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{c.body}</p>
            </div>
          );
        })}
      </div>

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Novo Comentário Pedagógico"
        subtitle="Escolha se o comentário será publicado para o aluno ou mantido no diário privado."
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDrawerOpen(false)} className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer">
              Cancelar
            </button>
            <button type="submit" form="comment-drawer-form" className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer">
              Salvar Comentário
            </button>
          </div>
        }
      >
        <form id="comment-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div>
            <label htmlFor="cm-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Aluno</label>
            <CustomSelect
              id="cm-st"
              value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
              disabled={selectedStudentId !== 'all'}
              onChange={setStudentId}
              options={state.students.map((s) => ({ value: s.id, label: s.fullName }))}
              className="w-full"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cm-sub" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Disciplina</label>
              <CustomSelect
                id="cm-sub"
                value={subjectId}
                onChange={setSubjectId}
                options={[
                  { value: '', label: 'Parecer geral' },
                  ...state.subjects.map((sub) => ({ value: sub.id, label: sub.name })),
                ]}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="cm-vis" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Visibilidade</label>
              <CustomSelect
                id="cm-vis"
                value={visibility}
                onChange={(val) => setVisibility(val as 'public_student' | 'private_teacher')}
                options={[
                  { value: 'public_student', label: 'Publicado para o aluno' },
                  { value: 'private_teacher', label: 'Privado do professor (Diário)' },
                ]}
                className="w-full"
              />
            </div>
          </div>
          <div>
            <label htmlFor="cm-title" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Título *</label>
            <input id="cm-title" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título da anotação pedagógica" className={INPUT_CLASS} />
          </div>
          <div>
            <label htmlFor="cm-body" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">Devolutiva *</label>
            <textarea id="cm-body" rows={4} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Escreva a devolutiva ou orientação pedagógica..." className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm" />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
