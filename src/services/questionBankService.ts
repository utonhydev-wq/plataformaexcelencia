import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, FIRESTORE_COLLECTIONS, isFirebaseConfigured, translateFirebaseError } from '../lib/firebase';
import type {
  ProfessorQuestionAttempt,
  QuestionBankArea,
  QuestionBankDifficulty,
  QuestionBankItem,
  QuestionOptionLetter,
  StudentQuestionRecord,
} from '../types/academic';
import {
  buildExistingQuestionSummary,
  buildProfessorAttemptDocId,
  buildStudentQuestionDocId,
  DEMO_QUESTION_BANK_SEED,
  DEMO_STUDENT_QUESTIONS_SEED,
  filterQuestionBankItems,
  type QuestionBankFilters,
} from '../utils/questionBankUtils';

export const QUESTION_BANK_PAGE_SIZE = 15;
export const STUDENT_QUESTIONS_UPDATED_EVENT = 'pe:student-questions-updated';

const DEMO_BANK_STORAGE_KEY = 'pe_2027_demo_question_bank_v1';
const DEMO_STUDENT_Q_STORAGE_KEY = 'pe_2027_demo_student_questions_v1';
const DEMO_PROF_ATTEMPTS_STORAGE_KEY = 'pe_2027_demo_professor_question_attempts_v1';

export type QuestionPageCursor = QueryDocumentSnapshot<DocumentData> | number | null;

function readDemoQuestionBank(): QuestionBankItem[] {
  if (typeof window === 'undefined') return [...DEMO_QUESTION_BANK_SEED];
  try {
    const raw = window.localStorage.getItem(DEMO_BANK_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(DEMO_BANK_STORAGE_KEY, JSON.stringify(DEMO_QUESTION_BANK_SEED));
      return [...DEMO_QUESTION_BANK_SEED];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QuestionBankItem[]) : [...DEMO_QUESTION_BANK_SEED];
  } catch {
    return [...DEMO_QUESTION_BANK_SEED];
  }
}

function writeDemoQuestionBank(items: QuestionBankItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_BANK_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignora quota excedida no localStorage de demonstração
  }
}

function emitStudentQuestionsUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(STUDENT_QUESTIONS_UPDATED_EVENT));
  } catch {
    // ignora ambientes sem CustomEvent
  }
}

function readDemoStudentQuestions(): StudentQuestionRecord[] {
  if (typeof window === 'undefined') return [...DEMO_STUDENT_QUESTIONS_SEED];
  try {
    const raw = window.localStorage.getItem(DEMO_STUDENT_Q_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(
        DEMO_STUDENT_Q_STORAGE_KEY,
        JSON.stringify(DEMO_STUDENT_QUESTIONS_SEED)
      );
      return [...DEMO_STUDENT_QUESTIONS_SEED];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as StudentQuestionRecord[])
      : [...DEMO_STUDENT_QUESTIONS_SEED];
  } catch {
    return [...DEMO_STUDENT_QUESTIONS_SEED];
  }
}

export function readDemoStudentQuestionsSnapshot(): StudentQuestionRecord[] {
  return readDemoStudentQuestions();
}

function writeDemoStudentQuestions(records: StudentQuestionRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_STUDENT_Q_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignora quota excedida no localStorage de demonstração
  }
  emitStudentQuestionsUpdated();
}

function readDemoProfessorAttempts(): ProfessorQuestionAttempt[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_PROF_ATTEMPTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ProfessorQuestionAttempt[]) : [];
  } catch {
    return [];
  }
}

