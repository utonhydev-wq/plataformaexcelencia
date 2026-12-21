import assert from 'node:assert/strict';
import test from 'node:test';
import type { LiveClassAttendance, LiveClassSession, Student } from '../types/academic';
import { calculateAttendanceStats } from './academicMetrics';
import {
  buildLiveAttendanceId,
  buildLiveAttendanceRecords,
  calculateDurationMinutes,
  formatCountdownMmSs,
  formatDurationPtBr,
  formatElapsedTime,
  formatIsoDateToBr,
  getActiveLiveClass,
  getEffectiveLiveClassStatus,
  getStudentLiveClassReportSummary,
  isPresentLiveAttendance,
  isValidHttpsUrl,
  mergeAttendanceWithLiveClasses,
} from './liveClassUtils';

const studentA: Student = {
  id: 'st-1',
  authUid: 'uid-1',
  studentCode: 'PE-2027-0001',
  fullName: 'Clara Mendes',
  loginEmail: 'clara@test.com',
  targetCourse: 'Medicina',
  targetInstitution: 'USP',
  enrollmentDate: '2027-01-10',
  status: 'active',
  allowPasswordChange: true,
  reportPublished: true,
  lgpdConsentAt: '2027-01-10T10:00:00Z',
  notesPrivate: '',
  updatedAt: '2027-05-01T10:00:00Z',
};

const studentB: Student = {
  ...studentA,
  id: 'st-2',
  authUid: 'uid-2',
  studentCode: 'PE-2027-0002',
  fullName: 'Lucas Andrade',
  loginEmail: 'lucas@test.com',
};

test('isValidHttpsUrl accepts valid Google Meet HTTPS URLs and rejects unsafe schemes', () => {
  assert.equal(isValidHttpsUrl('https://meet.google.com/abc-defg-hij'), true);
  assert.equal(isValidHttpsUrl('  https://meet.google.com/xyz-uvwx-rst?authuser=0  '), true);
  assert.equal(isValidHttpsUrl('http://meet.google.com/abc-defg-hij'), false);
  assert.equal(isValidHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isValidHttpsUrl('data:text/html,<h1>x</h1>'), false);
  assert.equal(isValidHttpsUrl('not-a-url'), false);
});

test('buildLiveAttendanceId creates deterministic safe idempotency key', () => {
  assert.equal(buildLiveAttendanceId('lc-123', 'uid-456'), 'lc-123_uid-456');
  assert.equal(buildLiveAttendanceId('lc-123', 'uid-456'), buildLiveAttendanceId('lc-123', 'uid-456'));
});

test('getEffectiveLiveClassStatus transitions countdown to live automatically at startsAt', () => {
  const session: LiveClassSession = {
    id: 'lc-1',
    title: 'Revisão ENEM',
    meetUrl: 'https://meet.google.com/abc-defg-hij',
    status: 'countdown',
    countdownMinutes: 3,
    createdAt: '2027-05-20T18:57:00.000Z',
    startsAt: '2027-05-20T19:00:00.000Z',
    createdBy: 'Prof. Felipe Henry',
  };

  assert.equal(getEffectiveLiveClassStatus(session, Date.parse('2027-05-20T18:59:59.000Z')), 'countdown');
  assert.equal(getEffectiveLiveClassStatus(session, Date.parse('2027-05-20T19:00:00.000Z')), 'live');
  assert.equal(getEffectiveLiveClassStatus({ ...session, status: 'cancelled' }, Date.parse('2027-05-20T19:10:00.000Z')), 'cancelled');
});

test('time and duration formatters produce clean Brazilian labels', () => {
  assert.equal(formatCountdownMmSs(168000), '02:48');
  assert.equal(formatCountdownMmSs(0), '00:00');
  assert.equal(formatCountdownMmSs(-5000), '00:00');
  assert.equal(formatElapsedTime(65000), '01:05');
  assert.equal(formatElapsedTime(3665000), '01:01:05');
  assert.equal(formatDurationPtBr(45), '45 min');
  assert.equal(formatDurationPtBr(72), '1h 12min');
  assert.equal(formatDurationPtBr(120), '2h');
  assert.equal(formatDurationPtBr(null), '—');
  assert.equal(
    calculateDurationMinutes('2027-05-20T19:00:00.000Z', '2027-05-20T20:12:00.000Z'),
    72
  );
});

