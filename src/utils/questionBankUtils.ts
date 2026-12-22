import type {
  ProfessorQuestionAttempt,
  QuestionBankArea,
  QuestionBankDifficulty,
  QuestionBankItem,
  QuestionBankSource,
  QuestionLog,
  QuestionOptionLetter,
  StudentQuestionRecord,
} from '../types/academic';

export const QUESTION_BANK_AREAS: readonly QuestionBankArea[] = [
  'Linguagens',
  'Humanas',
  'Natureza',
  'Matemática',
] as const;

export const QUESTION_BANK_DIFFICULTIES: readonly QuestionBankDifficulty[] = [
  'Fácil',
  'Média',
  'Difícil',
] as const;

export const QUESTION_OPTION_LETTERS: readonly QuestionOptionLetter[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
] as const;

export const ENEM_OFFICIAL_YEARS: readonly number[] = [
  2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015, 2014, 2013, 2012, 2011, 2010, 2009,
] as const;

export const AREA_SUBJECT_SUGGESTIONS: Record<QuestionBankArea, string[]> = {
  Linguagens: [
    'Língua Portuguesa',
    'Literatura',
    'Interpretação de Textos',
    'Artes',
    'Educação Física',
    'Inglês',
    'Espanhol',
  ],
  Humanas: ['História', 'Geografia', 'Filosofia', 'Sociologia'],
  Natureza: ['Biologia', 'Física', 'Química'],
  Matemática: ['Matemática'],
};

export interface QuestionBankFilters {
  area?: QuestionBankArea | 'all';
  subject?: string;
  examYear?: number | 'all';
  source?: QuestionBankSource | 'all';
  search?: string;
}

/**
 * Normaliza o enunciado para geração determinística da assinatura SHA-256 anti-duplicação:
 * minúsculas, sem acentos (NFD), sem pontuação e sem espaços extras.
 */
export function normalizeStatementForFingerprint(statement: string): string {
  return statement
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Gera a assinatura SHA-256 (primeiros 24 caracteres hex) no navegador via Web Crypto API.
 * Em ambientes sem `crypto.subtle`, usa fallback determinístico compatível.
 */
export async function computeQuestionFingerprintClient(statement: string): Promise<string> {
  const normalized = normalizeStatementForFingerprint(statement);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(normalized);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    return hex.slice(0, 24);
  }
  // Fallback determinístico FNV-1a estendido (24 chars hex) apenas se Web Crypto indisponível
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (c * 31), 0xc2b2ae35) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0')
  ).slice(0, 24);
}

/**
 * Monta o ID determinístico do documento em `student_questions`, impedindo
 * duplicação da mesma questão para o mesmo aluno.
 */
export function buildStudentQuestionDocId(studentId: string, questionId: string): string {
  const safeStudent = studentId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  const safeQuestion = questionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return `${safeStudent}__${safeQuestion}`;
}

/**
 * Monta o ID determinístico do documento em `professor_question_attempts`
 * no padrão `{professorUid}_{questionId}`, isolando as respostas do professor.
 */
export function buildProfessorAttemptDocId(professorUid: string, questionId: string): string {
  const safeUid = professorUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) || 'professor';
  const safeQuestion = questionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return `${safeUid}_${safeQuestion}`;
}

/**
 * Valida se uma URL de imagem externa usa protocolo seguro (`https:` ou `http:`).
 */
export function isSafeHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 1500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Remove sintaxe Markdown de imagem `![...](url)` do texto-base para evitar exibir links brutos
 * quando as imagens já estão renderizadas na galeria da questão.
 */
