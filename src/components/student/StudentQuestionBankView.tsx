import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  History,
  Loader2,
  XCircle,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import {
  fetchQuestionBankItemsByIds,
  fetchQuestionBankPage,
  fetchStudentQuestionRecords,
  QUESTION_BANK_PAGE_SIZE,
  submitStudentQuestionAnswer,
  type QuestionPageCursor,
} from '../../services/questionBankService';
import type {
  QuestionBankArea,
  QuestionBankItem,
  QuestionBankSource,
  QuestionOptionLetter,
  Student,
  StudentQuestionRecord,
} from '../../types/academic';
import {
  buildStudentQuestionFeeds,
  buildStudentQuestionsAreaBreakdown,
  computeStudentQuestionStats,
  QUESTION_BANK_AREAS,
} from '../../utils/questionBankUtils';
import { CustomSelect } from '../CustomSelect';
import { ImageLightbox } from '../common/ImageLightbox';
import { QuestionAccuracyChartCard } from '../common/QuestionAccuracyChartCard';
import { QuestionCardRenderer } from '../common/QuestionCardRenderer';

const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';

export function StudentQuestionBankView({
  student,
  manualBatchesNode,
  manualBatchesCount,
}: {
  student: Student;
  manualBatchesNode?: React.ReactNode;
  manualBatchesCount?: number;
}) {
  const { notify } = usePortal();
  const notifyError = useCallback((msg: string) => notify(msg, 'error'), [notify]);
  const studentUid = student.authUid || student.id;

  const [subTab, setSubTab] = useState<'todo' | 'answered' | 'batches'>('todo');
  const [areaFilter, setAreaFilter] = useState<QuestionBankArea | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<QuestionBankSource | 'all'>('all');
  const [answeredFilter, setAnsweredFilter] = useState<'all' | 'correct' | 'wrong'>('all');

  const [bankItems, setBankItems] = useState<QuestionBankItem[]>([]);
  const [linkedQuestions, setLinkedQuestions] = useState<QuestionBankItem[]>([]);
  const [studentRecords, setStudentRecords] = useState<StudentQuestionRecord[]>([]);
  const [cursor, setCursor] = useState<QuestionPageCursor>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mantém a questão recém-respondida visível na tela atual para o aluno ler a resolução comentada;
  // ao trocar de aba ou filtro, ela sai imediatamente de "Para Responder".
  const [justAnsweredIds, setJustAnsweredIds] = useState<Set<string>>(() => new Set());
  const [lightbox, setLightbox] = useState<{ label: string; dataUrl: string } | null>(null);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setJustAnsweredIds(new Set());

    const [recordsRes, bankRes] = await Promise.all([
      fetchStudentQuestionRecords(studentUid),
      fetchQuestionBankPage({
        filters: {
          area: areaFilter,
          source: sourceFilter,
        },
        cursor: null,
        pageSize: QUESTION_BANK_PAGE_SIZE,
      }),
    ]);

    if (recordsRes.error || bankRes.error) {
      setError(recordsRes.error || bankRes.error || 'Erro ao carregar questões.');
    }

    setStudentRecords(recordsRes.records);
    setBankItems(bankRes.items);
    setCursor(bankRes.nextCursor);
    setHasMore(bankRes.hasMore);

    // Hidrata questões atribuídas/respondidas que ainda não vieram na 1ª página do Banco Geral
    const loadedIds = new Set(bankRes.items.map((q) => q.id));
    const missingRecordIds = recordsRes.records
      .map((r) => r.questionId)
      .filter((qid) => !loadedIds.has(qid));

    if (missingRecordIds.length > 0) {
      const extra = await fetchQuestionBankItemsByIds(missingRecordIds);
      setLinkedQuestions(extra);
    } else {
      setLinkedQuestions([]);
    }

    setLoading(false);
  }, [studentUid, areaFilter, sourceFilter]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const handleLoadMore = async () => {
    if (!hasMore || loadingMore || cursor === null) return;
    setLoadingMore(true);
    const res = await fetchQuestionBankPage({
      filters: {
        area: areaFilter,
        source: sourceFilter,
      },
      cursor,
      pageSize: QUESTION_BANK_PAGE_SIZE,
    });
    if (res.error) {
      notifyError(res.error);
    } else {
      setBankItems((prev) => {
        const seen = new Set(prev.map((q) => q.id));
        return [...prev, ...res.items.filter((q) => !seen.has(q.id))];
      });
      setCursor(res.nextCursor);
      setHasMore(res.hasMore);
    }
    setLoadingMore(false);
  };

  // Combina questões da paginação + questões vinculadas a student_questions sem duplicar
  const mergedQuestions = useMemo(() => {
    const map = new Map<string, QuestionBankItem>();
    for (const q of linkedQuestions) map.set(q.id, q);
    for (const q of bankItems) map.set(q.id, q);
    return Array.from(map.values());
  }, [bankItems, linkedQuestions]);

  const { toAnswer, answered } = useMemo(() => {
    const feeds = buildStudentQuestionFeeds(mergedQuestions, studentRecords);

    // Se o aluno acabou de responder uma questão na sessão atual da aba "Para Responder",
    // mantém o card temporariamente para leitura da resolução sem perder o status em "Respondidas".
    const temporaryCards = Array.from(justAnsweredIds)
      .map((qid) => {
        const match = feeds.answered.find((a) => a.question.id === qid);
        if (!match) return null;
        return {
          question: match.question,
          record: match.record,
          isAssignedByProfessor: match.record.assignedBy === 'professor',
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return {
      toAnswer: [...temporaryCards, ...feeds.toAnswer],
      answered: feeds.answered,
    };
  }, [mergedQuestions, studentRecords, justAnsweredIds]);

  const filteredAnswered = useMemo(() => {
    return answered.filter(({ record }) => {
      if (answeredFilter === 'correct') return record.isCorrect === true;
      if (answeredFilter === 'wrong') return record.isCorrect === false;
      return true;
    });
  }, [answered, answeredFilter]);

  const stats = useMemo(() => computeStudentQuestionStats(studentRecords), [studentRecords]);

  // Gráfico individual isolado estritamente às respostas do aluno logado
  const studentAreaBreakdown = useMemo(() => {
    const questionsById = new Map<string, QuestionBankItem>();
    for (const q of mergedQuestions) {
      questionsById.set(q.id, q);
    }
    const allowedIds = Array.from(new Set([studentUid, student.id].filter(Boolean)));
    return buildStudentQuestionsAreaBreakdown({
      records: studentRecords,
      questionsById,
      allowedStudentIds: allowedIds,
    });
  }, [mergedQuestions, studentRecords, studentUid, student.id]);

  const handleSubmitAnswer = async (
    question: QuestionBankItem,
    selectedOption: QuestionOptionLetter
  ) => {
    const existingRecord =
      studentRecords.find((r) => r.questionId === question.id) ?? null;

    const res = await submitStudentQuestionAnswer({
      studentId: studentUid,
      question,
      selectedOption,
      existingRecord,
    });

    if (res.ok === false) {
      notifyError(res.error);
      return;
    }

    setStudentRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === res.record.id);
      if (idx >= 0) {
        const clone = [...prev];
        clone[idx] = res.record;
        return clone;
      }
      return [res.record, ...prev];
    });
    setJustAnsweredIds((prev) => new Set(prev).add(question.id));
    notify(
      res.record.isCorrect
        ? 'Resposta correta salva no seu histórico!'
        : `Resposta salva. Confira a resolução comentada (Gabarito: ${question.correctOption}).`,
      res.record.isCorrect ? 'success' : 'warning'
    );
  };

  const handleSwitchTab = (next: 'todo' | 'answered' | 'batches') => {
    setSubTab(next);
    setJustAnsweredIds(new Set());
  };

  return (
    <div className="space-y-5 min-w-0">
      {/* Cabeçalho */}
      <div className="min-w-0">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Questões ENEM
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
          Resolva listas enviadas pelo Prof. Felipe Henry e pratique questões inéditas do Banco Geral.
        </p>
      </div>

      {/* Gráfico individual: Meu Desempenho nas Questões */}
      <QuestionAccuracyChartCard
        title="Meu Desempenho nas Questões"
        subtitle="Distribuição dos seus acertos e erros por área do ENEM"
        rows={studentAreaBreakdown.rows}
        answeredCount={studentAreaBreakdown.answeredCount}
        correctCount={studentAreaBreakdown.correctCount}
        wrongCount={studentAreaBreakdown.wrongCount}
        accuracyPct={studentAreaBreakdown.accuracyPct}
        showAnsweredPill
        emptyTitle="Nenhuma questão respondida ainda"
        emptyDescription="Responda suas primeiras questões para acompanhar sua evolução por área."
      />

      {/* Sub-abas: Para Responder | Respondidas (+ Lotes Registrados se houver) */}
      <div
        role="tablist"
        aria-label="Seções de questões do aluno"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-white/[0.08] pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'todo'}
          onClick={() => handleSwitchTab('todo')}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer color-transition ${
            subTab === 'todo'
              ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white'
              : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
          }`}
        >
          <ClipboardList className="w-4 h-4 shrink-0" />
          <span>Para Responder</span>
          {stats.pendingAssignedCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-md font-mono text-[11px] ${
                subTab === 'todo'
                  ? 'bg-white/20 text-white'
                  : 'bg-indigo-100 dark:bg-[#3B49DF]/25 text-[#241EA8] dark:text-[#A5B4FC]'
              }`}
            >
              {stats.pendingAssignedCount}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'answered'}
          onClick={() => handleSwitchTab('answered')}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer color-transition ${
            subTab === 'answered'
              ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white'
              : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
          }`}
        >
          <History className="w-4 h-4 shrink-0" />
          <span>Respondidas</span>
          <span
            className={`px-1.5 py-0.5 rounded-md font-mono text-[11px] ${
              subTab === 'answered'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300'
            }`}
          >
            {stats.answeredCount}
          </span>
        </button>

        {manualBatchesNode && (manualBatchesCount ?? 0) > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'batches'}
            onClick={() => handleSwitchTab('batches')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer color-transition ${
              subTab === 'batches'
                ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white'
                : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            <span>Lotes do Professor ({manualBatchesCount})</span>
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* ABA: PARA RESPONDER */}
      {subTab === 'todo' && (
        <div className="space-y-4 min-w-0">
          <div className={`${CARD_CLASS} p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-3`}>
            <CustomSelect
              aria-label="Filtrar questões por área"
              value={areaFilter}
              onChange={(val) => setAreaFilter(val as QuestionBankArea | 'all')}
              options={[
                { value: 'all', label: 'Todas as áreas do ENEM' },
                ...QUESTION_BANK_AREAS.map((area) => ({ value: area, label: area })),
              ]}
              className="w-full"
            />

            <CustomSelect
              aria-label="Filtrar questões por origem"
              value={sourceFilter}
              onChange={(val) => setSourceFilter(val as QuestionBankSource | 'all')}
              options={[
                { value: 'all', label: 'Todas as origens (Oficial + IA)' },
                { value: 'enem_oficial', label: 'ENEM Oficial' },
                { value: 'ia_enem', label: 'IA Inédita' },
              ]}
              className="w-full"
            />
          </div>

          {loading ? (
            <div className={`${CARD_CLASS} p-10 flex items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-[#94A3B8]`}>
              <Loader2 className="w-5 h-5 animate-spin text-[#241EA8] dark:text-[#818CF8]" />
              <span>Carregando questões disponíveis...</span>
            </div>
          ) : toAnswer.length === 0 ? (
            <div className={`${CARD_CLASS} p-10 text-center space-y-2`}>
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Você concluiu todas as questões carregadas para este filtro!
              </p>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Revise suas resoluções na aba &ldquo;Respondidas&rdquo; ou ajuste os filtros acima.
              </p>
            </div>
          ) : (
            <div className="space-y-4 min-w-0">
              {toAnswer.map(({ question, record, isAssignedByProfessor }) => (
                <QuestionCardRenderer
                  key={question.id}
                  question={question}
                  mode="student-solve"
                  studentRecord={record}
                  isAssignedByProfessor={isAssignedByProfessor}
                  onOpenImage={setLightbox}
                  onSubmitAnswer={handleSubmitAnswer}
                />
              ))}

              {hasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.12] bg-white hover:bg-slate-50 dark:bg-[#111827] dark:hover:bg-[#1B2436] text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-2 ui-press cursor-pointer"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Carregando mais...</span>
                      </>
                    ) : (
                      <span>Carregar mais questões</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ABA: RESPONDIDAS */}
      {subTab === 'answered' && (
        <div className="space-y-4 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `Todas (${stats.answeredCount})` },
                { id: 'correct', label: `Acertos (${stats.correctCount})`, icon: CheckCircle2 },
                { id: 'wrong', label: `Erros (${stats.wrongCount})`, icon: XCircle },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAnsweredFilter(opt.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer color-transition ${
                  answeredFilter === opt.id
                    ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white'
                    : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-[#94A3B8]'
                }`}
              >
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          {loading ? (
            <div className={`${CARD_CLASS} p-10 flex items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-[#94A3B8]`}>
              <Loader2 className="w-5 h-5 animate-spin text-[#241EA8] dark:text-[#818CF8]" />
              <span>Carregando histórico...</span>
            </div>
          ) : filteredAnswered.length === 0 ? (
            <div className={`${CARD_CLASS} p-10 text-center space-y-1.5`}>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Nenhuma questão respondida nesta visualização ainda.
              </p>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Responda questões na aba &ldquo;Para Responder&rdquo; para acompanhar seus acertos e revisar resoluções comentadas.
              </p>
            </div>
          ) : (
            <div className="space-y-4 min-w-0">
              {filteredAnswered.map(({ question, record }) => (
                <QuestionCardRenderer
                  key={record.id}
                  question={question}
                  mode="student-review"
                  studentRecord={record}
                  onOpenImage={setLightbox}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ABA OPCIONAL: LOTES REGISTRADOS PELO PROFESSOR */}
      {subTab === 'batches' && manualBatchesNode}

      <ImageLightbox image={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}