function writeDemoProfessorAttempts(attempts: ProfessorQuestionAttempt[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_PROF_ATTEMPTS_STORAGE_KEY, JSON.stringify(attempts));
  } catch {
    // ignora quota excedida no localStorage de demonstração
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Carrega uma página sob demanda (15 itens por padrão) da coleção `question_bank`
 * com filtros e paginação real via `startAfter`. NUNCA carrega toda a coleção no login.
 */
export async function fetchQuestionBankPage(params: {
  filters?: QuestionBankFilters;
  cursor?: QuestionPageCursor;
  pageSize?: number;
}): Promise<{
  items: QuestionBankItem[];
  nextCursor: QuestionPageCursor;
  hasMore: boolean;
  error?: string;
}> {
  const pageSize = params.pageSize ?? QUESTION_BANK_PAGE_SIZE;
  const filters = params.filters ?? {};

  if (!isFirebaseConfigured || !db) {
    const all = readDemoQuestionBank().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const filtered = filterQuestionBankItems(all, filters);
    const startIdx = typeof params.cursor === 'number' ? params.cursor : 0;
    const slice = filtered.slice(startIdx, startIdx + pageSize);
    const nextIdx = startIdx + slice.length;
    return {
      items: slice,
      nextCursor: nextIdx < filtered.length ? nextIdx : null,
      hasMore: nextIdx < filtered.length,
    };
  }

  try {
    const colRef = collection(db, FIRESTORE_COLLECTIONS.questionBank);
    const hasSearchOrMultiFilter = Boolean(
      (filters.search && filters.search.trim()) ||
        (filters.subject && filters.subject !== 'all')
    );

    // Monta no máximo 1 filtro `where` no servidor para evitar exigência de índices compostos customizados
    const serverFilterConstraints: QueryConstraint[] = [];
    if (filters.examYear && filters.examYear !== 'all') {
      serverFilterConstraints.push(where('examYear', '==', filters.examYear));
    } else if (filters.area && filters.area !== 'all') {
      serverFilterConstraints.push(where('area', '==', filters.area));
    } else if (filters.source && filters.source !== 'all') {
      serverFilterConstraints.push(where('source', '==', filters.source));
    }

    const fetchLimit = hasSearchOrMultiFilter ? pageSize * 3 : pageSize;
    const snapCursor =
      params.cursor && typeof params.cursor !== 'number' ? params.cursor : null;

    let docs: QueryDocumentSnapshot<DocumentData>[] = [];
    try {
      const constraints: QueryConstraint[] = [
        ...serverFilterConstraints,
        orderBy('createdAt', 'desc'),
        ...(snapCursor ? [startAfter(snapCursor)] : []),
        limit(fetchLimit + 1),
      ];
      const snap = await getDocs(query(colRef, ...constraints));
      docs = snap.docs;
    } catch (indexErr: unknown) {
      // Fallback seguro caso o índice composto (where + orderBy) ainda não exista no projeto Firebase
      const code =
        typeof indexErr === 'object' && indexErr !== null && 'code' in indexErr
          ? String((indexErr as { code?: unknown }).code)
          : '';
      if (code === 'failed-precondition' && serverFilterConstraints.length > 0) {
        const fallbackConstraints: QueryConstraint[] = [
          ...serverFilterConstraints,
          ...(snapCursor ? [startAfter(snapCursor)] : []),
          limit(fetchLimit + 1),
        ];
        const snap = await getDocs(query(colRef, ...fallbackConstraints));
        docs = snap.docs;
      } else {
        throw indexErr;
      }
    }

    const hasMoreRaw = docs.length > fetchLimit;
    const pageDocs = hasMoreRaw ? docs.slice(0, fetchLimit) : docs;
    const rawItems = pageDocs.map(
      (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as QuestionBankItem
    );

    const filteredItems = filterQuestionBankItems(rawItems, filters);
    const nextCursor = hasMoreRaw && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;

    return {
      items: filteredItems,
      nextCursor,
      hasMore: hasMoreRaw,
    };
  } catch (err: unknown) {
    console.error('[questionBankService] Falha ao buscar página do Banco de Questões:', err);
    return {
      items: [],
      nextCursor: null,
      hasMore: false,
      error: translateFirebaseError(
        err,
        'Não foi possível carregar o Banco de Questões no Cloud Firestore.'
      ),
    };
  }
}

/**
 * Busca questões específicas pelos seus IDs em lotes de até 30 (limite do operador `in` no Firestore).
 */
export async function fetchQuestionBankItemsByIds(
  ids: string[]
): Promise<QuestionBankItem[]> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  if (!isFirebaseConfigured || !db) {
    const idSet = new Set(uniqueIds);
    return readDemoQuestionBank().filter((item) => idSet.has(item.id));
  }

  const colRef = collection(db, FIRESTORE_COLLECTIONS.questionBank);
  const results: QuestionBankItem[] = [];
  for (let i = 0; i < uniqueIds.length; i += 30) {
    const chunk = uniqueIds.slice(i, i + 30);
    try {
      const snap = await getDocs(query(colRef, where(documentId(), 'in', chunk)));
      for (const d of snap.docs) {
        results.push({ ...(d.data() as Record<string, unknown>), id: d.id } as QuestionBankItem);
      }
    } catch (err) {
      console.error('[questionBankService] Falha ao buscar questões por ID:', err);
    }
  }
  return results;
}

/**
 * Busca até 25 resumos curtos (sem dados pessoais) de questões existentes da mesma área/disciplina
 * para instruir o Gemini a gerar questões 100% inéditas sem repetição.
 */
export async function fetchExistingSummariesForAi(params: {
  area: QuestionBankArea;
  subject: string;
}): Promise<{ summaries: string[]; fingerprints: string[] }> {
  if (!isFirebaseConfigured || !db) {
    const matches = readDemoQuestionBank()
      .filter(
        (q) =>
          q.area === params.area ||
          q.subject.toLowerCase() === params.subject.trim().toLowerCase()
      )
      .slice(0, 25);
    return {
      summaries: matches.map(buildExistingQuestionSummary),
      fingerprints: matches.map((q) => q.fingerprint || q.id),
    };
  }

  try {
    const colRef = collection(db, FIRESTORE_COLLECTIONS.questionBank);
    const snap = await getDocs(
      query(colRef, where('area', '==', params.area), limit(25))
    );
    const items = snap.docs.map(
      (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as QuestionBankItem
    );
    return {
      summaries: items.map(buildExistingQuestionSummary),
      fingerprints: items.map((q) => q.fingerprint || q.id),
    };
  } catch {
    return { summaries: [], fingerprints: [] };
  }
}

/**
 * Salva questões geradas por IA no Firestore verificando previamente se o ID/fingerprint
 * já existe em `question_bank` para garantir ZERO duplicação.
 */
export async function saveQuestionsToBankWithDedup(
  questions: QuestionBankItem[]
): Promise<{ saved: QuestionBankItem[]; skippedCount: number; error?: string }> {
  if (questions.length === 0) return { saved: [], skippedCount: 0 };

  if (!isFirebaseConfigured || !db) {
    const existing = readDemoQuestionBank();
    const existingIds = new Set(existing.map((q) => q.id));
    const existingFingerprints = new Set(existing.map((q) => q.fingerprint));
    const saved: QuestionBankItem[] = [];
    let skippedCount = 0;

    for (const q of questions) {
      if (existingIds.has(q.id) || existingFingerprints.has(q.fingerprint)) {
        skippedCount++;
        continue;
      }
      existingIds.add(q.id);
      existingFingerprints.add(q.fingerprint);
      saved.push(q);
    }

    if (saved.length > 0) {
      writeDemoQuestionBank([...saved, ...existing]);
    }
    return { saved, skippedCount };
  }

  try {
    const firestore = db;
    const saved: QuestionBankItem[] = [];
    let skippedCount = 0;

    // Verifica existência de cada ID/fingerprint antes de gravar (lote pequeno: 1–10 questões)
    const checks = await Promise.all(
      questions.map(async (q) => {
        const snap = await getDoc(doc(firestore, FIRESTORE_COLLECTIONS.questionBank, q.id));
        return { q, exists: snap.exists() };
      })
    );

    const toWrite: QuestionBankItem[] = [];
    const seenIds = new Set<string>();
    for (const { q, exists } of checks) {
      if (exists || seenIds.has(q.id)) {
        skippedCount++;
        continue;
      }
      seenIds.add(q.id);
      toWrite.push(q);
    }

    if (toWrite.length > 0) {
      const batch = writeBatch(firestore);
      for (const q of toWrite) {
        const ref = doc(firestore, FIRESTORE_COLLECTIONS.questionBank, q.id);
        batch.set(ref, stripUndefined(q as unknown as Record<string, unknown>));
        saved.push(q);
      }
      await batch.commit();
    }

    return { saved, skippedCount };
  } catch (err: unknown) {
    console.error('[questionBankService] Erro ao salvar questões no Firestore:', err);
    return {
      saved: [],
      skippedCount: 0,
      error: translateFirebaseError(
        err,
        'Falha ao salvar questões no Cloud Firestore. Verifique as regras de segurança.'
      ),
    };
  }
}

/**
 * Salva um lote de até 50 questões oficiais do ENEM usando `writeBatch` e ID único
 * `enem-{ano}-{numero}`, ignorando silenciosamente questões já importadas (sem duplicar).
 */
export async function saveEnemOfficialBatchToFirestore(
  questions: QuestionBankItem[]
): Promise<{ savedCount: number; skippedCount: number; error?: string }> {
  if (questions.length === 0) return { savedCount: 0, skippedCount: 0 };

  if (!isFirebaseConfigured || !db) {
    const existing = readDemoQuestionBank();
    const existingIds = new Set(existing.map((q) => q.id));
    const toAdd: QuestionBankItem[] = [];
    let skippedCount = 0;

    for (const q of questions) {
      if (existingIds.has(q.id)) {
        skippedCount++;
      } else {
        existingIds.add(q.id);
        toAdd.push(q);
      }
    }

    if (toAdd.length > 0) {
      writeDemoQuestionBank([...toAdd, ...existing]);
    }
    return { savedCount: toAdd.length, skippedCount };
  }

  try {
    const firestore = db;
    const colRef = collection(firestore, FIRESTORE_COLLECTIONS.questionBank);
    const existingIds = new Set<string>();

    // Verifica IDs já importados em lotes de 30 (máx. 2 consultas para lote de 50)
    const ids = questions.map((q) => q.id);
    for (let i = 0; i < ids.length; i += 30) {
      const chunk = ids.slice(i, i + 30);
      const snap = await getDocs(query(colRef, where(documentId(), 'in', chunk)));
      for (const d of snap.docs) {
        existingIds.add(d.id);
      }
    }

    const toWrite = questions.filter((q) => !existingIds.has(q.id));
    const skippedCount = questions.length - toWrite.length;

    if (toWrite.length > 0) {
      const batch = writeBatch(firestore);
      for (const q of toWrite) {
        batch.set(
          doc(firestore, FIRESTORE_COLLECTIONS.questionBank, q.id),
          stripUndefined(q as unknown as Record<string, unknown>)
        );
      }
      await batch.commit();
    }

    return { savedCount: toWrite.length, skippedCount };
  } catch (err: unknown) {
    console.error('[questionBankService] Erro no writeBatch de importação ENEM:', err);
    return {
      savedCount: 0,
      skippedCount: 0,
      error: translateFirebaseError(
        err,
        'Falha ao gravar lote de questões oficiais no Cloud Firestore.'
      ),
    };
  }
}

/**
 * Exclui uma questão do Banco Geral (`question_bank`).
 */
export async function deleteQuestionFromBank(
  questionId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!questionId) return { ok: false, error: 'ID da questão inválido.' };

  if (!isFirebaseConfigured || !db) {
    const remaining = readDemoQuestionBank().filter((q) => q.id !== questionId);
    writeDemoQuestionBank(remaining);
    const remainingStudentRecs = readDemoStudentQuestions().filter(
      (r) => r.questionId !== questionId
    );
    writeDemoStudentQuestions(remainingStudentRecs);
    return { ok: true };
  }

  try {
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.questionBank, questionId));
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: translateFirebaseError(err, 'Não foi possível excluir a questão do banco.'),
    };
  }
}

