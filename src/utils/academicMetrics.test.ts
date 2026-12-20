import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTrend,
  calculateAcademicAverage,
  calculateAnonymousClassBenchmark,
  calculateAttendanceStats,
  calculateEssayDelayDays,
  calculateEssayTotalScore,
  calculateProductivityIndex,
  generateNextStudentCode,
  suggestMasteryLevel,
} from './academicMetrics';
import type { PlatformSettings, PortalState } from '../types/academic';

const defaultSettings: PlatformSettings = {
  gradeWeightAssessments: 0.6,
  gradeWeightEssays: 0.4,
  prodWeightQuestions: 0.25,
  prodWeightEssays: 0.25,
  prodWeightReading: 0.15,
  prodWeightActivities: 0.15,
  prodWeightGoals: 0.1,
  prodWeightRegularity: 0.1,
  enableAnonymousClassComparison: true,
  minStudentsForComparison: 3,
  attendanceTargetPct: 85,
};

test('generateNextStudentCode increments sequentially in PE-2027-XXXX format', () => {
  const code = generateNextStudentCode([
    { studentCode: 'PE-2027-0001' } as never,
    { studentCode: 'PE-2027-0002' } as never,
  ]);
  assert.equal(code, 'PE-2027-0003');
  assert.equal(generateNextStudentCode([]), 'PE-2027-0001');
});

test('generateNextStudentCode starts cleanly at PE-2027-0001 when legacy PE-2026 students exist', () => {
  const code = generateNextStudentCode([
    { studentCode: 'PE-2026-0001' } as never,
    { studentCode: 'PE-2026-0014' } as never,
  ]);
  assert.equal(code, 'PE-2027-0001');

  const mixed = generateNextStudentCode([
    { studentCode: 'PE-2026-0009' } as never,
    { studentCode: 'PE-2027-0002' } as never,
  ]);
  assert.equal(mixed, 'PE-2027-0003');
});

test('calculateEssayDelayDays returns 0 when on time and positive ceiling days when late', () => {
  assert.equal(calculateEssayDelayDays('2027-03-10T23:59', '2027-03-10T18:00'), 0);
  assert.equal(calculateEssayDelayDays('2027-03-10T18:00', '2027-03-13T18:00'), 3);
  assert.equal(calculateEssayDelayDays('2027-03-10T18:00', null), 0);
});

test('calculateEssayTotalScore sums C1-C5 and zeroes out annulled or blank essays', () => {
  assert.equal(
    calculateEssayTotalScore({
      c1Score: 180,
      c2Score: 200,
      c3Score: 180,
      c4Score: 180,
      c5Score: 200,
      isDelivered: true,
      isAnnulled: false,
      isBlank: false,
    }),
    940
  );
  assert.equal(
    calculateEssayTotalScore({
      c1Score: 180,
      c2Score: 200,
      c3Score: 180,
      c4Score: 180,
      c5Score: 200,
      isDelivered: true,
      isAnnulled: true,
      isBlank: false,
    }),
    0
  );
});

test('calculateAcademicAverage separates academic grades and applies configurable weights', () => {
  const result = calculateAcademicAverage(
    [
      {
        id: 'a1',
        studentId: 's1',
        subjectId: 'sub-matematica',
        title: 'Simulado 1',
        assessmentType: 'Simulado',
        assessmentDate: '2027-03-01',
        score: 80,
        maxScore: 100,
        weight: 1,
        notes: '',
        isPublished: true,
      },
    ],
    [
      {
        id: 'e1',
        studentId: 's1',
        theme: 'Tema 1',
        sentAt: '2027-03-01',
        dueAt: '2027-03-05',
        submittedAt: '2027-03-05',
        correctedAt: '2027-03-07',
        completionMinutes: 90,
        isDelivered: true,
        isAnnulled: false,
        isBlank: false,
        c1Score: 180,
        c2Score: 180,
        c3Score: 180,
        c4Score: 180,
        c5Score: 180,
        totalScore: 900,
        maxScore: 1000,
        positivePoints: '',
        mainDifficulties: '',
        recommendations: '',
        teacherNotesGeneral: '',
        teacherNotesTribunal: '',
        diagnosticsC1: {},
        diagnosticsC2: {},
        diagnosticsC3: {},
        diagnosticsC4: {},
        diagnosticsC5: {},
        competencyNotes: { c1: '', c2: '', c3: '', c4: '', c5: '' },
        essayImages: [],
        isPublished: true,
      },
    ],
    defaultSettings
  );
  // 80 * 0.6 + 90 * 0.4 = 48 + 36 = 84
  assert.equal(result.assessmentsPct, 80);
  assert.equal(result.essaysAvgScore, 900);
  assert.equal(result.overallPct, 84);
});

