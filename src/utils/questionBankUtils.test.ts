import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProfessorAttemptDocId,
  buildProfessorAttemptsAreaBreakdown,
  buildStudentQuestionDocId,
  buildStudentQuestionFeeds,
  buildStudentQuestionsAreaBreakdown,
  computeCombinedStudentQuestionMetrics,
  computeProfessorAttemptStats,
  computeQuestionFingerprintClient,
  computeStudentQuestionStats,
  DEMO_QUESTION_BANK_SEED,
  DEMO_STUDENT_QUESTIONS_SEED,
  filterQuestionBankItems,
  isSafeHttpUrl,
  normalizeStatementForFingerprint,
  resolveEditedStudentAnswer,
} from './questionBankUtils';
import type {
  ProfessorQuestionAttempt,
  QuestionLog,
  StudentQuestionRecord,
} from '../types/academic';

test('normalizeStatementForFingerprint strips accents, punctuation, casing, and extra spaces', () => {
  const a = normalizeStatementForFingerprint('  Qual é a FUNÇÃO da água, segundo o texto?! ');
  const b = normalizeStatementForFingerprint('qual e a funcao da agua segundo o texto');
  assert.equal(a, b);
  assert.equal(a, 'qual e a funcao da agua segundo o texto');
});

test('computeQuestionFingerprintClient returns 24-char deterministic hex matching equivalent statements', async () => {
  const fp1 = await computeQuestionFingerprintClient('Quantos kg de papel foram arrecadados?');
  const fp2 = await computeQuestionFingerprintClient('  quantos KG de papel foram arrecadados!! ');
  assert.equal(fp1.length, 24);
  assert.match(fp1, /^[a-f0-9]{24}$/);
  assert.equal(fp1, fp2);
});

test('buildStudentQuestionDocId creates safe deterministic composite key', () => {
  assert.equal(
    buildStudentQuestionDocId('uid_student_1', 'enem-2023-136'),
    'uid_student_1__enem-2023-136'
  );
});

test('isSafeHttpUrl allows only http/https URLs and blocks javascript/data schemes', () => {
  assert.equal(isSafeHttpUrl('https://enem.dev/2023/q1.png'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:image/png;base64,abc'), false);
  assert.equal(isSafeHttpUrl(''), false);
});

test('filterQuestionBankItems filters by area, source, year, and accent-insensitive search', () => {
  const onlyMath = filterQuestionBankItems(DEMO_QUESTION_BANK_SEED, { area: 'Matemática' });
  assert.equal(onlyMath.length, 1);
  assert.equal(onlyMath[0].id, 'enem-2023-136');

  const onlyAi = filterQuestionBankItems(DEMO_QUESTION_BANK_SEED, { source: 'ia_enem' });
  assert.equal(onlyAi.length, 2);

  const byYear = filterQuestionBankItems(DEMO_QUESTION_BANK_SEED, { examYear: 2022 });
  assert.equal(byYear.length, 1);
  assert.equal(byYear[0].id, 'enem-2022-48');

  const bySearch = filterQuestionBankItems(DEMO_QUESTION_BANK_SEED, { search: 'magnificacao' });
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].id, 'enem-2023-92');
});