/**
 * Atribui uma ou mais questões a um ou mais alunos em `student_questions` (`assignedBy: 'professor'`),
 * preservando registros já existentes (nunca duplica nem sobrescreve resposta já enviada).
 */
export async function assignQuestionsToStudents(params: {
  questionIds: string[];
  studentIds: string[];
}): Promise<{ assignedCount: number; skippedCount: number; error?: string }> {
  const uniqueQ = Array.from(new Set(params.questionIds.filter(Boolean)));
  const uniqueS = Array.from(new Set(params.studentIds.filter(Boolean)));
  if (uniqueQ.length === 0 || uniqueS.length === 0) {
    return { assignedCount: 0, skippedCount: 0 };
  }

  const nowIso = new Date().toISOString();

  if (!isFirebaseConfigured || !db) {
    const existing = readDemoStudentQuestions();
    const existingKeys = new Set(existing.map((r) => r.id));
    const toAdd: StudentQuestionRecord[] = [];
    let skippedCount = 0;

    for (const studentId of uniqueS) {
      for (const questionId of uniqueQ) {
        const docId = buildStudentQuestionDocId(studentId, questionId);
        if (existingKeys.has(docId)) {
          skippedCount++;
          continue;
        }
        existingKeys.add(docId);
        toAdd.push({
          id: docId,
          questionId,
          studentId,
          assignedBy: 'professor',
          selectedOption: null,
          isCorrect: null,
          answeredAt: null,
          createdAt: nowIso,
        });
      }
    }

    if (toAdd.length > 0) {
      writeDemoStudentQuestions([...toAdd, ...existing]);
    }
    return { assignedCount: toAdd.length, skippedCount };
  }

  try {
    const firestore = db;
    const pairs: Array<{ docId: string; studentId: string; questionId: string }> = [];
    for (const studentId of uniqueS) {
      for (const questionId of uniqueQ) {
        pairs.push({
          docId: buildStudentQuestionDocId(studentId, questionId),
          studentId,
          questionId,
        });
      }
    }

    const checks = await Promise.all(
      pairs.map(async (pair) => {
        const snap = await getDoc(doc(firestore, FIRESTORE_COLLECTIONS.studentQuestions, pair.docId));
        return { pair, exists: snap.exists() };
      })
    );

    const toCreate = checks.filter((c) => !c.exists).map((c) => c.pair);
    const skippedCount = pairs.length - toCreate.length;

    for (let i = 0; i < toCreate.length; i += 400) {
      const slice = toCreate.slice(i, i + 400);
      const batch = writeBatch(firestore);
      for (const item of slice) {
        const payload: StudentQuestionRecord = {
          id: item.docId,
          questionId: item.questionId,
          studentId: item.studentId,
          assignedBy: 'professor',
          selectedOption: null,
          isCorrect: null,
          answeredAt: null,
          createdAt: nowIso,
        };
        batch.set(
          doc(firestore, FIRESTORE_COLLECTIONS.studentQuestions, item.docId),
          payload
        );
      }
      await batch.commit();
    }

    return { assignedCount: toCreate.length, skippedCount };
  } catch (err: unknown) {
    console.error('[questionBankService] Falha ao atribuir questões aos alunos:', err);
    return {
      assignedCount: 0,
      skippedCount: 0,
      error: translateFirebaseError(err, 'Falha ao enviar questões para o aluno no Firestore.'),
    };
  }
}