export function cleanContextMarkdownImages(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Gera resumo curto (sem dados pessoais) de uma questão existente para enviar ao Gemini
 * como lista de exclusão anti-repetição (máximo 25 itens).
 */
export function buildExistingQuestionSummary(q: Pick<QuestionBankItem, 'topic' | 'statement'>): string {
  const topicPart = q.topic ? `[${q.topic.trim().slice(0, 40)}] ` : '';
  const stmtPart = q.statement.replace(/\s+/g, ' ').trim().slice(0, 110);
  return `${topicPart}${stmtPart}`.trim();
}

/**
 * Aplica filtros de busca e metadados sobre uma lista de questões do Banco Geral.
 */
export function filterQuestionBankItems(
  items: QuestionBankItem[],
  filters: QuestionBankFilters
): QuestionBankItem[] {
  const searchNorm = (filters.search ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  const subjectNorm = (filters.subject ?? '').trim().toLowerCase();

  return items.filter((item) => {
    if (filters.area && filters.area !== 'all' && item.area !== filters.area) {
      return false;
    }
    if (subjectNorm && subjectNorm !== 'all' && item.subject.toLowerCase() !== subjectNorm) {
      return false;
    }
    if (
      filters.examYear &&
      filters.examYear !== 'all' &&
      item.examYear !== filters.examYear
    ) {
      return false;
    }
    if (filters.source && filters.source !== 'all' && item.source !== filters.source) {
      return false;
    }
    if (searchNorm) {
      const optionsText = item.options.map((o) => o.text).join(' ');
      const haystack = `${item.topic} ${item.subject} ${item.area} ${item.statement} ${item.contextText} ${optionsText} ${item.examYear ?? ''}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!haystack.includes(searchNorm)) {
        return false;
      }
    }
    return true;
  });
}

export interface StudentFeedItem {
  question: QuestionBankItem;
  record: StudentQuestionRecord | null;
  isAssignedByProfessor: boolean;
}

/**
 * Monta as duas listas do Portal do Aluno garantindo ZERO questões já respondidas
 * na aba "Para Responder":
 * - `toAnswer`: questões atribuídas pelo professor (pendentes) primeiro, seguidas por
 *   questões inéditas do Banco Geral que este aluno ainda não respondeu.
 * - `answered`: questões já respondidas ordenadas da mais recente para a mais antiga.
 */
export function buildStudentQuestionFeeds(
  bankItems: QuestionBankItem[],
  studentRecords: StudentQuestionRecord[]
): {
  toAnswer: StudentFeedItem[];
  answered: Array<{ question: QuestionBankItem; record: StudentQuestionRecord }>;
} {
  const bankById = new Map<string, QuestionBankItem>();
  for (const item of bankItems) {
    bankById.set(item.id, item);
  }

  const recordByQuestionId = new Map<string, StudentQuestionRecord>();
  for (const rec of studentRecords) {
    const existing = recordByQuestionId.get(rec.questionId);
    // Prioriza registro já respondido ou mais recente
    if (!existing || (rec.selectedOption !== null && existing.selectedOption === null)) {
      recordByQuestionId.set(rec.questionId, rec);
    }
  }

  const answeredIds = new Set<string>();
  const answered: Array<{ question: QuestionBankItem; record: StudentQuestionRecord }> = [];
  const pendingAssigned: StudentFeedItem[] = [];
  const addedToAnswer = new Set<string>();

  for (const rec of recordByQuestionId.values()) {
    const q = bankById.get(rec.questionId);
    if (!q) continue;

    if (rec.selectedOption !== null) {
      answeredIds.add(rec.questionId);
      answered.push({ question: q, record: rec });
    } else if (rec.assignedBy === 'professor') {
      pendingAssigned.push({
        question: q,
        record: rec,
        isAssignedByProfessor: true,
      });
      addedToAnswer.add(rec.questionId);
    }
  }

  pendingAssigned.sort((a, b) =>
    (b.record?.createdAt ?? '').localeCompare(a.record?.createdAt ?? '')
  );

  const unseenPractice: StudentFeedItem[] = [];
  for (const q of bankItems) {
    if (answeredIds.has(q.id) || addedToAnswer.has(q.id)) continue;
    const rec = recordByQuestionId.get(q.id) ?? null;
    unseenPractice.push({
      question: q,
      record: rec,
      isAssignedByProfessor: false,
    });
    addedToAnswer.add(q.id);
  }

  answered.sort((a, b) =>
    (b.record.answeredAt ?? b.record.createdAt).localeCompare(
      a.record.answeredAt ?? a.record.createdAt
    )
  );

  return {
    toAnswer: [...pendingAssigned, ...unseenPractice],
    answered,
  };
}

/**
 * Calcula estatísticas de desempenho do aluno nas questões respondidas.
 */
export function computeStudentQuestionStats(records: StudentQuestionRecord[]): {
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  accuracyPct: number;
  pendingAssignedCount: number;
} {
  let answeredCount = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let pendingAssignedCount = 0;

  for (const rec of records) {
    if (rec.selectedOption !== null) {
      answeredCount++;
      if (rec.isCorrect) correctCount++;
      else wrongCount++;
    } else if (rec.assignedBy === 'professor') {
      pendingAssignedCount++;
    }
  }

  const accuracyPct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
  return { answeredCount, correctCount, wrongCount, accuracyPct, pendingAssignedCount };
}

/**
 * Calcula estatísticas privadas das respostas de teste do professor
 * (totalmente isoladas das métricas dos alunos e relatórios individuais).
 */
export function computeProfessorAttemptStats(attempts: ProfessorQuestionAttempt[]): {
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  accuracyPct: number;
} {
  let answeredCount = 0;
  let correctCount = 0;
  let wrongCount = 0;

  for (const item of attempts) {
    answeredCount++;
    if (item.isCorrect) correctCount++;
    else wrongCount++;
  }

  const accuracyPct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
  return { answeredCount, correctCount, wrongCount, accuracyPct };
}

export type StudentAnswerEditStatus = 'correct' | 'wrong' | 'pending';

/**
 * Resolve de forma consistente alternativa marcada e status de acerto/erro/pendente
 * ao editar uma resposta de aluno pelo painel do professor.
 */
export function resolveEditedStudentAnswer(params: {
  statusMode: StudentAnswerEditStatus;
  selectedOption: QuestionOptionLetter;
  correctOption: QuestionOptionLetter;
}): {
  selectedOption: QuestionOptionLetter | null;
  isCorrect: boolean | null;
  resetToPending: boolean;
} {
  const { statusMode, selectedOption, correctOption } = params;
  if (statusMode === 'pending') {
    return {
      selectedOption: null,
      isCorrect: null,
      resetToPending: true,
    };
  }
  if (statusMode === 'correct') {
    return {
      selectedOption: correctOption,
      isCorrect: true,
      resetToPending: false,
    };
  }
  const wrongOption: QuestionOptionLetter =
    selectedOption !== correctOption
      ? selectedOption
      : QUESTION_OPTION_LETTERS.find((letter) => letter !== correctOption) ?? 'A';
  return {
    selectedOption: wrongOption,
    isCorrect: false,
    resetToPending: false,
  };
}

/**
 * Combina lotes manuais (`QuestionLog`) com respostas reais do aluno no Banco de Questões
 * (`student_questions`), respeitando filtro opcional de mês (`YYYY-MM` ou `'all'`).
 * NUNCA inclui tentativas de teste do professor (`professor_question_attempts`).
 */
export function computeCombinedStudentQuestionMetrics(params: {
  manualLogs: QuestionLog[];
  studentQuestionRecords: StudentQuestionRecord[];
  studentIds: Array<string | undefined | null>;
  monthPrefix?: string;
}): {
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  accuracyPct: number | null;
  bankAnsweredCount: number;
  bankCorrectCount: number;
} {
  const allowedIds = new Set(params.studentIds.filter((id): id is string => Boolean(id)));
  const monthPrefix = params.monthPrefix && params.monthPrefix !== 'all' ? params.monthPrefix : null;

  const matchesMonth = (iso: string | null | undefined) => {
    if (!monthPrefix) return true;
    if (!iso) return false;
    return iso.startsWith(monthPrefix);
  };

  let manualTotal = 0;
  let manualCorrect = 0;
  for (const log of params.manualLogs) {
    if (!allowedIds.has(log.studentId)) continue;
    if (!matchesMonth(log.logDate)) continue;
    manualTotal += Math.max(0, log.totalQuestions);
    manualCorrect += Math.max(0, Math.min(log.totalQuestions, log.correctAnswers));
  }

  let bankAnsweredCount = 0;
  let bankCorrectCount = 0;
  for (const rec of params.studentQuestionRecords) {
    if (!allowedIds.has(rec.studentId)) continue;
    if (rec.selectedOption === null) continue;
    if (!matchesMonth(rec.answeredAt ?? rec.createdAt)) continue;
    bankAnsweredCount++;
    if (rec.isCorrect) bankCorrectCount++;
  }

  const totalQuestions = manualTotal + bankAnsweredCount;
  const correctAnswers = manualCorrect + bankCorrectCount;
  const wrongAnswers = Math.max(0, totalQuestions - correctAnswers);
  const accuracyPct =
    totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 100) : null;

  return {
    totalQuestions,
    correctAnswers,
    wrongAnswers,
    accuracyPct,
    bankAnsweredCount,
    bankCorrectCount,
  };
}

/**
 * Questões iniciais de demonstração (usadas SOMENTE quando Firebase não está configurado
 * no ambiente local, mantendo o módulo 100% interativo e testável offline).
 */
export const DEMO_QUESTION_BANK_SEED: QuestionBankItem[] = [
  {
    id: 'enem-2023-136',
    source: 'enem_oficial',
    examYear: 2023,
    area: 'Matemática',
    subject: 'Matemática',
    topic: 'Porcentagem e Razão Proporcional',
    difficulty: 'Média',
    contextText:
      'Uma escola organizou uma campanha de reciclagem de papel durante dois bimestres consecutivos. No primeiro bimestre, foram arrecadados 400 kg de papel. No segundo bimestre, a meta era ampliar a arrecadação em 25% em relação ao primeiro bimestre, sendo que 60% do total do segundo bimestre veio das turmas do Ensino Médio.',
    files: [],
    statement:
      'Quantos quilogramas de papel foram arrecadados pelas turmas do Ensino Médio no segundo bimestre?',
    options: [
      { letter: 'A', text: '240 kg' },
      { letter: 'B', text: '280 kg' },
      { letter: 'C', text: '300 kg' },
      { letter: 'D', text: '320 kg' },
      { letter: 'E', text: '350 kg' },
    ],
    correctOption: 'C',
    explanation:
      'Passo 1: O aumento de 25% sobre 400 kg resulta em 400 × 1,25 = 500 kg no segundo bimestre.\nPasso 2: 60% de 500 kg equivale a 0,60 × 500 = 300 kg. Portanto, a alternativa correta é a C.',
    fingerprint: 'enem-2023-136',
    createdAt: '2026-05-10T10:00:00.000Z',
    createdBy: 'enem_oficial',
  },
  {
    id: 'enem-2023-92',
    source: 'enem_oficial',
    examYear: 2023,
    area: 'Natureza',
    subject: 'Biologia',
    topic: 'Ecologia e Cadeias Alimentares',
    difficulty: 'Fácil',
    contextText:
      'Em um ecossistema aquático contaminado por metais pesados não biodegradáveis, pesquisadores monitoraram a concentração da substância em diferentes níveis tróficos: fitoplâncton, zooplâncton, peixes herbívoros e aves piscívoras.',
    files: [],
    statement:
      'O fenômeno ecológico responsável pela maior concentração desses metais nos tecidos das aves piscívoras denomina-se',
    options: [
      { letter: 'A', text: 'eutrofização artificial.' },
      { letter: 'B', text: 'magnificação trófica.' },
      { letter: 'C', text: 'sucessão ecológica primária.' },
      { letter: 'D', text: 'fixação biológica de nitrogênio.' },
      { letter: 'E', text: 'inversão térmica aquática.' },
    ],
    correctOption: 'B',
    explanation:
      'Substâncias não biodegradáveis acumulam-se nos tecidos dos organismos e têm sua concentração ampliada a cada nível trófico da cadeia alimentar — processo conhecido como magnificação trófica (ou biomagnificação). Alternativa B.',
    fingerprint: 'enem-2023-92',
    createdAt: '2026-05-10T09:50:00.000Z',
    createdBy: 'enem_oficial',
  },
  {
    id: 'a1b2c3d4e5f60718293a4b5c',
    source: 'ia_enem',
    area: 'Natureza',
    subject: 'Física',
    topic: 'Eletrodinâmica — Associação de Resistores',
    difficulty: 'Difícil',
    contextText:
      'Para aquecer água de forma econômica em um laboratório escolar, um estudante dispõe de dois resistores ôhmicos idênticos de resistência R = 20 Ω cada, alimentados por uma fonte ideal de tensão constante igual a 120 V.',
    files: [],
    statement:
      'Ao associar esses dois resistores em paralelo, em vez de associá-los em série, a potência elétrica total dissipada pelo sistema será',
    options: [
      { letter: 'A', text: 'reduzida à metade.' },
      { letter: 'B', text: 'mantida inalterada.' },
      { letter: 'C', text: 'duplicada.' },
      { letter: 'D', text: 'triplicada.' },
      { letter: 'E', text: 'quadruplicada.' },
    ],
    correctOption: 'E',
    explanation:
      'Em série: Req = 2R = 40 Ω, logo Ps = U² / (2R).\nEm paralelo: Req = R/2 = 10 Ω, logo Pp = U² / (R/2) = 2U² / R.\nComparando Pp / Ps = (2U²/R) / (U²/2R) = 4. A potência total é quadruplicada (alternativa E).',
    fingerprint: 'a1b2c3d4e5f60718293a4b5c',
    createdAt: '2026-05-12T14:30:00.000Z',
    createdBy: 'admin',
  },
  {
    id: 'enem-2022-48',
    source: 'enem_oficial',
    examYear: 2022,
    area: 'Humanas',
    subject: 'História',
    topic: 'Brasil República e Urbanização',
    difficulty: 'Média',
    contextText:
      'Na virada do século XIX para o século XX, reformas urbanas realizadas no Rio de Janeiro buscaram adequar a capital federal aos padrões higienistas europeus, promovendo o alargamento de avenidas e a demolição de cortiços na região central.',
    files: [],
    statement:
      'Uma consequência social direta desse processo de modernização urbana foi',
    options: [
      { letter: 'A', text: 'a ampliação da participação popular nas decisões municipais.' },
      { letter: 'B', text: 'o deslocamento das camadas populares para morros e subúrbios.' },
      { letter: 'C', text: 'a estatização imediata das indústrias têxteis fluminenses.' },
      { letter: 'D', text: 'o fim definitivo das epidemias rurais no interior do país.' },
      { letter: 'E', text: 'a distribuição gratuita de lotes no centro comercial.' },
    ],
    correctOption: 'B',
    explanation:
      'A política conhecida como "Bota-Abaixo" (Reforma Pereira Passos) removeu habitações populares do centro sem oferecer moradia acessível, intensificando a ocupação dos morros e da periferia urbana. Alternativa B.',
    fingerprint: 'enem-2022-48',
    createdAt: '2026-05-09T11:20:00.000Z',
    createdBy: 'enem_oficial',
  },
  {
    id: '9f8e7d6c5b4a3210fedcba98',
    source: 'ia_enem',
    area: 'Linguagens',
    subject: 'Língua Portuguesa',
    topic: 'Funções da Linguagem e Intertextualidade',
    difficulty: 'Fácil',
    contextText:
      'Em uma campanha institucional de incentivo à leitura em bibliotecas públicas, lia-se o seguinte cartaz: "Abra um livro hoje e descubra mundos que cabem na palma da sua mão. Visite a biblioteca do seu bairro!"',
    files: [],
    statement:
      'No texto da campanha, predomina a função da linguagem conativa (apelativa), evidenciada principalmente pelo uso de',
    options: [
      { letter: 'A', text: 'verbos no modo imperativo voltados diretamente ao interlocutor.' },
      { letter: 'B', text: 'termos técnicos exclusivos da área editorial.' },
      { letter: 'C', text: 'relatos autobiográficos em primeira pessoa do singular.' },
      { letter: 'D', text: 'definições metalinguísticas sobre a estrutura dos livros.' },
      { letter: 'E', text: 'expressões que testam apenas o funcionamento do canal físico.' },
    ],
    correctOption: 'A',
    explanation:
      'A função conativa (ou apelativa) centra-se no receptor com o objetivo de convencê-lo ou orientar uma ação, marcada por verbos no imperativo ("Abra", "descubra", "Visite") e pronomes de tratamento/posse ("sua", "seu"). Alternativa A.',
    fingerprint: '9f8e7d6c5b4a3210fedcba98',
    createdAt: '2026-05-11T16:15:00.000Z',
    createdBy: 'admin',
  },
];

/**
 * Registros iniciais de respostas de alunos para o Modo Demonstração (offline/local),
 * permitindo testar imediatamente a aba "Respostas dos Alunos", edição e remoção.
 */
export const DEMO_STUDENT_QUESTIONS_SEED: StudentQuestionRecord[] = [
  {
    id: buildStudentQuestionDocId('demo-student-1', 'enem-2023-136'),
    questionId: 'enem-2023-136',
    studentId: 'demo-student-1',
    assignedBy: 'professor',
    selectedOption: 'C',
    isCorrect: true,
    answeredAt: '2027-05-14T15:20:00.000Z',
    createdAt: '2027-05-13T10:00:00.000Z',
  },
  {
    id: buildStudentQuestionDocId('demo-student-1', 'a1b2c3d4e5f60718293a4b5c'),
    questionId: 'a1b2c3d4e5f60718293a4b5c',
    studentId: 'demo-student-1',
    assignedBy: 'professor',
    selectedOption: 'C',
    isCorrect: false,
    answeredAt: '2027-05-15T18:05:00.000Z',
    createdAt: '2027-05-14T11:30:00.000Z',
  },
  {
    id: buildStudentQuestionDocId('demo-student-2', 'enem-2023-92'),
    questionId: 'enem-2023-92',
    studentId: 'demo-student-2',
    assignedBy: 'pratica',
    selectedOption: 'B',
    isCorrect: true,
    answeredAt: '2027-05-16T14:40:00.000Z',
    createdAt: '2027-05-16T14:35:00.000Z',
  },
  {
    id: buildStudentQuestionDocId('demo-student-2', 'enem-2022-48'),
    questionId: 'enem-2022-48',
    studentId: 'demo-student-2',
    assignedBy: 'professor',
    selectedOption: null,
    isCorrect: null,
    answeredAt: null,
    createdAt: '2027-05-17T09:15:00.000Z',
  },
];

export interface QuestionAreaBreakdownRow {
  area: QuestionBankArea;
  acertos: number;
  erros: number;
  total: number;
  accuracyPct: number;
}

export interface QuestionAreaBreakdownSummary {
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  accuracyPct: number;
  rows: QuestionAreaBreakdownRow[];
}

function resolveQuestionArea(
  questionId: string,
  questionsById:
    | Map<string, Pick<QuestionBankItem, 'area'>>
    | Record<string, Pick<QuestionBankItem, 'area'>>
): QuestionBankArea | null {
  const item =
    questionsById instanceof Map ? questionsById.get(questionId) : questionsById[questionId];
  if (!item) return null;
  return QUESTION_BANK_AREAS.includes(item.area) ? item.area : null;
}

function finalizeAreaBreakdown(
  countsByArea: Record<QuestionBankArea, { acertos: number; erros: number }>,
  answeredCount: number,
  correctCount: number
): QuestionAreaBreakdownSummary {
  const wrongCount = Math.max(0, answeredCount - correctCount);
  const accuracyPct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

  const rows: QuestionAreaBreakdownRow[] = QUESTION_BANK_AREAS.map((area) => {
    const { acertos, erros } = countsByArea[area];
    const total = acertos + erros;
    return {
      area,
      acertos,
      erros,
      total,
      accuracyPct: total > 0 ? Math.round((acertos / total) * 100) : 0,
    };
  });

  return {
    answeredCount,
    correctCount,
    wrongCount,
    accuracyPct,
    rows,
  };
}

/**
 * Agrega acertos e erros EXCLUSIVAMENTE de respostas dos alunos (`student_questions`)
 * por Área do ENEM, respeitando filtro opcional de aluno(s) e ignorando pendentes.
 */
export function buildStudentQuestionsAreaBreakdown(params: {
  records: StudentQuestionRecord[];
  questionsById:
    | Map<string, Pick<QuestionBankItem, 'area'>>
    | Record<string, Pick<QuestionBankItem, 'area'>>;
  allowedStudentIds?: Array<string | null | undefined> | null;
}): QuestionAreaBreakdownSummary {
  const countsByArea: Record<QuestionBankArea, { acertos: number; erros: number }> = {
    Linguagens: { acertos: 0, erros: 0 },
    Humanas: { acertos: 0, erros: 0 },
    Natureza: { acertos: 0, erros: 0 },
    Matemática: { acertos: 0, erros: 0 },
  };

  const allowedSet =
    params.allowedStudentIds && params.allowedStudentIds.length > 0
      ? new Set(params.allowedStudentIds.filter((id): id is string => Boolean(id)))
      : null;

  let answeredCount = 0;
  let correctCount = 0;

  for (const record of params.records) {
    if (allowedSet && !allowedSet.has(record.studentId)) continue;
    if (record.selectedOption === null) continue;

    answeredCount += 1;
    const isHit = record.isCorrect === true;
    if (isHit) correctCount += 1;

    const area = resolveQuestionArea(record.questionId, params.questionsById);
    if (area) {
      if (isHit) {
        countsByArea[area].acertos += 1;
      } else {
        countsByArea[area].erros += 1;
      }
    }
  }

  return finalizeAreaBreakdown(countsByArea, answeredCount, correctCount);
}

/**
 * Agrega acertos e erros EXCLUSIVAMENTE das tentativas privadas do professor
 * (`professor_question_attempts`) por Área do ENEM, nunca misturando com alunos.
 */
export function buildProfessorAttemptsAreaBreakdown(params: {
  attempts: ProfessorQuestionAttempt[];
  questionsById:
    | Map<string, Pick<QuestionBankItem, 'area'>>
    | Record<string, Pick<QuestionBankItem, 'area'>>;
}): QuestionAreaBreakdownSummary {
  const countsByArea: Record<QuestionBankArea, { acertos: number; erros: number }> = {
    Linguagens: { acertos: 0, erros: 0 },
    Humanas: { acertos: 0, erros: 0 },
    Natureza: { acertos: 0, erros: 0 },
    Matemática: { acertos: 0, erros: 0 },
  };

  let answeredCount = 0;
  let correctCount = 0;

  for (const attempt of params.attempts) {
    answeredCount += 1;
    const isHit = attempt.isCorrect === true;
    if (isHit) correctCount += 1;

    const area = resolveQuestionArea(attempt.questionId, params.questionsById);
    if (area) {
      if (isHit) {
        countsByArea[area].acertos += 1;
      } else {
        countsByArea[area].erros += 1;
      }
    }
  }

  return finalizeAreaBreakdown(countsByArea, answeredCount, correctCount);
}