test('cancelled live classes NEVER count as absence or reduce attendance rate', () => {
  const sessions: LiveClassSession[] = [
    {
      id: 'lc-ended',
      title: 'Eletrodinâmica',
      meetUrl: 'https://meet.google.com/aaa-bbbb-ccc',
      status: 'ended',
      countdownMinutes: 3,
      createdAt: '2027-05-10T18:57:00.000Z',
      startsAt: '2027-05-10T19:00:00.000Z',
      startedAt: '2027-05-10T19:00:00.000Z',
      endedAt: '2027-05-10T20:15:00.000Z',
      durationMinutes: 75,
      createdBy: 'Prof. Felipe Henry',
    },
    {
      id: 'lc-cancelled',
      title: 'Plantão Cancelado',
      meetUrl: 'https://meet.google.com/ddd-eeee-fff',
      status: 'cancelled',
      countdownMinutes: 5,
      createdAt: '2027-05-12T18:55:00.000Z',
      startsAt: '2027-05-12T19:00:00.000Z',
      cancelledAt: '2027-05-12T18:58:00.000Z',
      cancelReason: 'Imprevisto técnico',
      createdBy: 'Prof. Felipe Henry',
    },
    {
      id: 'lc-live',
      title: 'Redação Nota 1000',
      meetUrl: 'https://meet.google.com/ggg-hhhh-iii',
      status: 'live',
      countdownMinutes: 0,
      createdAt: '2027-05-20T19:00:00.000Z',
      startsAt: '2027-05-20T19:00:00.000Z',
      startedAt: '2027-05-20T19:00:00.000Z',
      createdBy: 'Prof. Felipe Henry',
    },
  ];

  const attendances: LiveClassAttendance[] = [
    {
      id: 'lc-ended_uid-1',
      sessionId: 'lc-ended',
      sessionTitle: 'Eletrodinâmica',
      studentId: 'uid-1',
      studentDocId: 'st-1',
      studentName: 'Clara Mendes',
      joinedAt: '2027-05-10T19:02:00.000Z',
      status: 'presente',
    },
    {
      id: 'lc-live_uid-1',
      sessionId: 'lc-live',
      sessionTitle: 'Redação Nota 1000',
      studentId: 'uid-1',
      studentDocId: 'st-1',
      studentName: 'Clara Mendes',
      joinedAt: '2027-05-20T19:01:00.000Z',
      status: 'presente',
    },
  ];

  const generated = buildLiveAttendanceRecords(sessions, attendances, [studentA, studentB]);

  // Cancelled class produces zero records
  assert.equal(generated.some((r) => r.id.includes('lc-cancelled')), false);

  // Student A: present in ended + present in live => 100% attendance
  const claraRecords = generated.filter((r) => r.studentId === 'st-1');
  assert.equal(claraRecords.length, 2);
  assert.equal(calculateAttendanceStats(claraRecords).attendanceRatePct, 100);

  // Student B: missed ended class (1 Falta), NOT penalized yet for live class, NOT penalized for cancelled
  const lucasRecords = generated.filter((r) => r.studentId === 'st-2');
  assert.equal(lucasRecords.length, 1);
  assert.equal(lucasRecords[0].status, 'Falta');

  // Merged with manual records preserves uniqueness
  const merged = mergeAttendanceWithLiveClasses([], sessions, attendances, [studentA, studentB]);
  assert.equal(merged.length, 3);

  // Active live class picker returns live session
  assert.equal(getActiveLiveClass(sessions)?.id, 'lc-live');
});