/**
 * Busca os registros em `student_questions` de um aluno específico (listas enviadas + respondidas).
 */
export async function fetchStudentQuestionRecords(
  studentId: string
): Promise<{ records: StudentQuestionRecord[]; error?: string }> {
  if (!studentId) return { records: [] };

  if (!isFirebaseConfigured || !db) {
    const records = readDemoStudentQuestions().filter((r) => r.studentId === studentId);
    return { records };
  }

  try {
    const colRef = collection(db, FIRESTORE_COLLECTIONS.studentQuestions);
    const snap = await getDocs(
      query(colRef, where('studentId', '==', studentId), limit(300))
    );
    const records = snap.docs.map(
      (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as StudentQuestionRecord
    );
    return { records };
  } catch (err: unknown) {
    console.error('[questionBankService] Erro ao buscar student_questions:', err);
    return {
      records: [],
      error: translateFirebaseError(err, 'Falha ao carregar seu histórico de questões.'),
    };
  }
}

/**
 * Registra a resposta do aluno em `student_questions`, salvando alternativa escolhida,
 * acerto/erro e timestamp.
 */
export async function submitStudentQuestionAnswer(params: {
  studentId: string;
  question: QuestionBankItem;
  selectedOption: QuestionOptionLetter;
  existingRecord?: StudentQuestionRecord | null;
}): Promise<{ ok: true; record: StudentQuestionRecord } | { ok: false; error: string }> {
  const { studentId, question, selectedOption, existingRecord } = params;
  const docId = existingRecord?.id || buildStudentQuestionDocId(studentId, question.id);
  const nowIso = new Date().toISOString();
  const isCorrect = selectedOption === question.correctOption;

  const nextRecord: StudentQuestionRecord = {
    id: docId,
    questionId: question.id,
    studentId,
    assignedBy: existingRecord?.assignedBy ?? 'pratica',
    selectedOption,
    isCorrect,
    answeredAt: nowIso,
    createdAt: existingRecord?.createdAt ?? nowIso,
  };

  if (!isFirebaseConfigured || !db) {
    const all = readDemoStudentQuestions();
    const idx = all.findIndex((r) => r.id === docId);
    if (idx >= 0) {
      all[idx] = nextRecord;
    } else {
      all.unshift(nextRecord);
    }
    writeDemoStudentQuestions(all);
    return { ok: true, record: nextRecord };
  }

  try {
    const ref = doc(db, FIRESTORE_COLLECTIONS.studentQuestions, docId);
    if (existingRecord) {
      await updateDoc(ref, {
        selectedOption,
        isCorrect,
        answeredAt: nowIso,
      });
    } else {
      await setDoc(ref, nextRecord);
    }
    emitStudentQuestionsUpdated();
    return { ok: true, record: nextRecord };
  } catch (err: unknown) {
    console.error('[questionBankService] Falha ao salvar resposta do aluno:', err);
    return {
      ok: false,
      error: translateFirebaseError(err, 'Não foi possível salvar sua resposta.'),
    };
  }
}

/**
 * Busca todas as respostas e atribuições de alunos em `student_questions`
 * para acompanhamento e edição pelo professor.
 */
export async function fetchAllStudentQuestionRecords(
  studentIdFilter?: string
): Promise<{ records: StudentQuestionRecord[]; error?: string }> {
  const sortRecords = (list: StudentQuestionRecord[]) =>
    [...list].sort((a, b) =>
      (b.answeredAt ?? b.createdAt ?? '').localeCompare(a.answeredAt ?? a.createdAt ?? '')
    );

  if (!isFirebaseConfigured || !db) {
    const all = readDemoStudentQuestions();
    const filtered =
      studentIdFilter && studentIdFilter !== 'all'
        ? all.filter((r) => r.studentId === studentIdFilter)
        : all;
    return { records: sortRecords(filtered) };
  }

  try {
    const colRef = collection(db, FIRESTORE_COLLECTIONS.studentQuestions);
    const q =
      studentIdFilter && studentIdFilter !== 'all'
        ? query(colRef, where('studentId', '==', studentIdFilter), limit(300))
        : query(colRef, limit(300));
    const snap = await getDocs(q);
    const records = snap.docs.map(
      (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as StudentQuestionRecord
    );
    return { records: sortRecords(records) };
  } catch (err: unknown) {
    console.error('[questionBankService] Erro ao listar respostas dos alunos:', err);
    return {
      records: [],
      error: translateFirebaseError(err, 'Não foi possível carregar as respostas dos alunos.'),
    };
  }
}

/**
 * Permite ao professor editar a alternativa marcada, alterar acerto/erro ou
 * voltar a questão para pendente (para o aluno refazer).
 */
export async function adminUpdateStudentQuestionRecord(params: {
  recordId: string;
  selectedOption: QuestionOptionLetter | null;
  isCorrect: boolean | null;
  resetToPending?: boolean;
}): Promise<{ ok: true; record: Partial<StudentQuestionRecord> } | { ok: false; error: string }> {
  const { recordId, selectedOption, isCorrect, resetToPending } = params;
  if (!recordId) return { ok: false, error: 'Registro inválido.' };

  const patch: Partial<StudentQuestionRecord> = resetToPending
    ? {
        selectedOption: null,
        isCorrect: null,
        answeredAt: null,
      }
    : {
        selectedOption,
        isCorrect,
        answeredAt: new Date().toISOString(),
      };

  if (!isFirebaseConfigured || !db) {
    const all = readDemoStudentQuestions();
    const idx = all.findIndex((r) => r.id === recordId);
    if (idx < 0) {
      return { ok: false, error: 'Registro de resposta não encontrado.' };
    }
    const updated: StudentQuestionRecord = { ...all[idx], ...patch };
    all[idx] = updated;
    writeDemoStudentQuestions(all);
    return { ok: true, record: updated };
  }

  try {
    await updateDoc(doc(db, FIRESTORE_COLLECTIONS.studentQuestions, recordId), patch);
    emitStudentQuestionsUpdated();
    return { ok: true, record: patch };
  } catch (err: unknown) {
    console.error('[questionBankService] Falha ao atualizar resposta do aluno:', err);
    return {
      ok: false,
      error: translateFirebaseError(err, 'Não foi possível atualizar a resposta do aluno.'),
    };
  }
}

/**
 * Remove completamente um registro de resposta de aluno (`student_questions`),
 * atualizando imediatamente os indicadores do aluno.
 */
export async function adminDeleteStudentQuestionRecord(
  recordId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!recordId) return { ok: false, error: 'Registro inválido.' };

  if (!isFirebaseConfigured || !db) {
    const remaining = readDemoStudentQuestions().filter((r) => r.id !== recordId);
    writeDemoStudentQuestions(remaining);
    return { ok: true };
  }

  try {
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.studentQuestions, recordId));
    emitStudentQuestionsUpdated();
    return { ok: true };
  } catch (err: unknown) {
    console.error('[questionBankService] Falha ao remover resposta do aluno:', err);
    return {
      ok: false,
      error: translateFirebaseError(err, 'Não foi possível remover o registro do aluno.'),
    };
  }
}