test('buildStudentQuestionFeeds prioritizes professor assignments and excludes already answered questions from toAnswer', () => {
  const records: StudentQuestionRecord[] = [
    {
      id: 'st1__enem-2023-136',
      questionId: 'enem-2023-136',
      studentId: 'st1',
      assignedBy: 'pratica',
      selectedOption: 'C',
      isCorrect: true,
      answeredAt: '2026-05-14T12:00:00.000Z',
      createdAt: '2026-05-14T12:00:00.000Z',
    },
    {
      id: 'st1__enem-2022-48',
      questionId: 'enem-2022-48',
      studentId: 'st1',
      assignedBy: 'professor',
      selectedOption: null,
      isCorrect: null,
      answeredAt: null,
      createdAt: '2026-05-15T09:00:00.000Z',
    },
  ];

  const { toAnswer, answered } = buildStudentQuestionFeeds(DEMO_QUESTION_BANK_SEED, records);

  assert.equal(answered.length, 1);
  assert.equal(answered[0].question.id, 'enem-2023-136');

  // Answered question must NEVER appear in toAnswer
  assert.equal(
    toAnswer.some((item) => item.question.id === 'enem-2023-136'),
    false
  );
  // Professor-assigned pending question must appear FIRST in toAnswer
  assert.equal(toAnswer[0].question.id, 'enem-2022-48');
  assert.equal(toAnswer[0].isAssignedByProfessor, true);
  assert.equal(toAnswer.length, DEMO_QUESTION_BANK_SEED.length - 1);

  const stats = computeStudentQuestionStats(records);
  assert.equal(stats.answeredCount, 1);
  assert.equal(stats.correctCount, 1);
  assert.equal(stats.accuracyPct, 100);
  assert.equal(stats.pendingAssignedCount, 1);
});

test('buildProfessorAttemptDocId generates deterministic {professorUid}_{questionId} key', () => {
  assert.equal(
    buildProfessorAttemptDocId('profUid123', 'enem-2023-136'),
    'profUid123_enem-2023-136'
  );
  assert.equal(
    buildProfessorAttemptDocId('prof/uid@evil', 'q:99'),
    'profuidevil_q99'
  );
});

test('computeProfessorAttemptStats computes hit/miss totals and accuracy percentage accurately', () => {
  const attempts: ProfessorQuestionAttempt[] = [
    {
      id: 'p1_q1',
      professorUid: 'p1',
      questionId: 'q1',
      selectedOption: 'C',
      correctOption: 'C',
      isCorrect: true,
      answeredAt: '2027-05-10T10:00:00.000Z',
      updatedAt: '2027-05-10T10:00:00.000Z',
    },
    {
      id: 'p1_q2',
      professorUid: 'p1',
      questionId: 'q2',
      selectedOption: 'A',
      correctOption: 'B',
      isCorrect: false,
      answeredAt: '2027-05-10T10:05:00.000Z',
      updatedAt: '2027-05-10T10:05:00.000Z',
    },
    {
      id: 'p1_q3',
      professorUid: 'p1',
      questionId: 'q3',
      selectedOption: 'E',
      correctOption: 'E',
      isCorrect: true,
      answeredAt: '2027-05-10T10:10:00.000Z',
      updatedAt: '2027-05-10T10:10:00.000Z',
    },
  ];

  const stats = computeProfessorAttemptStats(attempts);
  assert.equal(stats.answeredCount, 3);
  assert.equal(stats.correctCount, 2);
  assert.equal(stats.wrongCount, 1);
  assert.equal(stats.accuracyPct, 67);

  const emptyStats = computeProfessorAttemptStats([]);
  assert.deepEqual(emptyStats, {
    answeredCount: 0,
    correctCount: 0,
    wrongCount: 0,
    accuracyPct: 0,
  });
});

test('resolveEditedStudentAnswer handles Acerto, Erro, and Voltar para Pendente consistently', () => {
  const toCorrect = resolveEditedStudentAnswer({
    statusMode: 'correct',
    selectedOption: 'A',
    correctOption: 'C',
  });
  assert.deepEqual(toCorrect, {
    selectedOption: 'C',
    isCorrect: true,
    resetToPending: false,
  });

  const toWrongExplicit = resolveEditedStudentAnswer({
    statusMode: 'wrong',
    selectedOption: 'D',
    correctOption: 'C',
  });
  assert.deepEqual(toWrongExplicit, {
    selectedOption: 'D',
    isCorrect: false,
    resetToPending: false,
  });

  // If marked as Erro while option equals correctOption, picks a valid incorrect option
  const toWrongAuto = resolveEditedStudentAnswer({
    statusMode: 'wrong',
    selectedOption: 'A',
    correctOption: 'A',
  });
  assert.equal(toWrongAuto.isCorrect, false);
  assert.equal(toWrongAuto.resetToPending, false);
  assert.notEqual(toWrongAuto.selectedOption, 'A');

  const toPending = resolveEditedStudentAnswer({
    statusMode: 'pending',
    selectedOption: 'C',
    correctOption: 'C',
  });
  assert.deepEqual(toPending, {
    selectedOption: null,
    isCorrect: null,
    resetToPending: true,
  });
});

