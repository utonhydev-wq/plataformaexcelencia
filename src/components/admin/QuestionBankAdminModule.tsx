import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Loader2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Square,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import { usePortal } from '../../services/dataStore';
import {
  adminDeleteStudentQuestionRecord,
  adminUpdateStudentQuestionRecord,
  assignQuestionsToStudents,
  callFetchEnemOfficialBatchApi,
  callGenerateAiQuestionsApi,
  clearAllProfessorQuestionAttempts,
  deleteProfessorQuestionAttempt,
  deleteQuestionFromBank,
  fetchExistingSummariesForAi,
  fetchProfessorQuestionAttempts,
  fetchQuestionBankItemsByIds,
  fetchQuestionBankPage,
  QUESTION_BANK_PAGE_SIZE,
  saveEnemOfficialBatchToFirestore,
  saveProfessorQuestionAttempt,
  saveQuestionsToBankWithDedup,
  type QuestionPageCursor,
} from '../../services/questionBankService';
import type {
  ProfessorQuestionAttempt,
  QuestionBankArea,
  QuestionBankDifficulty,
  QuestionBankItem,
  QuestionBankSource,
  QuestionOptionLetter,
  StudentQuestionRecord,
} from '../../types/academic';
import { formatIsoDateToBr } from '../../utils/liveClassUtils';
import {
  clampIntFromInput,
  sanitizeDigitsInput,
} from '../../utils/numericInputUtils';
import {
  AREA_SUBJECT_SUGGESTIONS,
  buildProfessorAttemptsAreaBreakdown,
  buildStudentQuestionsAreaBreakdown,
  computeProfessorAttemptStats,
  computeStudentQuestionStats,
  ENEM_OFFICIAL_YEARS,
  QUESTION_BANK_AREAS,
  QUESTION_BANK_DIFFICULTIES,
  QUESTION_OPTION_LETTERS,
  resolveEditedStudentAnswer,
  type StudentAnswerEditStatus,
} from '../../utils/questionBankUtils';
import { ImageLightbox } from '../common/ImageLightbox';
import { QuestionAccuracyChartCard } from '../common/QuestionAccuracyChartCard';
import { QuestionCardRenderer } from '../common/QuestionCardRenderer';
import { RowActionsMenu } from '../common/RowActionsMenu';
import { SlideOverDrawer } from '../common/SlideOverDrawer';
import { CustomSelect } from '../CustomSelect';
import { FastOpaqueModal } from '../live/LiveClassModals';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-base sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';
const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';

export type QuestionBankAdminSubTab = 'bank' | 'student_answers' | 'ai' | 'import' | 'logs';

interface ImportProgressState {
  running: boolean;
  label: string;
  currentCount: number;
  totalEstimate: number;
  savedTotal: number;
  skippedTotal: number;
  yearsDone: number;
  yearsTotal: number;
  error: string | null;
  completedSummary: string | null;
}