/**
 * Carrega as respostas de teste privadas do professor (`professor_question_attempts`),
 * estritamente isoladas das métricas e relatórios dos alunos.
 */
export async function fetchProfessorQuestionAttempts(
  professorUid: string
): Promise<{ attempts: ProfessorQuestionAttempt[]; error?: string }> {
  const cleanUid = professorUid.trim();
  if (!cleanUid) return { attempts: [] };

  if (!isFirebaseConfigured || !db) {
    const list = readDemoProfessorAttempts()
      .filter((a) => a.professorUid === cleanUid)
      .sort((a, b) => (b.updatedAt || b.answeredAt).localeCompare(a.updatedAt || a.answeredAt));
    return { attempts: list };
  }

  try {
    const colRef = collection(db, FIRESTORE_COLLECTIONS.professorQuestionAttempts);
    const snap = await getDocs(query(colRef, where('professorUid', '==', cleanUid), limit(500)));
    const attempts = snap.docs
      .map(
        (d) =>
          ({ ...(d.data() as Record<string, unknown>), id: d.id }) as ProfessorQuestionAttempt
      )
      .sort((a, b) => (b.updatedAt || b.answeredAt).localeCompare(a.updatedAt || a.answeredAt));
    return { attempts };
  } catch (err: unknown) {
    console.error('[questionBankService] Falha ao carregar respostas do professor:', err);
    return {
      attempts: [],
      error: translateFirebaseError(err, 'Não foi possível carregar suas respostas de teste.'),
    };
  }
}

