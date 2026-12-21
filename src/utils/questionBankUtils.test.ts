import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudentQuestionDocId,
  buildStudentQuestionFeeds,
  computeQuestionFingerprintClient,
  computeStudentQuestionStats,
  DEMO_QUESTION_BANK_SEED,
  filterQuestionBankItems,
  isSafeHttpUrl,
  normalizeStatementForFingerprint,
} from './questionBankUtils';
import type { StudentQuestionRecord } from '../types/academic';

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
