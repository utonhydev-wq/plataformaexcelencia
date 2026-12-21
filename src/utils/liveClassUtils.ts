import type {
  AttendanceRecord,
  LiveClassAttendance,
  LiveClassCountdownMinutes,
  LiveClassSession,
  LiveClassStatus,
  Student,
} from '../types/academic';

export const LIVE_CLASS_COUNTDOWN_OPTIONS: readonly LiveClassCountdownMinutes[] = [0, 1, 3, 5, 10];

export const LIVE_CLASS_SUBJECT_ID = '__live_class__';

/**
 * Valida estritamente URLs HTTPS (ex.: Google Meet), bloqueando javascript:, data: e HTTP inseguro.
 */
export function normalizeMeetUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /[\s\r\n\0]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isValidHttpsUrl(raw: string): boolean {
  return normalizeMeetUrl(raw) !== null;
}

/**
 * ID determinístico anti-duplicação para presença em aulas ao vivo.
 */
export function buildLiveAttendanceId(sessionId: string, studentUid: string): string {
  const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const safeStudent = studentUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return `${safeSession}_${safeStudent}`;
}

/**
 * Calcula o status efetivo de uma aula considerando a virada automática de contagem regressiva -> ao vivo.
 */
export function getEffectiveLiveClassStatus(
  session: Pick<LiveClassSession, 'status' | 'startsAt'>,
  nowMs: number = Date.now()
): LiveClassStatus {
  if (session.status !== 'countdown') return session.status;
  const startsMs = Date.parse(session.startsAt);
  if (Number.isFinite(startsMs) && nowMs >= startsMs) {
    return 'live';
  }
  return 'countdown';
}

/**
 * Retorna a aula ativa mais recente (em contagem regressiva ou ao vivo), se houver.
 */