/**
 * Salva ou atualiza a resposta de teste do professor em `professor_question_attempts`
 * com ID determinístico `{professorUid}_{questionId}`.
 */
export async function saveProfessorQuestionAttempt(params: {
  professorUid: string;
  question: QuestionBankItem;
  selectedOption: QuestionOptionLetter;
  existingAttempt?: ProfessorQuestionAttempt | null;
}): Promise<{ ok: true; attempt: ProfessorQuestionAttempt } | { ok: false; error: string }> {
  const { professorUid, question, selectedOption, existingAttempt } = params;
  const cleanUid = professorUid.trim();
  if (!cleanUid) {
    return { ok: false, error: 'Sessão do professor não identificada.' };
  }

  const docId = buildProfessorAttemptDocId(cleanUid, question.id);
  const nowIso = new Date().toISOString();
  const attempt: ProfessorQuestionAttempt = {
    id: docId,
    professorUid: cleanUid,
    questionId: question.id,
    selectedOption,
    correctOption: question.correctOption,
    isCorrect: selectedOption === question.correctOption,
    answeredAt: existingAttempt?.answeredAt || nowIso,
    updatedAt: nowIso,
  };

  if (!isFirebaseConfigured || !db) {
    const all = readDemoProfessorAttempts();
    const idx = all.findIndex((a) => a.id === docId);
    if (idx >= 0) {
      all[idx] = attempt;
    } else {
      all.unshift(attempt);
    }
    writeDemoProfessorAttempts(all);
    return { ok: true, attempt };
  }

  try {
    await setDoc(doc(db, FIRESTORE_COLLECTIONS.professorQuestionAttempts, docId), attempt);
    return { ok: true, attempt };
  } catch (err: unknown) {
    console.error('[questionBankService] Falha ao salvar resposta do professor:', err);
    return {
      ok: false,
      error: translateFirebaseError(err, 'Não foi possível salvar sua resposta.'),
    };
  }
}