test('calculateAttendanceStats clearly differentiates unjustified vs justified/illness absences', () => {
  const stats = calculateAttendanceStats([
    { id: '1', studentId: 's1', subjectId: 'sub', classDate: '2027-03-01', classTime: '14:00', contentTaught: 'A', status: 'Presença', observations: '', isPublished: true },
    { id: '2', studentId: 's1', subjectId: 'sub', classDate: '2027-03-02', classTime: '14:00', contentTaught: 'B', status: 'Falta', observations: '', isPublished: true },
    { id: '3', studentId: 's1', subjectId: 'sub', classDate: '2027-03-03', classTime: '14:00', contentTaught: 'C', status: 'Falta Justificada', observations: '', isPublished: true },
    { id: '4', studentId: 's1', subjectId: 'sub', classDate: '2027-03-04', classTime: '14:00', contentTaught: 'D', status: 'Doença', observations: '', isPublished: true },
  ]);
  assert.equal(stats.unjustifiedAbsences, 1);
  assert.equal(stats.justifiedAbsences, 1);
  assert.equal(stats.illnessAbsences, 1);
  assert.equal(stats.attendanceRatePct, 25);
  assert.equal(stats.effectiveRateIncludingJustifiedPct, 75);
  assert.equal(stats.hasRecentAbsence, true);
});

test('calculateProductivityIndex does not penalize unproposed activities', () => {
  // Apenas questões (120/120 = 100%) e nenhuma atividade/meta proposta -> índice deve ser 100, não rebaixado por zeros
  const res = calculateProductivityIndex({
    questions: [
      {
        id: 'q1',
        studentId: 's1',
        subjectId: 'sub-matematica',
        logDate: '2027-03-10',
        totalQuestions: 120,
        correctAnswers: 90,
        difficulty: 'Média',
        sourceBoard: 'ENEM',
        observations: '',
        isPublished: true,
      },
    ],
    essays: [],
    readings: [],
    activities: [],
    goals: [],
    attendance: [],
    settings: defaultSettings,
  });
  assert.equal(res.index, 100);
});

test('suggestMasteryLevel maps accuracy percentage to levels 1..6', () => {
  assert.equal(suggestMasteryLevel(0, 0), 1);
  assert.equal(suggestMasteryLevel(10, 3), 2);
  assert.equal(suggestMasteryLevel(10, 5), 3);
  assert.equal(suggestMasteryLevel(10, 7), 4);
  assert.equal(suggestMasteryLevel(10, 8), 5);
  assert.equal(suggestMasteryLevel(10, 9), 6);
});

test('analyzeTrend differentiates consistent growth from point oscillation', () => {
  const growth = analyzeTrend([680, 740, 820, 880, 920]);
  assert.equal(growth.direction, 'evolucao_consistente');
  const osc = analyzeTrend([720, 780, 710, 770, 725]);
  assert.equal(osc.direction, 'oscilacao_pontual');
});

test('calculateAnonymousClassBenchmark respects LGPD minimum student threshold', () => {
  const mockState = {
    students: [
      { id: 's1', status: 'active' },
      { id: 's2', status: 'active' },
    ],
    assessments: [],
    essays: [],
    attendance: [],
    questions: [],
    readings: [],
    activities: [],
    goals: [],
    settings: { ...defaultSettings, minStudentsForComparison: 3 },
  } as unknown as PortalState;
  const blocked = calculateAnonymousClassBenchmark(mockState);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.avgAcademicPct, null);
});
