import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Square,
  Timer,
  Users,
  Video,
  XCircle,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import type { LiveClassSession, LiveClassStatus, Student } from '../../types/academic';
import {
  calculateDurationMinutes,
  formatCountdownMmSs,
  formatDateBr,
  formatDurationPtBr,
  formatElapsedTime,
  formatTimeHmBr,
  getEffectiveLiveClassStatus,
  isPresentLiveAttendance,
  matchesStudentAttendance,
  normalizeMeetUrl,
} from '../../utils/liveClassUtils';
import { CustomSelect } from '../CustomSelect';
import { GoogleMeetIcon } from '../common/GoogleMeetIcon';
import { CancelLiveClassModal, LiveClassAttendeesModal } from './LiveClassModals';

type StatusFilter = 'all' | 'active' | 'ended' | 'cancelled';

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'Todas as aulas' },
  { value: 'active', label: 'Ao Vivo / Iniciando' },
  { value: 'ended', label: 'Encerradas' },
  { value: 'cancelled', label: 'Canceladas' },
];

function StatusBadge({ status }: { status: LiveClassStatus }) {
  if (status === 'countdown') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-500/30 text-[#241EA8] dark:text-[#A5B4FC] text-[11px] font-bold">
        <span className="w-1.5 h-1.5 rounded-full bg-[#3B49DF] animate-pulse" />
        Iniciando
      </span>
    );
  }
  if (status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        Ao Vivo
      </span>
    );
  }
  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-700/50 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
        Cancelada
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B2436] border border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 text-[11px] font-bold">
      Encerrada
    </span>
  );
}

/**
 * Aba completa "Aulas" para o Professor (gestão + histórico + presentes)
 * e para o Estudante (acesso rápido à aula ativa + histórico com status individual).
 */