test('computeCombinedStudentQuestionMetrics recalculates cleanly on edit/delete and never leaks other students', () => {
  const manualLogs: QuestionLog[] = [
    {
      id: 'ql1',
      studentId: 'st1',
      subjectId: 'math',
      logDate: '2027-05-10',
      totalQuestions: 10,
      correctAnswers: 8,
      difficulty: 'Média',
      sourceBoard: 'ENEM',
      observations: '',
      isPublished: true,
    },
    {
      id: 'ql2',
      studentId: 'st2',
      subjectId: 'math',
      logDate: '2027-05-11',
      totalQuestions: 20,
      correctAnswers: 10,
      difficulty: 'Média',
      sourceBoard: 'ENEM',
      observations: '',
      isPublished: true,
    },
  ];

  const records: StudentQuestionRecord[] = [
    {
      id: 'st1__q1',
      questionId: 'q1',
      studentId: 'st1',
      assignedBy: 'professor',
      selectedOption: 'C',
      isCorrect: true,
      answeredAt: '2027-05-14T10:00:00.000Z',
      createdAt: '2027-05-13T10:00:00.000Z',
    },
    {
      id: 'st1__q2',
      questionId: 'q2',
      studentId: 'st1',
      assignedBy: 'pratica',
      selectedOption: 'A',
      isCorrect: false,
      answeredAt: '2027-05-15T10:00:00.000Z',
      createdAt: '2027-05-15T09:50:00.000Z',
    },
    {
      id: 'st1__q3',
      questionId: 'q3',
      studentId: 'st1',
      assignedBy: 'professor',
      selectedOption: null,
      isCorrect: null,
      answeredAt: null,
      createdAt: '2027-05-16T10:00:00.000Z',
    },
  ];

  const initial = computeCombinedStudentQuestionMetrics({
    manualLogs,
    studentQuestionRecords: records,
    studentIds: ['st1'],
    monthPrefix: '2027-05',
  });
  assert.equal(initial.totalQuestions, 12);
  assert.equal(initial.correctAnswers, 9);
  assert.equal(initial.wrongAnswers, 3);
  assert.equal(initial.accuracyPct, 75);
  assert.equal(initial.bankAnsweredCount, 2);
  assert.equal(initial.bankCorrectCount, 1);

  // After professor removes the wrong answer (st1__q2), total drops to 11 and accuracy jumps to 82%
  const afterRemoval = computeCombinedStudentQuestionMetrics({
    manualLogs,
    studentQuestionRecords: records.filter((r) => r.id !== 'st1__q2'),
    studentIds: ['st1'],
    monthPrefix: '2027-05',
  });
  assert.equal(afterRemoval.totalQuestions, 11);
  assert.equal(afterRemoval.correctAnswers, 9);
  assert.equal(afterRemoval.accuracyPct, 82);
});