/**
 * Remove uma única resposta de teste do professor (`professor_question_attempts`).
 */
export async function deleteProfessorQuestionAttempt(
  attemptId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!attemptId) return { ok: false, error: 'Registro inválido.' };

  if (!isFirebaseConfigured || !db) {
    const remaining = readDemoProfessorAttempts().filter((a) => a.id !== attemptId);
    writeDemoProfessorAttempts(remaining);
    return { ok: true };
  }

  try {
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.professorQuestionAttempts, attemptId));
    return { ok: true };
  } catch (err: unknown) {
    console.error('[questionBankService] Falha ao remover resposta do professor:', err);
    return {
      ok: false,
      error: translateFirebaseError(err, 'Não foi possível remover sua resposta.'),
    };
  }
}

/**
 * Limpa todas as respostas de teste do professor (`professor_question_attempts`).
 */
export async function clearAllProfessorQuestionAttempts(
  professorUid: string
): Promise<{ ok: boolean; deletedCount: number; error?: string }> {
  const cleanUid = professorUid.trim();
  if (!cleanUid) return { ok: false, deletedCount: 0, error: 'Sessão inválida.' };

  if (!isFirebaseConfigured || !db) {
    const all = readDemoProfessorAttempts();
    const remaining = all.filter((a) => a.professorUid !== cleanUid);
    const deletedCount = all.length - remaining.length;
    writeDemoProfessorAttempts(remaining);
    return { ok: true, deletedCount };
  }

  try {
    const firestore = db;
    const colRef = collection(firestore, FIRESTORE_COLLECTIONS.professorQuestionAttempts);
    const snap = await getDocs(query(colRef, where('professorUid', '==', cleanUid), limit(500)));
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const slice = docs.slice(i, i + 400);
      const batch = writeBatch(firestore);
      for (const d of slice) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
    return { ok: true, deletedCount: docs.length };
  } catch (err: unknown) {
    console.error('[questionBankService] Falha ao limpar testes do professor:', err);
    return {
      ok: false,
      deletedCount: 0,
      error: translateFirebaseError(err, 'Não foi possível limpar suas respostas de teste.'),
    };
  }
}