export function LiveClassesModule({
  mode,
  student,
  onOpenStartModal,
}: {
  mode: 'admin' | 'student';
  student?: Student;
  onOpenStartModal?: () => void;
}) {
  const { state, endLiveClass, joinLiveClass } = usePortal();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [attendeesModalSession, setAttendeesModalSession] = useState<LiveClassSession | null>(null);
  const [cancelModalSession, setCancelModalSession] = useState<LiveClassSession | null>(null);
  const [endingId, setEndingId] = useState<string | null>(null);

  const sessions = state.liveClasses ?? [];
  const attendances = state.liveClassAttendances ?? [];
  const activeStudents = useMemo(
    () => state.students.filter((s) => s.status === 'active'),
    [state.students]
  );

  const hasLiveOrCountdown = sessions.some((s) => {
    const eff = getEffectiveLiveClassStatus(s, nowMs);
    return eff === 'countdown' || eff === 'live';
  });

  useEffect(() => {
    if (!hasLiveOrCountdown) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [hasLiveOrCountdown]);

  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => {
      const effA = getEffectiveLiveClassStatus(a, nowMs);
      const effB = getEffectiveLiveClassStatus(b, nowMs);
      const activeA = effA === 'countdown' || effA === 'live' ? 1 : 0;
      const activeB = effB === 'countdown' || effB === 'live' ? 1 : 0;
      if (activeA !== activeB) return activeB - activeA;
      return Date.parse(b.createdAt || b.startsAt) - Date.parse(a.createdAt || a.startsAt);
    });
  }, [sessions, nowMs]);

  const filteredSessions = useMemo(() => {
    return sortedSessions.filter((s) => {
      const eff = getEffectiveLiveClassStatus(s, nowMs);
      if (filter === 'all') return true;
      if (filter === 'active') return eff === 'countdown' || eff === 'live';
      return eff === filter;
    });
  }, [sortedSessions, filter, nowMs]);

  const stats = useMemo(() => {
    let liveCount = 0;
    let endedCount = 0;
    let cancelledCount = 0;
    let studentPresentCount = 0;

    for (const s of sortedSessions) {
      const eff = getEffectiveLiveClassStatus(s, nowMs);
      if (eff === 'countdown' || eff === 'live') liveCount += 1;
      else if (eff === 'ended') endedCount += 1;
      else if (eff === 'cancelled') cancelledCount += 1;

      if (
        eff !== 'cancelled' &&
        student &&
        attendances.some(
          (a) =>
            a.sessionId === s.id &&
            isPresentLiveAttendance(a) &&
            matchesStudentAttendance(a, student)
        )
      ) {
        studentPresentCount += 1;
      }
    }
    return { liveCount, endedCount, cancelledCount, studentPresentCount };
  }, [sortedSessions, nowMs, student, attendances]);

  const handleEndSession = async (sessionId: string) => {
    if (endingId) return;
    setEndingId(sessionId);
    try {
      await endLiveClass(sessionId);
    } finally {
      setEndingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Aulas ao Vivo
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8] mt-0.5">
            {mode === 'admin'
              ? 'Gerencie encontros ao vivo no Google Meet, acompanhe presentes em tempo real e consulte o histórico.'
              : 'Acesse as aulas ao vivo com o Prof. Felipe Henry e acompanhe seu histórico de presenças.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-full sm:w-48">
            <CustomSelect
              id="live-classes-status-filter"
              aria-label="Filtrar aulas por status"
              value={filter}
              onChange={(val) => setFilter(val as StatusFilter)}
              options={STATUS_FILTER_OPTIONS}
              className="w-full"
            />
          </div>

          {mode === 'admin' && onOpenStartModal && (
            <button
              type="button"
              onClick={onOpenStartModal}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-[#1B2436] border border-slate-200 dark:border-white/[0.12] text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center justify-center gap-2 ui-interactive cursor-pointer shrink-0"
            >
              <GoogleMeetIcon className="w-[18px] h-[18px] shrink-0" />
              <span>Iniciar Nova Aula</span>
            </button>
          )}
        </div>
      </div>

      {/* KPIs Compactos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Total de Aulas</div>
          <div className="text-2xl font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC] mt-1">
            {sortedSessions.length}
          </div>
        </div>
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Aulas Encerradas</div>
          <div className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {stats.endedCount}
          </div>
        </div>
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
            {mode === 'student' ? 'Minhas Presenças' : 'Em Andamento'}
          </div>
          <div className="text-2xl font-bold tabular-nums text-[#241EA8] dark:text-[#818CF8] mt-1">
            {mode === 'student' ? stats.studentPresentCount : stats.liveCount}
          </div>
        </div>
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Canceladas</div>
          <div className="text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {stats.cancelledCount}
          </div>
        </div>
      </div>

      {/* Lista Cronológica de Aulas */}
      {filteredSessions.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-[#1B2436] text-slate-400 dark:text-slate-500 flex items-center justify-center">
            <Video className="w-6 h-6" />
          </div>
          <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            Nenhuma aula encontrada neste filtro
          </div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] max-w-md mx-auto">
            {mode === 'admin'
              ? 'Clique em “Iniciar Nova Aula” para abrir uma sala do Google Meet com contagem regressiva e presença automática.'
              : 'Assim que o Prof. Felipe Henry iniciar uma aula ao vivo, ela aparecerá aqui e no topo do portal.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredSessions.map((session) => {
            const eff = getEffectiveLiveClassStatus(session, nowMs);
            const isActive = eff === 'countdown' || eff === 'live';
            const isCancelled = eff === 'cancelled';
            const sessionAtts = attendances
              .filter((a) => a.sessionId === session.id && isPresentLiveAttendance(a))
              .sort((a, b) => Date.parse(a.joinedAt) - Date.parse(b.joinedAt));
            const studentAtt = student
              ? sessionAtts.find((a) => matchesStudentAttendance(a, student))
              : undefined;

            const refIso = session.startedAt || session.startsAt || session.createdAt;
            const startHm = formatTimeHmBr(session.startedAt || session.startsAt || session.createdAt);
            const endHm = isCancelled
              ? '—'
              : isActive
                ? 'Em andamento'
                : formatTimeHmBr(session.endedAt);

            let durationLabel = '—';
            if (eff === 'countdown') {
              const rem = Math.max(0, Date.parse(session.startsAt) - nowMs);
              durationLabel = `Inicia em ${formatCountdownMmSs(rem)}`;
            } else if (eff === 'live') {
              const elap = Math.max(0, nowMs - Date.parse(session.startedAt || session.startsAt));
              durationLabel = formatElapsedTime(elap);
            } else if (eff === 'ended') {
              const mins =
                session.durationMinutes ??
                calculateDurationMinutes(session.startedAt || session.startsAt, session.endedAt);
              durationLabel = formatDurationPtBr(mins);
            }

            const safeMeetUrl = normalizeMeetUrl(session.meetUrl) || '#';
            const isExpanded = expandedSessionId === session.id;

            return (
              <article
                key={session.id}
                className={`bg-white dark:bg-[#111827] border rounded-2xl overflow-hidden ${
                  isActive
                    ? eff === 'live'
                      ? 'border-emerald-300 dark:border-emerald-500/40'
                      : 'border-indigo-300 dark:border-indigo-500/40'
                    : 'border-slate-200/80 dark:border-white/[0.08]'
                }`}
              >
                <div className="p-4 sm:p-5 space-y-3.5">
                  {/* Topo: Título, Status e Data */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={eff} />
                        <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 dark:text-[#94A3B8] tabular-nums">
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          {formatDateBr(refIso)}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] break-words">
                        {session.title}
                      </h3>
                    </div>

                    {/* Status Individual do Aluno OU Contador do Professor */}
                    <div className="shrink-0 flex flex-wrap items-center gap-2">
                      {mode === 'student' ? (
                        isCancelled ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 text-xs font-semibold text-amber-800 dark:text-amber-300">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            Aula cancelada
                          </span>
                        ) : studentAtt ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/50 text-xs font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Presença confirmada às {formatTimeHmBr(studentAtt.joinedAt)}
                          </span>
                        ) : eff === 'ended' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B2436] border border-slate-200 dark:border-white/[0.08] text-xs font-medium text-slate-600 dark:text-slate-300">
                            Sem registro de entrada
                          </span>
                        ) : null
                      ) : !isCancelled ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSessionId((curr) => (curr === session.id ? null : session.id))
                          }
                          className="min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-[#1B2436] hover:bg-slate-100 dark:hover:bg-[#243047] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 tabular-nums cursor-pointer ui-press"
                        >
                          <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>
                            {sessionAtts.length} de {activeStudents.length} presentes
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                          )}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Metadados de Horário e Duração */}
                  <div className="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50/90 dark:bg-[#0D1322] border border-slate-200/70 dark:border-white/[0.06] text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] flex items-center gap-1">
                        <Clock className="w-3 h-3 shrink-0" />
                        Início
                      </div>
                      <div className="font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums mt-0.5">
                        {startHm}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Término</div>
                      <div className="font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums mt-0.5 truncate">
                        {endHm}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] flex items-center gap-1">
                        <Timer className="w-3 h-3 shrink-0" />
                        Duração
                      </div>
                      <div className="font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums mt-0.5 truncate">
                        {durationLabel}
                      </div>
                    </div>
                  </div>

                  {/* Aviso claro de Cancelamento */}
                  {isCancelled && (
                    <div className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold">
                          Cancelada pelo Prof. Felipe Henry
                          {session.cancelledAt ? ` às ${formatTimeHmBr(session.cancelledAt)}` : ''}
                        </div>
                        {session.cancelReason && (
                          <p className="text-amber-800/90 dark:text-amber-200/90 leading-relaxed">
                            Motivo: {session.cancelReason}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Ações para aula ativa */}
                  {isActive && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {mode === 'student' ? (
                        <a
                          href={safeMeetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (student) void joinLiveClass(session, student);
                          }}
                          className={`w-full sm:w-auto min-h-[44px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer ui-interactive ${
                            studentAtt
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white'
                          }`}
                        >
                          {studentAtt ? (
                            <>
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>Presença confirmada • Reentrar na Aula</span>
                            </>
                          ) : (
                            <>
                              <GoogleMeetIcon className="w-5 h-5 shrink-0" />
                              <span>Entrar na Aula</span>
                            </>
                          )}
                        </a>
                      ) : (
                        <>
                          <a
                            href={safeMeetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#1B2436] hover:bg-slate-100 dark:hover:bg-[#243047] border border-slate-200 dark:border-white/[0.1] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-2 cursor-pointer"
                          >
                            <GoogleMeetIcon className="w-[18px] h-[18px] shrink-0" />
                            <span>Abrir Meet</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => setAttendeesModalSession(session)}
                            className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#1B2436] hover:bg-slate-100 dark:hover:bg-[#243047] border border-slate-200 dark:border-white/[0.1] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Users className="w-4 h-4 shrink-0" />
                            <span>Ver Presentes</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEndSession(session.id)}
                            disabled={endingId === session.id}
                            className="min-h-[44px] px-3.5 rounded-xl bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] hover:opacity-90 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                            <span>{endingId === session.id ? 'Encerrando...' : 'Encerrar Aula'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCancelModalSession(session)}
                            className="min-h-[44px] px-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Cancelar Aula</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Lista expansível de presentes (Professor) */}
                {mode === 'admin' && isExpanded && !isCancelled && (
                  <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200/80 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#0D1322]/80 space-y-2">
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Lista de presença registrada ({sessionAtts.length})
                    </div>
                    {sessionAtts.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        Nenhum aluno registrou entrada nesta aula.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {sessionAtts.map((att) => (
                          <div
                            key={att.id}
                            className="px-3 py-2 rounded-xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span className="truncate">{att.studentName}</span>
                            </span>
                            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                              {formatTimeHmBr(att.joinedAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {mode === 'admin' && (
        <>
          <LiveClassAttendeesModal
            open={Boolean(attendeesModalSession)}
            session={attendeesModalSession}
            attendances={attendances}
            activeStudents={activeStudents}
            onClose={() => setAttendeesModalSession(null)}
          />
          <CancelLiveClassModal
            open={Boolean(cancelModalSession)}
            session={cancelModalSession}
            onClose={() => setCancelModalSession(null)}
          />
        </>
      )}
    </div>
  );
}
