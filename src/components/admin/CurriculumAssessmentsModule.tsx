import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import type { Assessment, KnowledgeArea } from '../../types/academic';
import { semanticPerformanceTextClass } from '../common/ChartPrimitives';
import { RowActionsMenu } from '../common/RowActionsMenu';
import { CustomSelect } from '../CustomSelect';
import {
  clampDecimalFromInput,
  sanitizeDecimalInput,
} from '../../utils/numericInputUtils';
import { SlideOverDrawer } from '../common/SlideOverDrawer';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';
const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';

export function CurriculumModule() {
  const {
    state,
    addSubject,
    updateSubject,
    deleteSubject,
    addTopicToSubject,
    renameTopicInSubject,
    removeTopicFromSubject,
    reorderSubjectTopics,
    notify,
  } = usePortal();

  const [selectedSubjectId, setSelectedSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [subjectDrawerOpen, setSubjectDrawerOpen] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectArea, setNewSubjectArea] = useState<KnowledgeArea>('Linguagens');
  const [newSubjectColor, setNewSubjectColor] = useState('#3B49DF');

  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [newTopicTier, setNewTopicTier] = useState<'general' | 'deep'>('general');

  // Renomeação inline (1 clique)
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editingSubjectName, setEditingSubjectName] = useState('');
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editingTopicTitle, setEditingTopicTitle] = useState('');

  const selectedSubject =
    state.subjects.find((s) => s.id === selectedSubjectId) ?? state.subjects[0];

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    addSubject({
      name: newSubjectName.trim(),
      area: newSubjectArea,
      colorHex: newSubjectColor,
      topics: [],
    });
    notify(`Disciplina "${newSubjectName.trim()}" adicionada`);
    setNewSubjectName('');
    setSubjectDrawerOpen(false);
  };

  const handleSaveSubjectRename = (id: string) => {
    if (editingSubjectName.trim()) {
      updateSubject(id, { name: editingSubjectName.trim() });
      notify('Nome da disciplina atualizado');
    }
    setEditingSubjectId(null);
  };

  const handleAddTopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject || !newTopicTitle.trim()) return;
    addTopicToSubject(selectedSubject.id, newTopicTitle.trim(), newTopicTier);
    notify(`Assunto "${newTopicTitle.trim()}" adicionado`);
    setNewTopicTitle('');
  };

  const handleSaveTopicRename = (topicId: string) => {
    if (selectedSubject && editingTopicTitle.trim()) {
      renameTopicInSubject(selectedSubject.id, topicId, editingTopicTitle.trim());
      notify('Assunto renomeado');
    }
    setEditingTopicId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Disciplinas e Conteúdos ({state.subjects.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Adicione, renomeie, reordene ou remova disciplinas e assuntos com 1 clique.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSubjectDrawerOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 color-transition cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Nova Disciplina
        </button>
      </div>

      {/* Grade 2 colunas: Lista de Disciplinas + Assuntos Editáveis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-2">
          {state.subjects.map((sub) => {
            const active = selectedSubject?.id === sub.id;
            const isRenaming = editingSubjectId === sub.id;
            return (
              <div
                key={sub.id}
                className={`rounded-2xl border p-3 flex items-center justify-between gap-2 color-transition ${
                  active
                    ? 'border-[#241EA8] dark:border-[#3B49DF] bg-[#241EA8]/5 dark:bg-[#3B49DF]/15'
                    : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827]'
                }`}
              >
                {isRenaming ? (
                  <div className="flex-1 flex items-center gap-1.5">
                    <input
                      type="text"
                      aria-label="Renomear disciplina"
                      value={editingSubjectName}
                      onChange={(e) => setEditingSubjectName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveSubjectRename(sub.id);
                        if (e.key === 'Escape') setEditingSubjectId(null);
                      }}
                      autoFocus
                      className="flex-1 min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/[0.15] bg-white dark:bg-[#1B2436] text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveSubjectRename(sub.id)}
                      aria-label="Confirmar novo nome da disciplina"
                      className="min-h-[38px] min-w-[38px] rounded-lg bg-[#241EA8] dark:bg-[#3B49DF] text-white inline-flex items-center justify-center cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedSubjectId(sub.id)}
                      className="flex-1 text-left min-h-[40px] flex items-center gap-3 cursor-pointer min-w-0"
                    >
                      <span
                        className="w-3 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: sub.colorHex }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                          {sub.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          {sub.area} · {sub.topics.length} assunto(s)
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubjectId(sub.id);
                          setEditingSubjectName(sub.name);
                        }}
                        aria-label={`Renomear disciplina ${sub.name}`}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-[#241EA8] dark:hover:text-[#818CF8] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteSubject(sub.id);
                          notify(`Disciplina "${sub.name}" removida`);
                        }}
                        aria-label={`Remover disciplina ${sub.name}`}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        <div className={`lg:col-span-8 ${CARD_CLASS} p-5 space-y-4`}>
          {selectedSubject ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/[0.08] pb-3">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
                  <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    {selectedSubject.name}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    ({selectedSubject.topics.length} tópicos)
                  </span>
                </div>
              </div>

              <form onSubmit={handleAddTopic} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  aria-label="Novo assunto"
                  value={newTopicTitle}
                  onChange={(e) => setNewTopicTitle(e.target.value)}
                  placeholder="+ Adicionar assunto ou subassunto..."
                  className={`sm:col-span-7 ${INPUT_CLASS}`}
                />
                <CustomSelect
                  aria-label="Nível do assunto"
                  value={newTopicTier}
                  onChange={(val) => setNewTopicTier(val as 'general' | 'deep')}
                  options={[
                    { value: 'general', label: 'Visão Geral' },
                    { value: 'deep', label: 'Aprofundado' },
                  ]}
                  className="sm:col-span-3 w-full"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold cursor-pointer"
                >
                  + Assunto
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-[520px] overflow-y-auto overflow-x-hidden pr-1">
                {selectedSubject.topics.map((topic, idx) => {
                  const isRenaming = editingTopicId === topic.id;
                  return (
                    <div
                      key={topic.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      {isRenaming ? (
                        <div className="flex-1 flex items-center gap-2">
                          <input
                            type="text"
                            aria-label="Editar nome do assunto"
                            value={editingTopicTitle}
                            onChange={(e) => setEditingTopicTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveTopicRename(topic.id);
                              if (e.key === 'Escape') setEditingTopicId(null);
                            }}
                            autoFocus
                            className="flex-1 min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/[0.15] bg-white dark:bg-[#1B2436] text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveTopicRename(topic.id)}
                            aria-label="Salvar nome do assunto"
                            className="min-h-[38px] min-w-[38px] rounded-lg bg-[#241EA8] dark:bg-[#3B49DF] text-white inline-flex items-center justify-center cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTopicId(null)}
                            aria-label="Cancelar edição"
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-white/[0.1] inline-flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                              {String(idx + 1).padStart(2, '0')}.
                            </span>
                            <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                              {topic.title}
                            </span>
                            {topic.tier === 'deep' && (
                              <span className="ml-2 text-[11px] text-[#241EA8] dark:text-[#818CF8]">
                                · Aprofundado
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTopicId(topic.id);
                                setEditingTopicTitle(topic.title);
                              }}
                              aria-label={`Renomear ${topic.title}`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-[#241EA8] dark:hover:text-[#818CF8] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => reorderSubjectTopics(selectedSubject.id, topic.id, 'up')}
                              disabled={idx === 0}
                              aria-label={`Mover ${topic.title} para cima`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-[#1B2436] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => reorderSubjectTopics(selectedSubject.id, topic.id, 'down')}
                              disabled={idx === selectedSubject.topics.length - 1}
                              aria-label={`Mover ${topic.title} para baixo`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-[#1B2436] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                removeTopicFromSubject(selectedSubject.id, topic.id);
                                notify(`Assunto "${topic.title}" removido`);
                              }}
                              aria-label={`Excluir assunto ${topic.title}`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
              Selecione uma disciplina à esquerda.
            </p>
          )}
        </div>
      </div>

      {/* Slide-over: Nova Disciplina */}
      <SlideOverDrawer
        open={subjectDrawerOpen}
        onClose={() => setSubjectDrawerOpen(false)}
        title="Nova Disciplina Curricular"
        subtitle="A disciplina ficará disponível imediatamente para avaliações, questões e mapa de domínio."
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSubjectDrawerOpen(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="new-subject-form"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer"
            >
              Criar Disciplina
            </button>
          </div>
        }
      >
        <form id="new-subject-form" onSubmit={handleAddSubject} className="space-y-4">
          <div>
            <label htmlFor="new-sub-name" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              Nome da disciplina *
            </label>
            <input
              id="new-sub-name"
              type="text"
              required
              value={newSubjectName}
              onChange={(e) => setNewSubjectName(e.target.value)}
              placeholder="Ex.: Atualidades ou Inglês Instrumental"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="new-sub-area" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              Área do conhecimento
            </label>
            <CustomSelect
              id="new-sub-area"
              value={newSubjectArea}
              onChange={(val) => setNewSubjectArea(val as KnowledgeArea)}
              options={[
                { value: 'Linguagens', label: 'Linguagens' },
                { value: 'Ciências Humanas', label: 'Ciências Humanas' },
                { value: 'Ciências da Natureza', label: 'Ciências da Natureza' },
                { value: 'Matemática', label: 'Matemática' },
                { value: 'Redação', label: 'Redação' },
              ]}
              className="w-full"
            />
          </div>
          <div>
            <label htmlFor="new-sub-color" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
              Cor de identificação
            </label>
            <div className="flex items-center gap-3">
              <input
                id="new-sub-color"
                type="color"
                value={newSubjectColor}
                onChange={(e) => setNewSubjectColor(e.target.value)}
                className="h-11 w-14 rounded-xl border border-slate-300 dark:border-white/[0.1] cursor-pointer"
              />
              <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                {newSubjectColor}
              </span>
            </div>
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

export function AssessmentsModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addAssessment, toggleAssessmentPublish, deleteAssessment, notify } = usePortal();
  const defaultSt =
    selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [studentId, setStudentId] = useState(defaultSt);
  const [subjectId, setSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [assessmentType, setAssessmentType] = useState<Assessment['assessmentType']>('Simulado');
  const [assessmentDate, setAssessmentDate] = useState(new Date().toISOString().slice(0, 10));
  const [scoreInput, setScoreInput] = useState('80');
  const [maxScoreInput, setMaxScoreInput] = useState('100');
  const maxScore = clampDecimalFromInput(maxScoreInput, 1, 10000, 100);
  const score = clampDecimalFromInput(scoreInput, 0, maxScore, 0);
  const [weight, setWeight] = useState('1');
  const [notes, setNotes] = useState('');
  const [isPublished, setIsPublished] = useState(true);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !subjectId || !title.trim()) return;
    const resolvedMax = clampDecimalFromInput(maxScoreInput, 1, 10000, 100);
    const resolvedScore = clampDecimalFromInput(scoreInput, 0, resolvedMax, 0);
    const resolvedWeight = clampDecimalFromInput(weight, 0.1, 100, 1);
    setMaxScoreInput(String(resolvedMax));
    setScoreInput(String(resolvedScore));
    setWeight(String(resolvedWeight));
    addAssessment({
      studentId: sid,
      subjectId,
      title: title.trim(),
      assessmentType,
      assessmentDate,
      score: resolvedScore,
      maxScore: resolvedMax,
      weight: resolvedWeight,
      notes: notes.trim(),
      isPublished,
    });
    notify(
      isPublished
        ? 'Avaliação salva e publicada para o aluno'
        : 'Avaliação salva como rascunho privado'
    );
    setTitle('');
    setNotes('');
    setDrawerOpen(false);
  };

  const rows = state.assessments.filter(
    (a) => selectedStudentId === 'all' || a.studentId === selectedStudentId
  );

  const previewPct = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Avaliações e Notas
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Provas, simulados e diagnósticos com separação estrita de frequência e comportamento.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold flex items-center justify-center gap-2 text-center leading-snug color-transition cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Nova Avaliação</span>
        </button>
      </div>

      <section className={`${CARD_CLASS} overflow-visible`}>
        {rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-[#94A3B8]">
            Nenhuma avaliação registrada para o filtro atual.
          </div>
        ) : (
          <div className="w-full">
            <div className="hidden sm:flex items-center justify-between gap-4 px-5 py-2.5 border-b border-slate-200/80 dark:border-white/[0.06] text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
              <span className="flex-1 min-w-0">Avaliação / Aluno</span>
              <div className="shrink-0 flex items-center gap-5">
                <span className="w-24 text-right">Data</span>
                <span className="w-24 text-right">Nota</span>
                <span className="w-10 text-right">
                  <span className="sr-only">Ações</span>
                </span>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {rows.map((a) => {
                const st = state.students.find((s) => s.id === a.studentId);
                const sub = state.subjects.find((s) => s.id === a.subjectId);
                const pct = a.maxScore > 0 ? Math.round((a.score / a.maxScore) * 100) : 0;
                const cleanName = (st?.fullName ?? '—').replace(' (Demo)', '');
                return (
                  <div
                    key={a.id}
                    className="px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-3 sm:gap-4 w-full hover:bg-slate-50/60 dark:hover:bg-[#1B2436]/40 color-transition last:rounded-b-2xl"
                  >
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {a.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                        {cleanName} · {sub?.name ?? '—'} · {a.assessmentType} (Peso {a.weight})
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                        <span className="sm:hidden font-mono text-slate-500 dark:text-[#94A3B8]">
                          {a.assessmentDate} ·
                        </span>
                        <span
                          className={
                            a.isPublished
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-amber-600 dark:text-amber-400 font-medium'
                          }
                        >
                          {a.isPublished ? 'Publicado' : 'Rascunho'}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2.5 sm:gap-5">
                      <span className="hidden sm:inline w-24 text-right font-mono text-xs text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                        {a.assessmentDate}
                      </span>
                      <div className="sm:w-24 text-right tabular-nums whitespace-nowrap">
                        <div className={`font-mono text-xs sm:text-sm font-bold ${semanticPerformanceTextClass(pct)}`}>
                          {pct}%
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          {a.score}/{a.maxScore}
                        </div>
                      </div>
                      <RowActionsMenu
                        label={`Ações para avaliação ${a.title}`}
                        isOpen={openMenuId === a.id}
                        onToggle={() => setOpenMenuId((prev) => (prev === a.id ? null : a.id))}
                        onClose={() => setOpenMenuId(null)}
                        items={[
                          {
                            id: 'publish',
                            label: a.isPublished ? 'Mover para rascunho' : 'Publicar ao aluno',
                            icon: a.isPublished ? (
                              <EyeOff className="w-4 h-4 text-amber-500" />
                            ) : (
                              <Eye className="w-4 h-4 text-emerald-500" />
                            ),
                            onClick: () => {
                              toggleAssessmentPublish(a.id);
                              notify(
                                a.isPublished
                                  ? 'Avaliação movida para rascunho privado'
                                  : 'Avaliação publicada para o aluno'
                              );
                            },
                          },
                          {
                            id: 'delete',
                            label: 'Excluir avaliação',
                            icon: <Trash2 className="w-4 h-4" />,
                            tone: 'danger',
                            dividerBefore: true,
                            onClick: () => {
                              deleteAssessment(a.id);
                              notify('Avaliação excluída');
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

      {/* Slide-over: Nova Avaliação com Slider + Input Numérico */}
      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Registrar Avaliação"
        subtitle="Ajuste a nota via slider ou campo numérico e defina a visibilidade."
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setIsPublished((v) => !v)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                isPublished
                  ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-white/[0.1] bg-slate-100 dark:bg-[#1B2436] text-slate-700 dark:text-slate-300'
              }`}
            >
              {isPublished ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              {isPublished ? 'Publicado para o aluno' : 'Rascunho privado'}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="assessment-drawer-form"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer"
              >
                Salvar Avaliação
              </button>
            </div>
          </div>
        }
      >
        <form id="assessment-drawer-form" onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="as-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Aluno
              </label>
              <CustomSelect
                id="as-st"
                value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
                disabled={selectedStudentId !== 'all'}
                onChange={setStudentId}
                options={state.students.map((s) => ({ value: s.id, label: s.fullName }))}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="as-sub" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Disciplina
              </label>
              <CustomSelect
                id="as-sub"
                value={subjectId}
                onChange={setSubjectId}
                options={state.subjects.map((sub) => ({ value: sub.id, label: sub.name }))}
                className="w-full"
              />
            </div>
          </div>

          <div>
            <label htmlFor="as-title" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Título da avaliação *
            </label>
            <input
              id="as-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Simulado Mensal de Ciências da Natureza"
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="as-type" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Tipo
              </label>
              <CustomSelect
                id="as-type"
                value={assessmentType}
                onChange={(val) => setAssessmentType(val as Assessment['assessmentType'])}
                options={[
                  { value: 'Prova', label: 'Prova' },
                  { value: 'Simulado', label: 'Simulado' },
                  { value: 'Lista Avaliativa', label: 'Lista Avaliativa' },
                  { value: 'Diagnóstico', label: 'Diagnóstico' },
                  { value: 'Recuperação', label: 'Recuperação' },
                ]}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="as-date" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Data
              </label>
              <input
                id="as-date"
                type="date"
                value={assessmentDate}
                onChange={(e) => setAssessmentDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="as-weight" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Peso
              </label>
              <input
                id="as-weight"
                type="number"
                step="0.1"
                min={0.1}
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </div>
          </div>

          {/* Slider + Numérico lado a lado */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090E1A]/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label htmlFor="as-score-slider" className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Aproveitamento da Avaliação
              </label>
              <span className={`font-mono text-sm font-extrabold tabular-nums ${semanticPerformanceTextClass(previewPct)}`}>
                {score} / {maxScore} ({previewPct}%)
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                id="as-score-slider"
                type="range"
                min={0}
                max={maxScore}
                step={0.5}
                value={score}
                onChange={(e) => setScoreInput(String(Number(e.target.value)))}
                className="flex-1 h-2 cursor-pointer"
              />
              <input
                id="as-score"
                type="text"
                inputMode="decimal"
                aria-label="Nota obtida"
                autoComplete="off"
                value={scoreInput}
                onChange={(e) => setScoreInput(sanitizeDecimalInput(e.target.value, 6))}
                onBlur={() => {
                  const m = clampDecimalFromInput(maxScoreInput, 1, 10000, 100);
                  setScoreInput(String(clampDecimalFromInput(scoreInput, 0, m, 0)));
                }}
                className="w-20 min-h-[44px] sm:min-h-[40px] px-2.5 py-1 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-right font-mono text-base sm:text-sm font-bold tabular-nums"
              />
              <span className="text-xs text-slate-400">/</span>
              <input
                id="as-max"
                type="text"
                inputMode="decimal"
                aria-label="Nota máxima"
                autoComplete="off"
                value={maxScoreInput}
                onChange={(e) => setMaxScoreInput(sanitizeDecimalInput(e.target.value, 6))}
                onBlur={() => {
                  const nextMax = clampDecimalFromInput(maxScoreInput, 1, 10000, 100);
                  setMaxScoreInput(String(nextMax));
                  const nextScore = clampDecimalFromInput(scoreInput, 0, nextMax, 0);
                  setScoreInput(String(nextScore));
                }}
                className="w-20 min-h-[44px] sm:min-h-[40px] px-2.5 py-1 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-right font-mono text-base sm:text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="as-notes" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Observações pedagógicas (opcional)
            </label>
            <textarea
              id="as-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Pontos fortes ou conteúdos a reforçar..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