/**
 * Chama POST /api/generate-questions (mode: "ia_enem") enviando SOMENTE dados pedagógicos
 * (área, disciplina, assunto, dificuldade, quantidade e até 25 resumos existentes).
 */
export async function callGenerateAiQuestionsApi(params: {
  area: QuestionBankArea;
  subject: string;
  topic: string;
  difficulty: QuestionBankDifficulty;
  quantity: number;
  existingSummaries: string[];
  existingFingerprints: string[];
}): Promise<
  | { ok: true; questions: QuestionBankItem[]; modelUsed?: string }
  | { ok: false; error: string }
> {
  if (!isFirebaseConfigured || !auth?.currentUser) {
    return {
      ok: false,
      error: 'Faça login com uma conta ativa para gerar novas questões.',
    };
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 35_000);

  try {
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/generate-questions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        mode: 'ia_enem',
        area: params.area,
        subject: params.subject,
        topic: params.topic,
        difficulty: params.difficulty,
        quantity: params.quantity,
        existingSummaries: params.existingSummaries.slice(0, 25),
        existingFingerprints: params.existingFingerprints.slice(0, 60),
      }),
    });

    const raw = await res.text();
    let data: {
      ok?: boolean;
      questions?: QuestionBankItem[];
      modelUsed?: string;
      error?: string;
    } = {};

    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object') {
        data = parsed as typeof data;
      }
    } catch {
      if (res.status === 504 || /timeout|gateway|504/i.test(raw)) {
        return {
          ok: false,
          error: 'Tempo limite excedido, tente gerar 2 ou 3 questões por vez.',
        };
      }
      return {
        ok: false,
        error: `Não foi possível interpretar a resposta (HTTP ${res.status}). Tente novamente.`,
      };
    }

    if (res.status === 504) {
      return {
        ok: false,
        error: 'Tempo limite excedido, tente gerar 2 ou 3 questões por vez.',
      };
    }

    if (!res.ok || !Array.isArray(data.questions)) {
      return {
        ok: false,
        error: data.error || `Falha ao gerar questões (HTTP ${res.status}).`,
      };
    }

    return {
      ok: true,
      questions: data.questions,
      modelUsed: data.modelUsed,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error: 'Tempo limite excedido, tente gerar 2 ou 3 questões por vez.',
      };
    }
    return {
      ok: false,
      error: 'Erro de conexão ao gerar as questões. Tente novamente em instantes.',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * Chama POST /api/generate-questions (mode: "enem_oficial") em lotes sequenciais de 50
 * (offset 1, 51, 101, 151) evitando CORS e estourar timeout serverless.
 */
export async function callFetchEnemOfficialBatchApi(params: {
  year: number;
  limit?: number;
  offset?: number;
  signal?: AbortSignal;
}): Promise<
  | {
      ok: true;
      questions: QuestionBankItem[];
      metadata: {
        limit: number;
        offset: number;
        total: number;
        hasMore: boolean;
        nextOffset: number;
      };
    }
  | { ok: false; error: string; aborted?: boolean }
> {
  if (!isFirebaseConfigured || !auth?.currentUser) {
    return {
      ok: false,
      error:
        'A importação da prova oficial ENEM requer sessão Firebase ativa com a rota /api/generate-questions na Vercel.',
    };
  }

  try {
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/generate-questions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      signal: params.signal,
      body: JSON.stringify({
        mode: 'enem_oficial',
        year: params.year,
        limit: params.limit ?? 50,
        offset: params.offset ?? 1,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      questions?: QuestionBankItem[];
      metadata?: {
        limit: number;
        offset: number;
        total: number;
        hasMore: boolean;
        nextOffset: number;
      };
      error?: string;
    };

    if (!res.ok || !Array.isArray(data.questions) || !data.metadata) {
      return {
        ok: false,
        error: data.error || `Falha ao importar lote do ENEM ${params.year}.`,
      };
    }

    return {
      ok: true,
      questions: data.questions,
      metadata: data.metadata,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Importação cancelada pelo usuário.', aborted: true };
    }
    return {
      ok: false,
      error: 'Erro de rede ao comunicar com /api/generate-questions na Vercel.',
    };
  }
}