test('buildStudentQuestionsAreaBreakdown aggregates hits and misses by ENEM area, ignores pending, and isolates students', () => {
  const questionsById = new Map(DEMO_QUESTION_BANK_SEED.map((q) => [q.id, q]));

  // All students in DEMO_STUDENT_QUESTIONS_SEED:
  // demo-student-1: Matemática (hit), Natureza (miss)
  // demo-student-2: Natureza (hit), Humanas (pending -> ignored)
  const allStudents = buildStudentQuestionsAreaBreakdown({
    records: DEMO_STUDENT_QUESTIONS_SEED,
    questionsById,
  });

  assert.equal(allStudents.answeredCount, 3);
  assert.equal(allStudents.correctCount, 2);
  assert.equal(allStudents.wrongCount, 1);
  assert.equal(allStudents.accuracyPct, 67);
  assert.deepEqual(
    allStudents.rows.map((r) => r.area),
    ['Linguagens', 'Humanas', 'Natureza', 'Matemática']
  );

  const naturezaAll = allStudents.rows.find((r) => r.area === 'Natureza');
  assert.deepEqual(naturezaAll, {
    area: 'Natureza',
    acertos: 1,
    erros: 1,
    total: 2,
    accuracyPct: 50,
  });

  const mathAll = allStudents.rows.find((r) => r.area === 'Matemática');
  assert.deepEqual(mathAll, {
    area: 'Matemática',
    acertos: 1,
    erros: 0,
    total: 1,
    accuracyPct: 100,
  });

  // Pending question in Humanas must not count as hit or miss
  const humanasAll = allStudents.rows.find((r) => r.area === 'Humanas');
  assert.deepEqual(humanasAll, {
    area: 'Humanas',
    acertos: 0,
    erros: 0,
    total: 0,
    accuracyPct: 0,
  });

  // Strict single-student filter (must never leak demo-student-2)
  const onlyStudent1 = buildStudentQuestionsAreaBreakdown({
    records: DEMO_STUDENT_QUESTIONS_SEED,
    questionsById,
    allowedStudentIds: ['demo-student-1', 'uid-student-1'],
  });
  assert.equal(onlyStudent1.answeredCount, 2);
  assert.equal(onlyStudent1.correctCount, 1);
  assert.equal(onlyStudent1.wrongCount, 1);
  assert.equal(onlyStudent1.accuracyPct, 50);
  assert.equal(onlyStudent1.rows.find((r) => r.area === 'Natureza')?.acertos, 0);
  assert.equal(onlyStudent1.rows.find((r) => r.area === 'Natureza')?.erros, 1);
});

test('buildProfessorAttemptsAreaBreakdown aggregates strictly professor attempts across all 4 ENEM areas', () => {
  const questionsById = new Map(DEMO_QUESTION_BANK_SEED.map((q) => [q.id, q]));
  const attempts: ProfessorQuestionAttempt[] = [
    {
      id: 'prof_enem-2022-48',
      professorUid: 'prof_1',
      questionId: 'enem-2022-48', // Humanas
      selectedOption: 'B',
      correctOption: 'B',
      isCorrect: true,
      answeredAt: '2027-05-18T10:00:00.000Z',
      updatedAt: '2027-05-18T10:00:00.000Z',
    },
    {
      id: 'prof_9f8e7d6c5b4a3210fedcba98',
      professorUid: 'prof_1',
      questionId: '9f8e7d6c5b4a3210fedcba98', // Linguagens
      selectedOption: 'D',
      correctOption: 'A',
      isCorrect: false,
      answeredAt: '2027-05-18T10:05:00.000Z',
      updatedAt: '2027-05-18T10:05:00.000Z',
    },
  ];

  const breakdown = buildProfessorAttemptsAreaBreakdown({
    attempts,
    questionsById,
  });

  assert.equal(breakdown.answeredCount, 2);
  assert.equal(breakdown.correctCount, 1);
  assert.equal(breakdown.wrongCount, 1);
  assert.equal(breakdown.accuracyPct, 50);
  assert.equal(breakdown.rows.find((r) => r.area === 'Humanas')?.acertos, 1);
  assert.equal(breakdown.rows.find((r) => r.area === 'Linguagens')?.erros, 1);
  assert.equal(breakdown.rows.find((r) => r.area === 'Matemática')?.total, 0);

  // Empty state returns all 4 ENEM areas zeroed
  const empty = buildProfessorAttemptsAreaBreakdown({
    attempts: [],
    questionsById,
  });
  assert.equal(empty.answeredCount, 0);
  assert.equal(empty.rows.length, 4);
  assert.equal(
    empty.rows.every((r) => r.acertos === 0 && r.erros === 0 && r.total === 0),
    true
  );
});