export function QuestionBankAdminModule({
  selectedStudentId,
  activeTab,
}: {
  selectedStudentId: string;
  activeTab: Exclude<QuestionBankAdminSubTab, 'logs'>;
}) {
  const { state, studentQuestionRecords, session, notify } = usePortal();
  const notifyError = useCallback((msg: string) => notify(msg, 'error'), [notify]);
  const activeStudents = useMemo(
    () => state.students.filter((s) => s.status === 'active'),
    [state.students]
  );

  // Identificador isolado do professor para suas tentativas privadas de teste
  const professorUid = useMemo(() => {
    if (auth?.currentUser?.uid) return auth.currentUser.uid;
    if (session?.email) return `prof_${session.email.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`;
    return 'prof_demo_admin';
  }, [session?.email]);

  // Lightbox para imagens oficiais das questões
  const [lightbox, setLightbox] = useState<{ label: string; dataUrl: string } | null>(null);

  // ========================
  // 0. RESPOSTAS PRIVADAS DE TESTE DO PROFESSOR (ISOLADAS)
  // ========================
  const [professorAttempts, setProfessorAttempts] = useState<ProfessorQuestionAttempt[]>([]);
  const [clearTestsModalOpen, setClearTestsModalOpen] = useState(false);
  const [clearingTests, setClearingTests] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchProfessorQuestionAttempts(professorUid).then((res) => {
      if (!active) return;
      if (!res.error) {
        setProfessorAttempts(res.attempts);
      }
    });
    return () => {
      active = false;
    };
  }, [professorUid]);

  const professorAttemptByQuestionId = useMemo(() => {
    const map = new Map<string, ProfessorQuestionAttempt>();
    for (const item of professorAttempts) {
      map.set(item.questionId, item);
    }
    return map;
  }, [professorAttempts]);

  const professorStats = useMemo(
    () => computeProfessorAttemptStats(professorAttempts),
    [professorAttempts]
  );

  const handleSubmitProfessorAnswer = async (
    question: QuestionBankItem,
    selectedOption: QuestionOptionLetter
  ) => {
    const existingAttempt = professorAttemptByQuestionId.get(question.id) ?? null;
    const res = await saveProfessorQuestionAttempt({
      professorUid,
      question,
      selectedOption,
      existingAttempt,
    });
    if (res.ok === false) {
      notifyError(res.error);
      return;
    }
    setProfessorAttempts((prev) => {
      const idx = prev.findIndex((a) => a.questionId === question.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = res.attempt;
        return next;
      }
      return [res.attempt, ...prev];
    });
    notify(
      res.attempt.isCorrect
        ? `Acerto registrado no seu teste (alternativa ${selectedOption}).`
        : `Resposta salva (${selectedOption}). Gabarito oficial: ${question.correctOption}.`,
      res.attempt.isCorrect ? 'success' : 'warning'
    );
  };

  const handleDeleteProfessorAttempt = async (question: QuestionBankItem) => {
    const existingAttempt = professorAttemptByQuestionId.get(question.id);
    if (!existingAttempt) return;
    const res = await deleteProfessorQuestionAttempt(existingAttempt.id);
    if (!res.ok) {
      notifyError(res.error || 'Não foi possível remover sua resposta.');
      return;
    }
    setProfessorAttempts((prev) => prev.filter((a) => a.id !== existingAttempt.id));
    notify('Sua resposta de teste foi removida.');
  };

  const handleConfirmClearAllProfessorTests = async () => {
    if (clearingTests) return;
    setClearingTests(true);
    try {
      const res = await clearAllProfessorQuestionAttempts(professorUid);
      if (!res.ok) {
        notifyError(res.error || 'Não foi possível limpar seus testes.');
        return;
      }
      setProfessorAttempts([]);
      setClearTestsModalOpen(false);
      notify('Todos os seus testes de resolução foram limpos.');
    } finally {
      setClearingTests(false);
    }
  };

  // ========================
  // 1. BANCO GERAL (PAGINADO)
  // ========================
  const [bankArea, setBankArea] = useState<QuestionBankArea | 'all'>('all');
  const [bankSubject, setBankSubject] = useState<string>('all');
  const [bankYear, setBankYear] = useState<number | 'all'>('all');
  const [bankSource, setBankSource] = useState<QuestionBankSource | 'all'>('all');
  const [bankSearch, setBankSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [bankItems, setBankItems] = useState<QuestionBankItem[]>([]);
  const [bankCursor, setBankCursor] = useState<QuestionPageCursor>(null);
  const [bankHasMore, setBankHasMore] = useState(false);
  const [bankLoading, setBankLoading] = useState(false);
  const [bankLoadingMore, setBankLoadingMore] = useState(false);
  const [bankError, setBankError] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Drawer "Enviar para aluno"
  const [sendTargetQuestion, setSendTargetQuestion] = useState<QuestionBankItem | null>(null);
  const [selectedStudentIdsForSend, setSelectedStudentIdsForSend] = useState<string[]>([]);
  const [sendingToStudents, setSendingToStudents] = useState(false);

  // ========================
  // 1B. RESPOSTAS DOS ALUNOS (EDIÇÃO / REMOÇÃO DE ACERTOS E ERROS)
  // ========================
  const [answersStudentFilter, setAnswersStudentFilter] = useState<string>(
    selectedStudentId !== 'all' ? selectedStudentId : 'all'
  );
  const [answersStatusFilter, setAnswersStatusFilter] = useState<
    'all' | 'correct' | 'wrong' | 'pending'
  >('all');
  const [hydratedQuestionsById, setHydratedQuestionsById] = useState<
    Record<string, QuestionBankItem>
  >({});
  const [hydratingAnswers, setHydratingAnswers] = useState(false);
  const [openAnswerMenuId, setOpenAnswerMenuId] = useState<string | null>(null);

  // Modal Editar Resposta / Situação do Aluno
  const [editingAnswerRecord, setEditingAnswerRecord] = useState<StudentQuestionRecord | null>(
    null
  );
  const [editAnswerStatus, setEditAnswerStatus] = useState<StudentAnswerEditStatus>('correct');
  const [editAnswerOption, setEditAnswerOption] = useState<QuestionOptionLetter>('A');
  const [savingEditedAnswer, setSavingEditedAnswer] = useState(false);

  // Modal Remover Registro de Resposta do Aluno
  const [deletingAnswerRecord, setDeletingAnswerRecord] = useState<StudentQuestionRecord | null>(
    null
  );
  const [deletingAnswer, setDeletingAnswer] = useState(false);

  // ========================
  // 2. GERAR COM IA (GEMINI)
  // ========================
  const [aiArea, setAiArea] = useState<QuestionBankArea>('Natureza');
  const [aiSubject, setAiSubject] = useState<string>('Física');
  const [aiTopic, setAiTopic] = useState<string>('');
  const [aiDifficulty, setAiDifficulty] = useState<QuestionBankDifficulty>('Média');
  const [quantityInput, setQuantityInput] = useState<string>('3');
  const aiQuantity = clampIntFromInput(quantityInput, 1, 10, 1);
  const [aiAssignMode, setAiAssignMode] = useState<'bank_only' | 'assign_student'>('bank_only');
  const [aiTargetStudentId, setAiTargetStudentId] = useState<string>(
    selectedStudentId !== 'all' ? selectedStudentId : activeStudents[0]?.id ?? ''
  );
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiGeneratedPreview, setAiGeneratedPreview] = useState<QuestionBankItem[]>([]);
  const [aiResultInfo, setAiResultInfo] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // ========================
  // 3. IMPORTAR ENEM OFICIAL
  // ========================
  const [importYear, setImportYear] = useState<number>(2023);
  const importAbortRef = useRef<AbortController | null>(null);
  const importCancelFlagRef = useRef(false);
  const [importProgress, setImportProgress] = useState<ImportProgressState>({
    running: false,
    label: '',
    currentCount: 0,
    totalEstimate: 180,
    savedTotal: 0,
    skippedTotal: 0,
    yearsDone: 0,
    yearsTotal: 1,
    error: null,
    completedSummary: null,
  });

  // Debounce da busca no Banco Geral para não disparar leituras a cada tecla
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(bankSearch.trim()), 320);
    return () => window.clearTimeout(t);
  }, [bankSearch]);

  // Mantém seleção de aluno sincronizada com filtro global do topo
  useEffect(() => {
    if (selectedStudentId !== 'all') {
      setAiTargetStudentId(selectedStudentId);
      setAnswersStudentFilter(selectedStudentId);
    } else {
      if (!aiTargetStudentId && activeStudents[0]?.id) {
        setAiTargetStudentId(activeStudents[0].id);
      }
      setAnswersStudentFilter('all');
    }
  }, [selectedStudentId, activeStudents, aiTargetStudentId]);

  // Controla IDs já solicitados para hidratação, evitando rebuscas redundantes ou loops em questões removidas
  const requestedHydrationIdsRef = useRef<Set<string>>(new Set());

  // Hidrata metadados (Área ENEM, disciplina, enunciado) das questões vinculadas às respostas
  // dos alunos e aos testes privados do professor para manter gráficos e listas sempre completos
  useEffect(() => {
    const knownIds = new Set<string>([
      ...bankItems.map((q) => q.id),
      ...aiGeneratedPreview.map((q) => q.id),
      ...Object.keys(hydratedQuestionsById),
    ]);
    const neededIds = new Set<string>();
    for (const rec of studentQuestionRecords) {
      if (rec.selectedOption !== null || activeTab === 'student_answers') {
        neededIds.add(rec.questionId);
      }
    }
    for (const att of professorAttempts) {
      neededIds.add(att.questionId);
    }

    const missingIds = Array.from(neededIds).filter(
      (id) => !knownIds.has(id) && !requestedHydrationIdsRef.current.has(id)
    );
    if (missingIds.length === 0) return;

    for (const id of missingIds) {
      requestedHydrationIdsRef.current.add(id);
    }

    let active = true;
    if (activeTab === 'student_answers') {
      setHydratingAnswers(true);
    }
    void fetchQuestionBankItemsByIds(missingIds)
      .then((items) => {
        if (!active || items.length === 0) return;
        setHydratedQuestionsById((prev) => {
          const next = { ...prev };
          for (const item of items) {
            next[item.id] = item;
          }
          return next;
        });
      })
      .finally(() => {
        if (active) setHydratingAnswers(false);
      });
    return () => {
      active = false;
    };
  }, [
    activeTab,
    studentQuestionRecords,
    professorAttempts,
    bankItems,
    aiGeneratedPreview,
    hydratedQuestionsById,
  ]);

  const questionLookupMap = useMemo(() => {
    const map = new Map<string, QuestionBankItem>();
    for (const q of Object.values(hydratedQuestionsById)) map.set(q.id, q);
    for (const q of bankItems) map.set(q.id, q);
    for (const q of aiGeneratedPreview) map.set(q.id, q);
    return map;
  }, [hydratedQuestionsById, bankItems, aiGeneratedPreview]);

  // Dados exclusivos do Card 1 (Turma / Aluno selecionado em student_questions)
  const selectedTopStudent = useMemo(
    () =>
      selectedStudentId !== 'all'
        ? state.students.find((s) => s.id === selectedStudentId) ?? null
        : null,
    [selectedStudentId, state.students]
  );

  const classAreaBreakdown = useMemo(() => {
    const allowedStudentIds =
      selectedStudentId !== 'all'
        ? selectedTopStudent
          ? [selectedTopStudent.id, selectedTopStudent.authUid].filter(Boolean)
          : [selectedStudentId]
        : null;

    return buildStudentQuestionsAreaBreakdown({
      records: studentQuestionRecords,
      questionsById: questionLookupMap,
      allowedStudentIds,
    });
  }, [studentQuestionRecords, questionLookupMap, selectedStudentId, selectedTopStudent]);

  // Dados exclusivos do Card 2 (Tentativas privadas do Professor em professor_question_attempts)
  const professorAreaBreakdown = useMemo(
    () =>
      buildProfessorAttemptsAreaBreakdown({
        attempts: professorAttempts,
        questionsById: questionLookupMap,
      }),
    [professorAttempts, questionLookupMap]
  );

  const studentByAnyId = useMemo(() => {
    const map = new Map<string, (typeof state.students)[number]>();
    for (const st of state.students) {
      map.set(st.id, st);
      if (st.authUid) map.set(st.authUid, st);
    }
    return map;
  }, [state.students]);

  const filteredStudentAnswers = useMemo(() => {
    const selectedStudent =
      answersStudentFilter !== 'all'
        ? state.students.find((s) => s.id === answersStudentFilter) ?? null
        : null;
    const allowedIds = selectedStudent
      ? new Set([selectedStudent.id, selectedStudent.authUid].filter(Boolean) as string[])
      : null;

    return [...studentQuestionRecords]
      .filter((rec) => {
        if (allowedIds && !allowedIds.has(rec.studentId)) return false;
        if (answersStatusFilter === 'correct') return rec.selectedOption !== null && rec.isCorrect === true;
        if (answersStatusFilter === 'wrong') return rec.selectedOption !== null && rec.isCorrect === false;
        if (answersStatusFilter === 'pending') return rec.selectedOption === null;
        return true;
      })
      .sort((a, b) =>
        (b.answeredAt ?? b.createdAt ?? '').localeCompare(a.answeredAt ?? a.createdAt ?? '')
      );
  }, [studentQuestionRecords, answersStudentFilter, answersStatusFilter, state.students]);

  const filteredStudentAnswerStats = useMemo(() => {
    const selectedStudent =
      answersStudentFilter !== 'all'
        ? state.students.find((s) => s.id === answersStudentFilter) ?? null
        : null;
    const allowedIds = selectedStudent
      ? new Set([selectedStudent.id, selectedStudent.authUid].filter(Boolean) as string[])
      : null;
    const scoped = allowedIds
      ? studentQuestionRecords.filter((r) => allowedIds.has(r.studentId))
      : studentQuestionRecords;
    const base = computeStudentQuestionStats(scoped);
    const pendingTotal = scoped.filter((r) => r.selectedOption === null).length;
    return { ...base, pendingTotal };
  }, [studentQuestionRecords, answersStudentFilter, state.students]);

  const handleOpenEditAnswerModal = (record: StudentQuestionRecord) => {
    const q = questionLookupMap.get(record.questionId);
    const officialKey: QuestionOptionLetter = q?.correctOption ?? 'A';
    setEditingAnswerRecord(record);
    if (record.selectedOption === null) {
      setEditAnswerStatus('pending');
      setEditAnswerOption(officialKey);
    } else if (record.isCorrect) {
      setEditAnswerStatus('correct');
      setEditAnswerOption(record.selectedOption);
    } else {
      setEditAnswerStatus('wrong');
      setEditAnswerOption(record.selectedOption);
    }
  };

  const handleChangeEditStatus = (nextStatus: StudentAnswerEditStatus) => {
    setEditAnswerStatus(nextStatus);
    const q = editingAnswerRecord ? questionLookupMap.get(editingAnswerRecord.questionId) : null;
    const officialKey: QuestionOptionLetter = q?.correctOption ?? 'A';
    if (nextStatus === 'correct') {
      setEditAnswerOption(officialKey);
    } else if (nextStatus === 'wrong' && editAnswerOption === officialKey) {
      const firstWrong = QUESTION_OPTION_LETTERS.find((l) => l !== officialKey) ?? 'A';
      setEditAnswerOption(firstWrong);
    }
  };

  const handleChangeEditOption = (nextOption: QuestionOptionLetter) => {
    setEditAnswerOption(nextOption);
    const q = editingAnswerRecord ? questionLookupMap.get(editingAnswerRecord.questionId) : null;
    if (q) {
      setEditAnswerStatus(nextOption === q.correctOption ? 'correct' : 'wrong');
    }
  };

  const handleSaveEditedStudentAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAnswerRecord || savingEditedAnswer) return;
    const q = questionLookupMap.get(editingAnswerRecord.questionId);
    const officialKey: QuestionOptionLetter = q?.correctOption ?? 'A';
    const resolved = resolveEditedStudentAnswer({
      statusMode: editAnswerStatus,
      selectedOption: editAnswerOption,
      correctOption: officialKey,
    });

    setSavingEditedAnswer(true);
    try {
      const res = await adminUpdateStudentQuestionRecord({
        recordId: editingAnswerRecord.id,
        selectedOption: resolved.selectedOption,
        isCorrect: resolved.isCorrect,
        resetToPending: resolved.resetToPending,
      });
      if (res.ok === false) {
        notifyError(res.error);
        return;
      }
      setEditingAnswerRecord(null);
      notify(
        resolved.resetToPending
          ? 'Questão devolvida para Pendente — o aluno poderá refazê-la.'
          : resolved.isCorrect
            ? 'Resposta do aluno atualizada para Acerto e indicadores recalculados.'
            : 'Resposta do aluno atualizada para Erro e indicadores recalculados.'
      );
    } finally {
      setSavingEditedAnswer(false);
    }
  };

  const handleConfirmDeleteStudentAnswer = async () => {
    if (!deletingAnswerRecord || deletingAnswer) return;
    setDeletingAnswer(true);
    try {
      const res = await adminDeleteStudentQuestionRecord(deletingAnswerRecord.id);
      if (!res.ok) {
        notifyError(res.error || 'Não foi possível remover o registro do aluno.');
        return;
      }
      setDeletingAnswerRecord(null);
      notify('Registro removido e estatísticas do aluno recalculadas.');
    } finally {
      setDeletingAnswer(false);
    }
  };

  // Disciplinas sugeridas por área no gerador e filtro
  const aiSubjectOptions = useMemo(() => {
    const base = AREA_SUBJECT_SUGGESTIONS[aiArea] ?? [];
    const fromCurriculum = state.subjects
      .filter((s) => {
        if (aiArea === 'Linguagens') return s.area === 'Linguagens';
        if (aiArea === 'Humanas') return s.area === 'Ciências Humanas';
        if (aiArea === 'Natureza') return s.area === 'Ciências da Natureza';
        return s.area === 'Matemática';
      })
      .map((s) => s.name);
    return Array.from(new Set([...base, ...fromCurriculum]));
  }, [aiArea, state.subjects]);

  const bankSubjectOptions = useMemo(() => {
    if (bankArea !== 'all') {
      return AREA_SUBJECT_SUGGESTIONS[bankArea];
    }
    return Array.from(
      new Set([
        ...AREA_SUBJECT_SUGGESTIONS.Linguagens,
        ...AREA_SUBJECT_SUGGESTIONS.Humanas,
        ...AREA_SUBJECT_SUGGESTIONS.Natureza,
        ...AREA_SUBJECT_SUGGESTIONS.Matemática,
      ])
    );
  }, [bankArea]);

  const loadBankFirstPage = useCallback(async () => {
    setBankLoading(true);
    setBankError(null);
    const res = await fetchQuestionBankPage({
      filters: {
        area: bankArea,
        subject: bankSubject,
        examYear: bankYear,
        source: bankSource,
        search: debouncedSearch,
      },
      cursor: null,
      pageSize: QUESTION_BANK_PAGE_SIZE,
    });
    if (res.error) {
      setBankError(res.error);
    }
    setBankItems(res.items);
    setBankCursor(res.nextCursor);
    setBankHasMore(res.hasMore);
    setBankLoading(false);
  }, [bankArea, bankSubject, bankYear, bankSource, debouncedSearch]);

  // Carrega sob demanda SOMENTE quando a aba "Banco Geral" está ativa
  useEffect(() => {
    if (activeTab !== 'bank') return;
    void loadBankFirstPage();
  }, [activeTab, loadBankFirstPage]);

  const handleLoadMore = async () => {
    if (!bankHasMore || bankLoadingMore || bankCursor === null) return;
    setBankLoadingMore(true);
    const res = await fetchQuestionBankPage({
      filters: {
        area: bankArea,
        subject: bankSubject,
        examYear: bankYear,
        source: bankSource,
        search: debouncedSearch,
      },
      cursor: bankCursor,
      pageSize: QUESTION_BANK_PAGE_SIZE,
    });
    if (res.error) {
      notifyError(res.error);
    } else {
      setBankItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const appended = res.items.filter((i) => !seen.has(i.id));
        return [...prev, ...appended];
      });
      setBankCursor(res.nextCursor);
      setBankHasMore(res.hasMore);
    }
    setBankLoadingMore(false);
  };

  const handleOpenSendDrawer = (question: QuestionBankItem) => {
    setSendTargetQuestion(question);
    setSelectedStudentIdsForSend(
      selectedStudentId !== 'all'
        ? [selectedStudentId]
        : activeStudents[0]?.id
          ? [activeStudents[0].id]
          : []
    );
  };

  const toggleStudentSelection = (id: string) => {
    setSelectedStudentIdsForSend((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmSendToStudents = async () => {
    if (!sendTargetQuestion || selectedStudentIdsForSend.length === 0) return;
    setSendingToStudents(true);
    const resolvedStudentUids = selectedStudentIdsForSend.map((id) => {
      const st = state.students.find((s) => s.id === id);
      return st?.authUid || id;
    });
    const result = await assignQuestionsToStudents({
      questionIds: [sendTargetQuestion.id],
      studentIds: resolvedStudentUids,
    });
    setSendingToStudents(false);
    if (result.error) {
      notifyError(result.error);
      return;
    }
    if (result.assignedCount > 0) {
      notify(
        `Questão enviada para ${result.assignedCount} aluno(s)${
          result.skippedCount > 0 ? ` (${result.skippedCount} já possuía)` : ''
        }.`
      );
    } else {
      notify('O(s) aluno(s) selecionado(s) já possuem esta questão na lista ou histórico.', 'warning');
    }
    setSendTargetQuestion(null);
  };

  const handleDeleteQuestion = async (question: QuestionBankItem) => {
    const res = await deleteQuestionFromBank(question.id);
    if (!res.ok) {
      notifyError(res.error || 'Falha ao excluir questão.');
      return;
    }
    setBankItems((prev) => prev.filter((q) => q.id !== question.id));
    setAiGeneratedPreview((prev) => prev.filter((q) => q.id !== question.id));
    notify('Questão removida do Banco Geral.');
  };

  // ========================
  // Handler: Gerar com IA
  // ========================
  const handleGenerateAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiGenerating) return;
    const cleanTopic = aiTopic.trim();
    if (!cleanTopic) {
      setAiError('Informe o assunto específico para gerar questões inéditas de alta qualidade.');
      return;
    }

    const resolvedQuantity = clampIntFromInput(quantityInput, 1, 10, 1);
    setQuantityInput(String(resolvedQuantity));

    setAiGenerating(true);
    setAiError(null);
    setAiResultInfo(null);

    try {
      // 1. Consulta até 25 resumos existentes da área para evitar repetição
      const { summaries, fingerprints } = await fetchExistingSummariesForAi({
        area: aiArea,
        subject: aiSubject,
      });

      // 2. Gera as questões inéditas
      const apiRes = await callGenerateAiQuestionsApi({
        area: aiArea,
        subject: aiSubject,
        topic: cleanTopic,
        difficulty: aiDifficulty,
        quantity: resolvedQuantity,
        existingSummaries: summaries,
        existingFingerprints: fingerprints,
      });

      if (apiRes.ok === false) {
        setAiError(apiRes.error);
        notifyError(apiRes.error);
        return;
      }

      // 3. Verifica itens duplicados e salva no banco geral
      const saveRes = await saveQuestionsToBankWithDedup(apiRes.questions);
      if (saveRes.error) {
        setAiError(saveRes.error);
        notifyError(saveRes.error);
        return;
      }

      // 4. Se solicitado, atribui imediatamente ao aluno selecionado
      let assignMsg = '';
      if (aiAssignMode === 'assign_student' && aiTargetStudentId && saveRes.saved.length > 0) {
        const targetStudent = state.students.find((s) => s.id === aiTargetStudentId);
        const targetUid = targetStudent?.authUid || aiTargetStudentId;
        const assignRes = await assignQuestionsToStudents({
          questionIds: saveRes.saved.map((q) => q.id),
          studentIds: [targetUid],
        });
        if (assignRes.error) {
          notifyError(assignRes.error);
        } else {
          const stName = (targetStudent?.fullName ?? 'aluno').replace(' (Demo)', '');
          assignMsg =
            saveRes.saved.length === 1
              ? ` e enviada para ${stName}`
              : ` e enviadas para ${stName}`;
        }
      }

      setAiGeneratedPreview(saveRes.saved);
      const savedCount = saveRes.saved.length;
      const savedLabel =
        savedCount === 1
          ? '1 questão inédita salva no Banco Geral'
          : `${savedCount} questões inéditas salvas no Banco Geral`;
      const skippedLabel =
        saveRes.skippedCount > 0
          ? saveRes.skippedCount === 1
            ? ' (1 já existente ignorada)'
            : ` (${saveRes.skippedCount} já existentes ignoradas)`
          : '';
      const info = `${savedLabel}${assignMsg}${skippedLabel}.`;
      setAiResultInfo(info);
      notify(info);
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível gerar as questões agora. Tente novamente.';
      setAiError(message);
      notifyError(message);
    } finally {
      setAiGenerating(false);
    }
  };

  // ========================
  // Handler: Importar ENEM Oficial (lotes sequenciais de 50)
  // ========================
  const runEnemImportForYears = async (years: number[]) => {
    if (importProgress.running) return;
    importCancelFlagRef.current = false;
    const controller = new AbortController();
    importAbortRef.current = controller;

    let grandSaved = 0;
    let grandSkipped = 0;
    let yearsCompleted = 0;

    setImportProgress({
      running: true,
      label: `Iniciando importação ENEM ${years[0]}...`,
      currentCount: 0,
      totalEstimate: years.length * 180,
      savedTotal: 0,
      skippedTotal: 0,
      yearsDone: 0,
      yearsTotal: years.length,
      error: null,
      completedSummary: null,
    });

    for (const year of years) {
      if (importCancelFlagRef.current) break;
      let offset = 1;
      let yearTotal = 180;
      let yearProcessed = 0;
      let hasMore = true;

      while (hasMore && !importCancelFlagRef.current) {
        setImportProgress((prev) => ({
          ...prev,
          label: `Importando ENEM ${year}: ${Math.min(yearProcessed, yearTotal)}/${yearTotal} questões...`,
          currentCount: yearsCompleted * 180 + Math.min(yearProcessed, yearTotal),
        }));

        const batchRes = await callFetchEnemOfficialBatchApi({
          year,
          limit: 50,
          offset,
          signal: controller.signal,
        });

        if (batchRes.ok === false) {
          if (batchRes.aborted || importCancelFlagRef.current) {
            break;
          }
          setImportProgress((prev) => ({
            ...prev,
            running: false,
            error: batchRes.error,
          }));
          notifyError(batchRes.error);
          return;
        }

        yearTotal = Math.max(batchRes.metadata.total || 180, 1);
        const saveRes = await saveEnemOfficialBatchToFirestore(batchRes.questions);
        if (saveRes.error) {
          setImportProgress((prev) => ({
            ...prev,
            running: false,
            error: saveRes.error || 'Falha ao gravar no Firestore.',
          }));
          notifyError(saveRes.error);
          return;
        }

        grandSaved += saveRes.savedCount;
        grandSkipped += saveRes.skippedCount;
        yearProcessed += batchRes.questions.length;

        setImportProgress((prev) => ({
          ...prev,
          label: `Importando ENEM ${year}: ${Math.min(yearProcessed, yearTotal)}/${yearTotal} questões...`,
          currentCount: yearsCompleted * 180 + Math.min(yearProcessed, yearTotal),
          totalEstimate: years.length === 1 ? yearTotal : years.length * 180,
          savedTotal: grandSaved,
          skippedTotal: grandSkipped,
        }));

        hasMore = batchRes.metadata.hasMore && batchRes.questions.length > 0;
        offset = batchRes.metadata.nextOffset;
      }

      if (!importCancelFlagRef.current) {
        yearsCompleted++;
      }
    }

    const cancelled = importCancelFlagRef.current;
    const summary = cancelled
      ? `Importação cancelada. ${grandSaved} nova(s) questão(ões) salva(s) e ${grandSkipped} já existente(s) ignorada(s).`
      : `Importação concluída: ${grandSaved} nova(s) questão(ões) salva(s) e ${grandSkipped} já existente(s) ignorada(s).`;

    setImportProgress((prev) => ({
      ...prev,
      running: false,
      label: cancelled ? 'Importação interrompida' : 'Importação finalizada',
      currentCount: cancelled ? prev.currentCount : prev.totalEstimate,
      yearsDone: yearsCompleted,
      completedSummary: summary,
    }));
    notify(summary, cancelled ? 'warning' : 'success');
  };

  const handleCancelImport = () => {
    importCancelFlagRef.current = true;
    importAbortRef.current?.abort();
  };

  const progressRatio =
    importProgress.totalEstimate > 0
      ? Math.min(1, Math.max(0, importProgress.currentCount / importProgress.totalEstimate))
      : 0;

  return (
    <div className="space-y-5 min-w-0">
      {/* ================================================================= */}
      {/* GRÁFICOS DE ACERTOS E ERROS POR ÁREA DO ENEM (TURMA vs. PROFESSOR) */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
        <QuestionAccuracyChartCard
          title="Acertos e Erros da Turma"
          subtitle={
            selectedTopStudent
              ? `Respostas de ${selectedTopStudent.fullName.replace(' (Demo)', '')} por área do ENEM`
              : 'Respostas de todos os alunos no Banco de Questões por área do ENEM'
          }
          rows={classAreaBreakdown.rows}
          answeredCount={classAreaBreakdown.answeredCount}
          correctCount={classAreaBreakdown.correctCount}
          wrongCount={classAreaBreakdown.wrongCount}
          accuracyPct={classAreaBreakdown.accuracyPct}
          emptyTitle={
            selectedTopStudent
              ? 'Nenhuma questão respondida por este aluno'
              : 'Nenhuma resposta da turma registrada'
          }
          emptyDescription={
            selectedTopStudent
              ? 'Assim que o aluno responder questões do banco, os acertos e erros por área aparecerão aqui.'
              : 'Envie questões do banco aos alunos ou aguarde as primeiras resoluções para visualizar o gráfico por área.'
          }
        />

        <QuestionAccuracyChartCard
          title="Meus Acertos e Erros (Professor)"
          subtitle="Resolução privada para testes no banco — não entra nas médias dos alunos"
          rows={professorAreaBreakdown.rows}
          answeredCount={professorAreaBreakdown.answeredCount}
          correctCount={professorAreaBreakdown.correctCount}
          wrongCount={professorAreaBreakdown.wrongCount}
          accuracyPct={professorAreaBreakdown.accuracyPct}
          headerAction={
            <button
              type="button"
              disabled={professorAreaBreakdown.answeredCount === 0}
              onClick={() => setClearTestsModalOpen(true)}
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-[#1B2436] dark:hover:bg-[#232F46] disabled:opacity-40 disabled:cursor-not-allowed text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer color-transition whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Limpar meus testes</span>
            </button>
          }
          emptyTitle="Nenhum teste respondido ainda"
          emptyDescription="Responda qualquer questão no Banco Geral clicando nas alternativas A–E para acompanhar seu desempenho privado por área."
        />
      </div>

      {/* ================================================================= */}
      {/* SUB-ABA 1: GERAR COM IA (GEMINI)                                  */}
      {/* ================================================================= */}
      {activeTab === 'ai' && (
        <div className="space-y-5 min-w-0">
          <form onSubmit={handleGenerateAi} className={`${CARD_CLASS} p-4 sm:p-6 space-y-5 min-w-0`}>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#A5B4FC] flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Gerador de Questões Inéditas no Padrão ENEM
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5 leading-relaxed">
                  Crie questões inéditas no estilo ENEM por área, disciplina e assunto, prontas para salvar no banco ou enviar aos alunos.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="min-w-0">
                <label
                  htmlFor="ai-area"
                  className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1.5"
                >
                  Área do Conhecimento
                </label>
                <CustomSelect
                  id="ai-area"
                  value={aiArea}
                  onChange={(val) => {
                    const nextArea = val as QuestionBankArea;
                    setAiArea(nextArea);
                    setAiSubject(AREA_SUBJECT_SUGGESTIONS[nextArea][0] ?? nextArea);
                  }}
                  options={QUESTION_BANK_AREAS.map((area) => ({ value: area, label: area }))}
                  className="w-full"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="ai-subject"
                  className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1.5"
                >
                  Disciplina
                </label>
                <CustomSelect
                  id="ai-subject"
                  value={aiSubject}
                  onChange={setAiSubject}
                  options={aiSubjectOptions.map((sub) => ({ value: sub, label: sub }))}
                  className="w-full"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="ai-difficulty"
                  className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1.5"
                >
                  Dificuldade
                </label>
                <CustomSelect
                  id="ai-difficulty"
                  value={aiDifficulty}
                  onChange={(val) => setAiDifficulty(val as QuestionBankDifficulty)}
                  options={QUESTION_BANK_DIFFICULTIES.map((diff) => ({ value: diff, label: diff }))}
                  className="w-full"
                />
              </div>

              <div className="sm:col-span-2 min-w-0">
                <label
                  htmlFor="ai-topic"
                  className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1.5"
                >
                  Assunto / Habilidade ENEM *
                </label>
                <input
                  id="ai-topic"
                  type="text"
                  required
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  placeholder="Ex.: Eletrodinâmica e circuitos residenciais, Revolução Industrial, Funções..."
                  className={INPUT_CLASS}
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="ai-qty"
                  className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1.5"
                >
                  Quantidade (1 a 10)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Diminuir quantidade"
                    disabled={aiQuantity <= 1}
                    onClick={() => {
                      const next = Math.max(1, clampIntFromInput(quantityInput, 1, 10, 1) - 1);
                      setQuantityInput(String(next));
                    }}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] hover:bg-slate-100 dark:hover:bg-[#243047] disabled:opacity-40 disabled:cursor-not-allowed text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center justify-center shrink-0 cursor-pointer color-transition"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    id="ai-qty"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    value={quantityInput}
                    onChange={(e) => setQuantityInput(sanitizeDigitsInput(e.target.value, 2))}
                    onBlur={() => setQuantityInput(String(clampIntFromInput(quantityInput, 1, 10, 1)))}
                    className="w-full min-h-[44px] px-2 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-center font-mono text-base sm:text-sm font-semibold tabular-nums text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    aria-label="Aumentar quantidade"
                    disabled={aiQuantity >= 10}
                    onClick={() => {
                      const next = Math.min(10, clampIntFromInput(quantityInput, 1, 10, 1) + 1);
                      setQuantityInput(String(next));
                    }}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] hover:bg-slate-100 dark:hover:bg-[#243047] disabled:opacity-40 disabled:cursor-not-allowed text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center justify-center shrink-0 cursor-pointer color-transition"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Destino: Banco Geral ou Atribuir imediatamente a um aluno */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B1220] p-4 space-y-3">
              <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Destino das questões geradas
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setAiAssignMode('bank_only')}
                  className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer color-transition ${
                    aiAssignMode === 'bank_only'
                      ? 'border-[#241EA8] dark:border-[#3B49DF] bg-indigo-50/80 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#C7D2FE]'
                      : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827] text-slate-600 dark:text-[#94A3B8]'
                  }`}
                >
                  <Database className="w-4 h-4 shrink-0" />
                  <span>Salvar apenas no Banco Geral</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAiAssignMode('assign_student')}
                  className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer color-transition ${
                    aiAssignMode === 'assign_student'
                      ? 'border-[#241EA8] dark:border-[#3B49DF] bg-indigo-50/80 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#C7D2FE]'
                      : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827] text-slate-600 dark:text-[#94A3B8]'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>Atribuir imediatamente a um aluno específico</span>
                </button>
              </div>

              {aiAssignMode === 'assign_student' && (
                <div className="pt-1">
                  <label
                    htmlFor="ai-student-select"
                    className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1.5"
                  >
                    Aluno destinatário (receberá na aba &ldquo;Para Responder&rdquo;)
                  </label>
                  <CustomSelect
                    id="ai-student-select"
                    value={aiTargetStudentId}
                    onChange={setAiTargetStudentId}
                    options={
                      activeStudents.length === 0
                        ? [{ value: '', label: 'Nenhum aluno ativo cadastrado', disabled: true }]
                        : activeStudents.map((st) => ({
                            value: st.id,
                            label: `${st.fullName.replace(' (Demo)', '')} (${st.studentCode})`,
                          }))
                    }
                    className="w-full"
                  />
                </div>
              )}
            </div>

            {aiError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200"
              >
                {aiError}
              </div>
            )}

            {aiResultInfo && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{aiResultInfo}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={aiGenerating}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 ui-interactive cursor-pointer"
              >
                {aiGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {aiQuantity === 1 ? 'Gerando 1 questão...' : `Gerando ${aiQuantity} questões...`}
                    </span>
                  </>
                ) : (
                  <>
                    <BookOpen className="w-4 h-4" />
                    <span>
                      {aiQuantity === 1 ? 'Gerar 1 questão' : `Gerar ${aiQuantity} questões`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>

          {aiGeneratedPreview.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Questões recém-geradas ({aiGeneratedPreview.length})
                </h4>
                <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Você pode clicar nas alternativas para testar as questões antes de enviar.
                </span>
              </div>
              {aiGeneratedPreview.map((q) => (
                <QuestionCardRenderer
                  key={q.id}
                  question={q}
                  mode="admin"
                  professorAttempt={professorAttemptByQuestionId.get(q.id) ?? null}
                  onSubmitProfessorAnswer={handleSubmitProfessorAnswer}
                  onDeleteProfessorAttempt={handleDeleteProfessorAttempt}
                  onOpenImage={setLightbox}
                  onSendToStudent={handleOpenSendDrawer}
                  onDeleteQuestion={handleDeleteQuestion}
                  menuOpen={openMenuId === q.id}
                  onToggleMenu={() => setOpenMenuId((prev) => (prev === q.id ? null : q.id))}
                  onCloseMenu={() => setOpenMenuId(null)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-ABA 2: IMPORTAR ENEM OFICIAL (2009–2023)                      */}
      {/* ================================================================= */}
      {activeTab === 'import' && (
        <div className={`${CARD_CLASS} p-4 sm:p-6 space-y-5 min-w-0`}>
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#A5B4FC] flex items-center justify-center shrink-0">
              <BookOpenCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Importador de Provas Oficiais do ENEM (2009–2023)
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5 leading-relaxed">
                Busca as provas oficiais em lotes sequenciais de 50 questões pelo servidor (sem CORS e sem timeout), salvando no Firestore com ID único <span className="font-mono">enem-{'{ano}'}-{'{numero}'}</span> para ignorar questões já importadas sem duplicar.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-4 min-w-0">
              <label
                htmlFor="enem-import-year"
                className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1.5"
              >
                Ano da Prova do ENEM
              </label>
              <CustomSelect
                id="enem-import-year"
                value={String(importYear)}
                disabled={importProgress.running}
                onChange={(val) => setImportYear(Number(val))}
                options={ENEM_OFFICIAL_YEARS.map((y) => ({
                  value: String(y),
                  label: `ENEM ${y}`,
                }))}
                className="w-full"
              />
            </div>

            <div className="md:col-span-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                disabled={importProgress.running}
                onClick={() => void runEnemImportForYears([importYear])}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 ui-interactive cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Importar Prova Completa (180 questões)</span>
              </button>

              <button
                type="button"
                disabled={importProgress.running}
                onClick={() => void runEnemImportForYears([...ENEM_OFFICIAL_YEARS])}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.12] bg-white hover:bg-slate-50 dark:bg-[#1B2436] dark:hover:bg-[#232F46] disabled:opacity-60 text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center justify-center gap-2 ui-press cursor-pointer"
              >
                <Database className="w-4 h-4 shrink-0 text-[#241EA8] dark:text-[#818CF8]" />
                <span>Importar Todos os Anos (2009–2023)</span>
              </button>
            </div>
          </div>

          {/* Barra de progresso GPU (transform: scaleX) + status ao vivo + botão Cancelar */}
          {(importProgress.running || importProgress.completedSummary || importProgress.error) && (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B1220] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {importProgress.running ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#241EA8] dark:text-[#818CF8] shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <span className="text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                    {importProgress.label}
                  </span>
                </div>

                {importProgress.running && (
                  <button
                    type="button"
                    onClick={handleCancelImport}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Cancelar</span>
                  </button>
                )}
              </div>

              <div
                className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden"
                role="progressbar"
                aria-valuenow={Math.round(progressRatio * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full w-full origin-left rounded-full bg-[#241EA8] dark:bg-[#3B49DF] transition-transform duration-300 ease-out"
                  style={{ transform: `scaleX(${progressRatio})` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#94A3B8] font-mono tabular-nums">
                <span>
                  Novas salvas: <strong className="text-emerald-600 dark:text-emerald-400">{importProgress.savedTotal}</strong> · Ignoradas (já no banco): <strong>{importProgress.skippedTotal}</strong>
                </span>
                <span>{Math.round(progressRatio * 100)}%</span>
              </div>

              {importProgress.error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200"
                >
                  {importProgress.error}
                </div>
              )}

              {importProgress.completedSummary && !importProgress.running && (
                <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {importProgress.completedSummary}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-ABA 3: BANCO GERAL (FILTROS + PAGINAÇÃO 15/PÁGINA)            */}
      {/* ================================================================= */}
      {activeTab === 'bank' && (
        <div className="space-y-5 min-w-0">
          <div className={`${CARD_CLASS} p-4 sm:p-5 space-y-3 min-w-0`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="sm:col-span-2 lg:col-span-1 relative min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Buscar questões no banco"
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                  placeholder="Buscar assunto ou trecho..."
                  className={`${INPUT_CLASS} pl-9`}
                />
              </div>

              <CustomSelect
                aria-label="Filtrar por Área"
                value={bankArea}
                onChange={(val) => {
                  setBankArea(val as QuestionBankArea | 'all');
                  setBankSubject('all');
                }}
                options={[
                  { value: 'all', label: 'Todas as áreas' },
                  ...QUESTION_BANK_AREAS.map((area) => ({ value: area, label: area })),
                ]}
                className="w-full"
              />

              <CustomSelect
                aria-label="Filtrar por Disciplina"
                value={bankSubject}
                onChange={setBankSubject}
                options={[
                  { value: 'all', label: 'Todas as disciplinas' },
                  ...bankSubjectOptions.map((sub) => ({ value: sub, label: sub })),
                ]}
                className="w-full"
              />

              <CustomSelect
                aria-label="Filtrar por Ano do ENEM"
                value={bankYear === 'all' ? 'all' : String(bankYear)}
                onChange={(val) => setBankYear(val === 'all' ? 'all' : Number(val))}
                options={[
                  { value: 'all', label: 'Todos os anos' },
                  ...ENEM_OFFICIAL_YEARS.map((y) => ({
                    value: String(y),
                    label: `ENEM ${y}`,
                  })),
                ]}
                className="w-full"
              />

              <CustomSelect
                aria-label="Filtrar por Origem"
                value={bankSource}
                onChange={(val) => setBankSource(val as QuestionBankSource | 'all')}
                options={[
                  { value: 'all', label: 'Todas as origens' },
                  { value: 'enem_oficial', label: 'ENEM Oficial' },
                  { value: 'ia_enem', label: 'IA Inédita' },
                ]}
                className="w-full"
              />
            </div>
          </div>

          {bankError && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-200"
            >
              {bankError}
            </div>
          )}

          {bankLoading ? (
            <div className={`${CARD_CLASS} p-10 flex items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-[#94A3B8]`}>
              <Loader2 className="w-5 h-5 animate-spin text-[#241EA8] dark:text-[#818CF8]" />
              <span>Carregando questões sob demanda...</span>
            </div>
          ) : bankItems.length === 0 ? (
            <div className={`${CARD_CLASS} p-10 text-center space-y-2`}>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Nenhuma questão encontrada para os filtros selecionados.
              </p>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Gere questões inéditas na aba &ldquo;Gerar com IA&rdquo; ou importe provas oficiais na aba &ldquo;Importar ENEM Oficial&rdquo;.
              </p>
            </div>
          ) : (
            <div className="space-y-4 min-w-0">
              <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Exibindo <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{bankItems.length}</strong> questão(ões) carregada(s)
              </div>

              {bankItems.map((q) => (
                <QuestionCardRenderer
                  key={q.id}
                  question={q}
                  mode="admin"
                  professorAttempt={professorAttemptByQuestionId.get(q.id) ?? null}
                  onSubmitProfessorAnswer={handleSubmitProfessorAnswer}
                  onDeleteProfessorAttempt={handleDeleteProfessorAttempt}
                  onOpenImage={setLightbox}
                  onSendToStudent={handleOpenSendDrawer}
                  onDeleteQuestion={handleDeleteQuestion}
                  menuOpen={openMenuId === q.id}
                  onToggleMenu={() => setOpenMenuId((prev) => (prev === q.id ? null : q.id))}
                  onCloseMenu={() => setOpenMenuId(null)}
                />
              ))}

              {bankHasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={bankLoadingMore}
                    onClick={() => void handleLoadMore()}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.12] bg-white hover:bg-slate-50 dark:bg-[#111827] dark:hover:bg-[#1B2436] text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-2 ui-press cursor-pointer"
                  >
                    {bankLoadingMore ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Carregando mais...</span>
                      </>
                    ) : (
                      <span>Carregar mais ({QUESTION_BANK_PAGE_SIZE})</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-ABA 4: RESPOSTAS DOS ALUNOS (EDITAR / REMOVER ACERTOS E ERROS) */}
      {/* ================================================================= */}
      {activeTab === 'student_answers' && (
        <div className="space-y-5 min-w-0">
          {/* Filtros + KPIs das respostas dos alunos */}
          <div className={`${CARD_CLASS} p-4 sm:p-5 space-y-4 min-w-0`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Respostas dos Alunos nas Questões ENEM
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                  Acompanhe acertos, erros e pendências. Edite ou remova registros pelo menu de ações para recalcular automaticamente o painel e os relatórios do aluno.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums shrink-0">
                <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-[#0F172A] dark:text-[#F8FAFC] font-semibold">
                  Resp.: {filteredStudentAnswerStats.answeredCount}
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                  Acertos: {filteredStudentAnswerStats.correctCount}
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold">
                  Erros: {filteredStudentAnswerStats.wrongCount}
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                  Pend.: {filteredStudentAnswerStats.pendingTotal}
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-indigo-50 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#A5B4FC] font-semibold">
                  {filteredStudentAnswerStats.accuracyPct}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CustomSelect
                aria-label="Filtrar respostas por aluno"
                value={answersStudentFilter}
                onChange={setAnswersStudentFilter}
                options={[
                  { value: 'all', label: 'Todos os alunos' },
                  ...state.students.map((st) => ({
                    value: st.id,
                    label: `${st.fullName.replace(' (Demo)', '')} (${st.studentCode})`,
                  })),
                ]}
                className="w-full"
              />
              <CustomSelect
                aria-label="Filtrar respostas por situação"
                value={answersStatusFilter}
                onChange={(val) =>
                  setAnswersStatusFilter(val as 'all' | 'correct' | 'wrong' | 'pending')
                }
                options={[
                  { value: 'all', label: 'Todas as situações' },
                  { value: 'correct', label: 'Acertos' },
                  { value: 'wrong', label: 'Erros' },
                  { value: 'pending', label: 'Pendentes (aguardando aluno)' },
                ]}
                className="w-full"
              />
            </div>
          </div>

          {hydratingAnswers && filteredStudentAnswers.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#94A3B8] px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#241EA8] dark:text-[#818CF8]" />
              <span>Carregando detalhes das questões...</span>
            </div>
          )}

          {filteredStudentAnswers.length === 0 ? (
            <div className={`${CARD_CLASS} p-10 text-center space-y-2`}>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Nenhuma resposta encontrada para este filtro.
              </p>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Envie questões do Banco Geral ou aguarde os alunos responderem no Portal do Aluno.
              </p>
            </div>
          ) : (
            <div className={`${CARD_CLASS} divide-y divide-slate-100 dark:divide-white/[0.06] overflow-visible`}>
              {filteredStudentAnswers.map((rec) => {
                const st = studentByAnyId.get(rec.studentId);
                const studentName = (st?.fullName ?? 'Estudante').replace(' (Demo)', '');
                const question = questionLookupMap.get(rec.questionId);
                const isPending = rec.selectedOption === null;
                const isCorrect = rec.isCorrect === true;
                const dateIso = (rec.answeredAt ?? rec.createdAt ?? '').slice(0, 10);

                return (
                  <div
                    key={rec.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#1B2436]/35 color-transition first:rounded-t-2xl last:rounded-b-2xl"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                          {studentName}
                        </span>
                        {st?.studentCode && (
                          <span className="text-[11px] font-mono text-slate-500 dark:text-[#94A3B8]">
                            {st.studentCode}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border ${
                            isPending
                              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                              : isCorrect
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                                : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
                          }`}
                        >
                          {isPending ? (
                            <>
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>Pendente</span>
                            </>
                          ) : isCorrect ? (
                            <>
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Acerto</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3 shrink-0" />
                              <span>Erro</span>
                            </>
                          )}
                        </span>
                      </div>

                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 break-words">
                        {question
                          ? `${question.subject} · ${question.topic || question.area}`
                          : `Questão ${rec.questionId}`}
                      </div>

                      {question?.statement && (
                        <p className="text-xs text-slate-500 dark:text-[#94A3B8] line-clamp-2 leading-relaxed">
                          {question.statement}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#94A3B8]">
                        <span>
                          {isPending
                            ? 'Aguardando resposta'
                            : `Marcada: ${rec.selectedOption}${
                                question ? ` · Gabarito: ${question.correctOption}` : ''
                              }`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {rec.assignedBy === 'professor' ? 'Lista do professor' : 'Prática livre'}
                        </span>
                        {dateIso && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatIsoDateToBr(dateIso)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center justify-end">
                      <RowActionsMenu
                        label={`Ações para resposta de ${studentName}`}
                        isOpen={openAnswerMenuId === rec.id}
                        onToggle={() =>
                          setOpenAnswerMenuId((prev) => (prev === rec.id ? null : rec.id))
                        }
                        onClose={() => setOpenAnswerMenuId(null)}
                        items={[
                          {
                            id: 'edit-student-answer',
                            label: 'Editar resposta / situação',
                            icon: <Pencil className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />,
                            onClick: () => handleOpenEditAnswerModal(rec),
                          },
                          {
                            id: 'delete-student-answer',
                            label: 'Remover acerto/erro',
                            icon: <Trash2 className="w-4 h-4" />,
                            tone: 'danger',
                            dividerBefore: true,
                            onClick: () => setDeletingAnswerRecord(rec),
                          },
                        ]}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Drawer: Enviar questão para aluno(s) */}
      <SlideOverDrawer
        open={Boolean(sendTargetQuestion)}
        onClose={() => setSendTargetQuestion(null)}
        title="Enviar Questão para Aluno"
        subtitle="A questão aparecerá na aba 'Para Responder' dos alunos selecionados."
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSendTargetQuestion(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={selectedStudentIdsForSend.length === 0 || sendingToStudents}
              onClick={() => void handleConfirmSendToStudents()}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {sendingToStudents ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Enviando...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Enviar ({selectedStudentIdsForSend.length})</span>
                </>
              )}
            </button>
          </div>
        }
      >
        {sendTargetQuestion && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-white/[0.08] p-3.5 space-y-1">
              <div className="text-xs font-semibold text-[#241EA8] dark:text-[#A5B4FC]">
                {sendTargetQuestion.area} · {sendTargetQuestion.subject}
                {sendTargetQuestion.examYear ? ` · ENEM ${sendTargetQuestion.examYear}` : ''}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                {sendTargetQuestion.statement}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  Selecione os alunos ativos
                </span>
                {activeStudents.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedStudentIdsForSend(
                        selectedStudentIdsForSend.length === activeStudents.length
                          ? []
                          : activeStudents.map((s) => s.id)
                      )
                    }
                    className="text-xs font-semibold text-[#241EA8] dark:text-[#818CF8] cursor-pointer"
                  >
                    {selectedStudentIdsForSend.length === activeStudents.length
                      ? 'Limpar seleção'
                      : 'Selecionar todos'}
                  </button>
                )}
              </div>

              {activeStudents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Nenhum aluno ativo cadastrado no portal.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeStudents.map((st) => {
                    const checked = selectedStudentIdsForSend.includes(st.id);
                    return (
                      <label
                        key={st.id}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer color-transition ${
                          checked
                            ? 'border-[#241EA8] dark:border-[#3B49DF] bg-indigo-50/70 dark:bg-[#3B49DF]/15'
                            : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436]/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                            {st.fullName.replace(' (Demo)', '')}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-[#94A3B8]">
                            {st.studentCode}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudentSelection(st.id)}
                          className="w-4 h-4 accent-[#241EA8] dark:accent-[#3B49DF] shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* Modal rápido e opaco: Confirmar Limpeza dos Testes do Professor */}
      <FastOpaqueModal
        open={clearTestsModalOpen}
        onClose={() => {
          if (!clearingTests) setClearTestsModalOpen(false);
        }}
        maxWidthClass="max-w-md"
        ariaLabel="Confirmar limpeza dos testes do professor"
      >
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Limpar meus testes?
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 leading-relaxed">
                Todas as suas {professorStats.answeredCount} resposta(s) de teste serão removidas para você começar novamente. Os registros e médias dos alunos não são afetados.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setClearTestsModalOpen(false)}
              disabled={clearingTests}
              aria-label="Fechar janela"
              className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={clearingTests}
              onClick={() => setClearTestsModalOpen(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={clearingTests}
              onClick={() => void handleConfirmClearAllProfessorTests()}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {clearingTests ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Limpando...</span>
                </>
              ) : (
                <>
                  <RotateCcw className="w-4 h-4" />
                  <span>Limpar meus testes</span>
                </>
              )}
            </button>
          </div>
        </div>
      </FastOpaqueModal>

      {/* Modal rápido e opaco: Editar Resposta / Situação do Aluno */}
      <FastOpaqueModal
        open={Boolean(editingAnswerRecord)}
        onClose={() => {
          if (!savingEditedAnswer) setEditingAnswerRecord(null);
        }}
        maxWidthClass="max-w-lg"
        ariaLabel="Editar resposta ou situação do aluno"
      >
        {editingAnswerRecord && (() => {
          const st = studentByAnyId.get(editingAnswerRecord.studentId);
          const q = questionLookupMap.get(editingAnswerRecord.questionId);
          return (
            <form onSubmit={handleSaveEditedStudentAnswer} className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    Editar resposta do aluno
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5 truncate">
                    {(st?.fullName ?? 'Estudante').replace(' (Demo)', '')}
                    {st?.studentCode ? ` · ${st.studentCode}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingAnswerRecord(null)}
                  disabled={savingEditedAnswer}
                  aria-label="Fechar janela"
                  className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06] inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {q && (
                <div className="rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-white/[0.08] p-3.5 space-y-1">
                  <div className="text-xs font-semibold text-[#241EA8] dark:text-[#A5B4FC]">
                    {q.subject} · {q.topic || q.area} · Gabarito oficial: Alternativa {q.correctOption}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {q.statement}
                  </p>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="edit-student-answer-status"
                    className="block text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1.5"
                  >
                    Situação da questão
                  </label>
                  <CustomSelect
                    id="edit-student-answer-status"
                    aria-label="Situação da questão"
                    value={editAnswerStatus}
                    onChange={(val) => handleChangeEditStatus(val as StudentAnswerEditStatus)}
                    options={[
                      { value: 'correct', label: 'Acerto' },
                      { value: 'wrong', label: 'Erro' },
                      {
                        value: 'pending',
                        label: 'Voltar para Pendente (aluno poderá refazer)',
                      },
                    ]}
                    className="w-full"
                  />
                </div>

                {editAnswerStatus !== 'pending' && (
                  <div>
                    <label
                      htmlFor="edit-student-answer-option"
                      className="block text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1.5"
                    >
                      Alternativa marcada
                    </label>
                    <CustomSelect
                      id="edit-student-answer-option"
                      aria-label="Alternativa marcada"
                      value={editAnswerOption}
                      onChange={(val) => handleChangeEditOption(val as QuestionOptionLetter)}
                      options={QUESTION_OPTION_LETTERS.map((letter) => ({
                        value: letter,
                        label:
                          q && letter === q.correctOption
                            ? `Alternativa ${letter} (Gabarito oficial)`
                            : `Alternativa ${letter}`,
                      }))}
                      className="w-full"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  disabled={savingEditedAnswer}
                  onClick={() => setEditingAnswerRecord(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEditedAnswer}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {savingEditedAnswer ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <span>Salvar alteração</span>
                  )}
                </button>
              </div>
            </form>
          );
        })()}
      </FastOpaqueModal>

      {/* Modal rápido e opaco: Confirmar Remoção de Registro de Aluno */}
      <FastOpaqueModal
        open={Boolean(deletingAnswerRecord)}
        onClose={() => {
          if (!deletingAnswer) setDeletingAnswerRecord(null);
        }}
        maxWidthClass="max-w-md"
        ariaLabel="Confirmar remoção do registro de resposta"
      >
        {deletingAnswerRecord && (
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Remover acerto/erro do aluno?
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 leading-relaxed">
                  Esta resposta será removida do histórico de{' '}
                  <strong className="text-[#0F172A] dark:text-[#F8FAFC]">
                    {(
                      studentByAnyId.get(deletingAnswerRecord.studentId)?.fullName ?? 'Estudante'
                    ).replace(' (Demo)', '')}
                  </strong>
                  , recalculando imediatamente &ldquo;Questões no Mês&rdquo;, a taxa de acerto e os relatórios individuais.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeletingAnswerRecord(null)}
                disabled={deletingAnswer}
                aria-label="Fechar janela"
                className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06] inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingAnswer}
                onClick={() => setDeletingAnswerRecord(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingAnswer}
                onClick={() => void handleConfirmDeleteStudentAnswer()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {deletingAnswer ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Removendo...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Remover registro</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </FastOpaqueModal>

      <ImageLightbox image={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}