test('getStudentLiveClassReportSummary excludes cancelled from denominator and reports presence accurately', () => {
  const sessions: LiveClassSession[] = [
    {
      id: 'lc-1',
      title: 'Revisão Física',
      meetUrl: 'https://meet.google.com/aaa-bbbb-ccc',
      status: 'ended',
      countdownMinutes: 3,
      createdAt: '2027-05-10T18:57:00.000Z',
      startsAt: '2027-05-10T19:00:00.000Z',
      startedAt: '2027-05-10T19:00:00.000Z',
      endedAt: '2027-05-10T20:00:00.000Z',
      durationMinutes: 60,
      createdBy: 'Prof. Felipe Henry',
    },
    {
      id: 'lc-2',
      title: 'Aula Cancelada',
      meetUrl: 'https://meet.google.com/ddd-eeee-fff',
      status: 'cancelled',
      countdownMinutes: 5,
      createdAt: '2027-05-11T18:55:00.000Z',
      startsAt: '2027-05-11T19:00:00.000Z',
      cancelledAt: '2027-05-11T18:57:00.000Z',
      cancelReason: 'Imprevisto',
      createdBy: 'Prof. Felipe Henry',
    },
  ];
  const atts: LiveClassAttendance[] = [
    {
      id: 'lc-1_uid-1',
      sessionId: 'lc-1',
      sessionTitle: 'Revisão Física',
      studentId: 'uid-1',
      studentDocId: 'st-1',
      studentName: 'Clara Mendes',
      joinedAt: '2027-05-10T19:03:00.000Z',
      status: 'presente',
    },
  ];

  const summary = getStudentLiveClassReportSummary(studentA, sessions, atts);
  assert.equal(summary.totalConcluded, 1);
  assert.equal(summary.presentCount, 1);
  assert.equal(summary.absentCount, 0);
  assert.equal(summary.justifiedCount, 0);
  assert.equal(summary.cancelledCount, 1);
  assert.equal(summary.presenceRatePct, 100);
});

test('professor overrides (justificada, falta, removida) and formatIsoDateToBr work accurately', () => {
  assert.equal(formatIsoDateToBr('2027-05-09'), '09/05/2027');
  assert.equal(formatIsoDateToBr('2027-05-09T19:00:00.000Z'), '09/05/2027');
  assert.equal(formatIsoDateToBr(null), '—');

  const endedSession: LiveClassSession = {
    id: 'lc-ov',
    title: 'Revisão Biologia',
    meetUrl: 'https://meet.google.com/aaa-bbbb-ccc',
    status: 'ended',
    countdownMinutes: 3,
    createdAt: '2027-05-09T18:57:00.000Z',
    startsAt: '2027-05-09T19:00:00.000Z',
    startedAt: '2027-05-09T19:00:00.000Z',
    endedAt: '2027-05-09T20:00:00.000Z',
    durationMinutes: 60,
    createdBy: 'Prof. Felipe Henry',
  };

  // Student A: justified by professor; Student B: removed by professor
  const overrides: LiveClassAttendance[] = [
    {
      id: 'lc-ov_uid-1',
      sessionId: 'lc-ov',
      sessionTitle: 'Revisão Biologia',
      studentId: 'uid-1',
      studentDocId: 'st-1',
      studentName: 'Clara Mendes',
      joinedAt: '2027-05-09T19:00:00.000Z',
      status: 'justificada',
      justification: 'Problema de conexão',
      updatedBy: 'professor',
      updatedAt: '2027-05-09T21:00:00.000Z',
    },
    {
      id: 'lc-ov_uid-2',
      sessionId: 'lc-ov',
      sessionTitle: 'Revisão Biologia',
      studentId: 'uid-2',
      studentDocId: 'st-2',
      studentName: 'Lucas Andrade',
      joinedAt: '2027-05-09T19:00:00.000Z',
      status: 'removida',
      updatedBy: 'professor',
      updatedAt: '2027-05-09T21:05:00.000Z',
    },
  ];

  assert.equal(isPresentLiveAttendance(overrides[0]), false);
  assert.equal(isPresentLiveAttendance(overrides[1]), false);

  const built = buildLiveAttendanceRecords([endedSession], overrides, [studentA, studentB]);
  assert.equal(built.length, 1);
  assert.equal(built[0].studentId, 'st-1');
  assert.equal(built[0].status, 'Falta Justificada');
  assert.equal(built[0].originType, 'live_adjusted');
  assert.equal(built[0].justification, 'Problema de conexão');

  const statsClara = calculateAttendanceStats(built);
  assert.equal(statsClara.unjustifiedAbsences, 0);
  assert.equal(statsClara.justifiedAbsences, 1);
  assert.equal(statsClara.hasRecentAbsence, false);
  assert.equal(statsClara.latestAbsenceDate, null);

  const reportClara = getStudentLiveClassReportSummary(studentA, [endedSession], overrides);
  assert.equal(reportClara.presentCount, 0);
  assert.equal(reportClara.absentCount, 0);
  assert.equal(reportClara.justifiedCount, 1);
  assert.equal(reportClara.entries[0].justified, true);

  const reportLucas = getStudentLiveClassReportSummary(studentB, [endedSession], overrides);
  assert.equal(reportLucas.entries.length, 0);
});