export function getActiveLiveClass(
  sessions: LiveClassSession[],
  nowMs: number = Date.now()
): LiveClassSession | null {
  const active = sessions
    .filter((s) => {
      const eff = getEffectiveLiveClassStatus(s, nowMs);
      return eff === 'countdown' || eff === 'live';
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return active[0] ?? null;
}

/**
 * Calcula duração em minutos (mínimo 1 min quando encerrada após início).
 */
export function calculateDurationMinutes(
  startedAtIso: string | null | undefined,
  endedAtIso: string | null | undefined
): number | null {
  if (!startedAtIso || !endedAtIso) return null;
  const startMs = Date.parse(startedAtIso);
  const endMs = Date.parse(endedAtIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;
  return Math.max(1, Math.round((endMs - startMs) / 60000));
}

/**
 * Formata milissegundos restantes como MM:SS (ex.: 02:48).
 */
export function formatCountdownMmSs(remainingMs: number): string {
  const clampedSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(clampedSec / 60);
  const seconds = clampedSec % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Formata tempo decorrido como MM:SS ou HH:MM:SS.
 */
export function formatElapsedTime(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Formata duração em minutos em português natural (ex.: "45 min", "1h 12min", "2h").
 */
export function formatDurationPtBr(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes < 0) {
    return '—';
  }
  const rounded = Math.max(1, Math.round(minutes));
  const hours = Math.floor(rounded / 60);
  const rem = rounded % 60;
  if (hours === 0) return `${rem} min`;
  if (rem === 0) return `${hours}h`;
  return `${hours}h ${rem}min`;
}

/**
 * Formata ISO em HH:mm no fuso local.
 */
export function formatTimeHmBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Formata ISO em DD/MM/AAAA no fuso local.
 */
export function formatDateBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Extrai YYYY-MM-DD local de um timestamp ISO para alinhamento com o calendário do portal.
 */
export function toIsoDateLocal(iso: string | null | undefined): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Formata uma data YYYY-MM-DD (ou ISO) para DD/MM/AAAA sem deslocamento de fuso horário.
 */
export function formatIsoDateToBr(raw: string | null | undefined): string {
  if (!raw) return '—';
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return formatDateBr(raw);
}

/**
 * Retorna true apenas quando o registro de presença em aula ao vivo representa presença efetiva.
 */
export function isPresentLiveAttendance(
  att: Pick<LiveClassAttendance, 'status'> | null | undefined
): boolean {
  return Boolean(att && att.status === 'presente');
}

/**
 * Verifica se um registro de presença pertence ao aluno informado (compatível com docId e authUid).
 */
export function matchesStudentAttendance(
  att: Pick<LiveClassAttendance, 'studentId' | 'studentDocId'>,
  student: Pick<Student, 'id' | 'authUid'>
): boolean {
  return (
    att.studentDocId === student.id ||
    att.studentId === student.id ||
    (Boolean(student.authUid) && att.studentId === student.authUid)
  );
}

/**
 * Gera registros sintéticos de frequência a partir das aulas ao vivo encerradas ou em andamento.
 * Regra absoluta: aulas com status "cancelled" NUNCA contam como falta nem reduzem a frequência.
 * Em aulas "live", contabiliza presenças já confirmadas sem penalizar quem ainda não entrou.
 * Em aulas "ended", contabiliza "Presença" para quem entrou e "Falta" para alunos ativos matriculados
 * na data que não registraram entrada.
 */
export function buildLiveAttendanceRecords(
  liveClasses: LiveClassSession[],
  liveAttendances: LiveClassAttendance[],
  students: Student[],
  nowMs: number = Date.now()
): AttendanceRecord[] {
  const generated: AttendanceRecord[] = [];
  if (!liveClasses.length || !students.length) return generated;

  for (const session of liveClasses) {
    const effectiveStatus = getEffectiveLiveClassStatus(session, nowMs);

    // Aulas canceladas ou ainda em contagem regressiva nunca geram falta
    if (effectiveStatus === 'cancelled' || effectiveStatus === 'countdown') {
      continue;
    }

    const referenceIso = session.startedAt || session.startsAt || session.createdAt;
    const classDate = toIsoDateLocal(referenceIso);
    const classTime = formatTimeHmBr(referenceIso);
    const sessionAtts = liveAttendances.filter((a) => a.sessionId === session.id);

    for (const student of students) {
      const matchedAtt = sessionAtts.find((a) => matchesStudentAttendance(a, student));
      if (matchedAtt) {
        // Registros removidos pelo professor não reaparecem na lista de frequência
        if (matchedAtt.status === 'removida') {
          continue;
        }

        const isAdjusted = matchedAtt.updatedBy === 'professor';
        const mappedStatus =
          matchedAtt.status === 'justificada'
            ? 'Falta Justificada'
            : matchedAtt.status === 'falta'
              ? 'Falta'
              : 'Presença';

        const defaultObs =
          mappedStatus === 'Presença'
            ? `Presença automática registrada às ${formatTimeHmBr(matchedAtt.joinedAt)}`
            : mappedStatus === 'Falta Justificada'
              ? matchedAtt.justification
                ? `Justificativa: ${matchedAtt.justification}`
                : 'Falta justificada pelo professor'
              : 'Sem registro de entrada durante a aula ao vivo';

        generated.push({
          id: `live-att-${session.id}-${student.id}`,
          studentId: student.id,
          subjectId: LIVE_CLASS_SUBJECT_ID,
          classDate,
          classTime:
            matchedAtt.status === 'presente' && !isAdjusted
              ? formatTimeHmBr(matchedAtt.joinedAt)
              : classTime,
          status: mappedStatus,
          contentTaught: `Aula ao Vivo: ${session.title}`,
          observations: matchedAtt.observations?.trim() || defaultObs,
          justification: matchedAtt.justification?.trim() || undefined,
          originType: isAdjusted ? 'live_adjusted' : 'live_auto',
          liveSessionId: session.id,
          liveSessionTitle: session.title,
          isPublished: true,
        });
      } else if (effectiveStatus === 'ended' && student.status === 'active') {
        // Só contabiliza falta se o aluno já estava matriculado na data da aula encerrada
        const enrolledDate = (student.enrollmentDate || '').slice(0, 10);
        if (!enrolledDate || enrolledDate <= classDate) {
          generated.push({
            id: `live-att-${session.id}-${student.id}`,
            studentId: student.id,
            subjectId: LIVE_CLASS_SUBJECT_ID,
            classDate,
            classTime,
            status: 'Falta',
            contentTaught: `Aula ao Vivo: ${session.title}`,
            observations: 'Sem registro de entrada durante a aula ao vivo',
            originType: 'live_auto',
            liveSessionId: session.id,
            liveSessionTitle: session.title,
            isPublished: true,
          });
        }
      }
    }
  }

  return generated;
}

/**
 * Une os registros manuais de frequência com os registros automáticos das aulas ao vivo.
 */
export function mergeAttendanceWithLiveClasses(
  manualAttendance: AttendanceRecord[],
  liveClasses: LiveClassSession[] | undefined,
  liveAttendances: LiveClassAttendance[] | undefined,
  students: Student[],
  nowMs: number = Date.now()
): AttendanceRecord[] {
  const liveRecords = buildLiveAttendanceRecords(
    liveClasses ?? [],
    liveAttendances ?? [],
    students,
    nowMs
  );
  if (liveRecords.length === 0) return manualAttendance;
  const existingIds = new Set(manualAttendance.map((r) => r.id));
  const uniqueLive = liveRecords.filter((r) => !existingIds.has(r.id));
  return [...manualAttendance, ...uniqueLive];
}

export interface StudentLiveClassReportEntry {
  sessionId: string;
  title: string;
  dateLabel: string;
  dateIso: string;
  startHm: string;
  endHm: string;
  durationLabel: string;
  status: LiveClassStatus;
  present: boolean;
  justified?: boolean;
  justification?: string;
  adjustedByTeacher?: boolean;
  joinedAtHm: string | null;
  cancelReason?: string;
}

export interface StudentLiveClassReportSummary {
  totalConcluded: number;
  presentCount: number;
  absentCount: number;
  justifiedCount: number;
  cancelledCount: number;
  presenceRatePct: number | null;
  entries: StudentLiveClassReportEntry[];
}

/**
 * Consolida a participação do aluno em aulas ao vivo para o Relatório Individual 2027 (tela e PDF).
 */
export function getStudentLiveClassReportSummary(
  student: Pick<Student, 'id' | 'authUid' | 'enrollmentDate'>,
  liveClasses: LiveClassSession[] | undefined,
  liveAttendances: LiveClassAttendance[] | undefined,
  nowMs: number = Date.now()
): StudentLiveClassReportSummary {
  const sessions = [...(liveClasses ?? [])].sort(
    (a, b) => Date.parse(b.startsAt || b.createdAt) - Date.parse(a.startsAt || a.createdAt)
  );
  const atts = liveAttendances ?? [];

  let totalConcluded = 0;
  let presentCount = 0;
  let absentCount = 0;
  let justifiedCount = 0;
  let cancelledCount = 0;
  const entries: StudentLiveClassReportEntry[] = [];

  for (const session of sessions) {
    const eff = getEffectiveLiveClassStatus(session, nowMs);
    const matched = atts.find(
      (a) => a.sessionId === session.id && matchesStudentAttendance(a, student)
    );
    if (matched?.status === 'removida') {
      continue;
    }

    const isPresent = isPresentLiveAttendance(matched);
    const isJustified = matched?.status === 'justificada';
    const refIso = session.startedAt || session.startsAt || session.createdAt;
    const dateIso = toIsoDateLocal(refIso);

    if (eff === 'cancelled') {
      cancelledCount += 1;
      entries.push({
        sessionId: session.id,
        title: session.title,
        dateLabel: formatDateBr(refIso),
        dateIso,
        startHm: formatTimeHmBr(session.startsAt || session.createdAt),
        endHm: '—',
        durationLabel: '—',
        status: 'cancelled',
        present: false,
        joinedAtHm: null,
        cancelReason: session.cancelReason,
      });
      continue;
    }

    if (eff === 'ended') {
      totalConcluded += 1;
      if (isPresent) {
        presentCount += 1;
      } else if (isJustified) {
        justifiedCount += 1;
      } else {
        absentCount += 1;
      }
      const mins =
        session.durationMinutes ??
        calculateDurationMinutes(session.startedAt || session.startsAt, session.endedAt);
      entries.push({
        sessionId: session.id,
        title: session.title,
        dateLabel: formatDateBr(refIso),
        dateIso,
        startHm: formatTimeHmBr(session.startedAt || session.startsAt),
        endHm: formatTimeHmBr(session.endedAt),
        durationLabel: formatDurationPtBr(mins),
        status: 'ended',
        present: isPresent,
        justified: isJustified,
        justification: matched?.justification,
        adjustedByTeacher: matched?.updatedBy === 'professor',
        joinedAtHm: isPresent && matched ? formatTimeHmBr(matched.joinedAt) : null,
      });
    } else if (eff === 'live' && isPresent && matched) {
      totalConcluded += 1;
      presentCount += 1;
      entries.push({
        sessionId: session.id,
        title: session.title,
        dateLabel: formatDateBr(refIso),
        dateIso,
        startHm: formatTimeHmBr(session.startedAt || session.startsAt),
        endHm: 'Em andamento',
        durationLabel: 'Ao vivo',
        status: 'live',
        present: true,
        adjustedByTeacher: matched.updatedBy === 'professor',
        joinedAtHm: formatTimeHmBr(matched.joinedAt),
      });
    }
  }

  return {
    totalConcluded,
    presentCount,
    absentCount,
    justifiedCount,
    cancelledCount,
    presenceRatePct:
      totalConcluded > 0 ? Math.round((presentCount / totalConcluded) * 100) : null,
    entries,
  };
}
