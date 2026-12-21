import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Square, Users, XCircle } from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import type { Student } from '../../types/academic';
import {
  formatCountdownMmSs,
  formatElapsedTime,
  getActiveLiveClass,
  getEffectiveLiveClassStatus,
  isPresentLiveAttendance,
  matchesStudentAttendance,
  normalizeMeetUrl,
} from '../../utils/liveClassUtils';
import { GoogleMeetIcon } from '../common/GoogleMeetIcon';
import { CancelLiveClassModal, LiveClassAttendeesModal } from './LiveClassModals';

/**
 * Banner global fixo no topo da área de conteúdo (visível em todas as abas).
 * Exibe contagem regressiva sincronizada, transição automática para "AULA AO VIVO AGORA",
 * botão "Entrar na Aula" com registro automático de presença (aluno) e controles exclusivos (professor).
 */
export function LiveClassBanner({
  mode,
  student,
}: {
  mode: 'admin' | 'student';
  student?: Student;
}) {
  const { state, activateLiveClassNow, endLiveClass, joinLiveClass } = usePortal();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [ending, setEnding] = useState(false);
  const [attendeesOpen, setAttendeesOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const transitionedIdsRef = useRef<Set<string>>(new Set());

  const activeSession = getActiveLiveClass(state.liveClasses ?? [], nowMs);

  // Relógio sincronizado de 1 segundo somente enquanto houver aula ativa
  useEffect(() => {
    if (!activeSession) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeSession?.id]);

  // Transição automática de "countdown" -> "live" ao zerar o cronômetro
  useEffect(() => {
    if (!activeSession) return;
    if (
      activeSession.status === 'countdown' &&
      getEffectiveLiveClassStatus(activeSession, nowMs) === 'live' &&
      !transitionedIdsRef.current.has(activeSession.id)
    ) {
      transitionedIdsRef.current.add(activeSession.id);
      void activateLiveClassNow(activeSession.id);
    }
  }, [activeSession, nowMs, activateLiveClassNow]);

  if (!activeSession) return null;

  const effectiveStatus = getEffectiveLiveClassStatus(activeSession, nowMs);
  const isCountdown = effectiveStatus === 'countdown';
  const startsMs = Date.parse(activeSession.startsAt);
  const startedMs = Date.parse(activeSession.startedAt || activeSession.startsAt);
  const remainingMs = Math.max(0, startsMs - nowMs);
  const elapsedMs = Math.max(0, nowMs - startedMs);

  const safeMeetUrl = normalizeMeetUrl(activeSession.meetUrl) || '#';
  const activeStudents = state.students.filter((s) => s.status === 'active');
  const sessionAttendances = (state.liveClassAttendances ?? []).filter(
    (a) => a.sessionId === activeSession.id && isPresentLiveAttendance(a)
  );
  const studentAttendance = student
    ? sessionAttendances.find((a) => matchesStudentAttendance(a, student))
    : undefined;

  const handleEndClass = async () => {
    if (ending) return;
    setEnding(true);
    try {
      await endLiveClass(activeSession.id);
    } finally {
      setEnding(false);
    }
  };

  const handleStudentJoin = () => {
    if (!student) return;
    void joinLiveClass(activeSession, student);
  };

  return (
    <>
      <section
        aria-label="Aviso de aula ao vivo"
        className={`no-print print:hidden rounded-2xl border p-3.5 sm:p-4 mb-5 ${
          isCountdown
            ? 'bg-indigo-50/90 dark:bg-[#151D35] border-indigo-200/90 dark:border-indigo-500/30'
            : 'bg-emerald-50/90 dark:bg-[#0D211B] border-emerald-200/90 dark:border-emerald-500/30'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          {/* Informações da Aula + Cronômetro */}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {isCountdown ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#241EA8]/10 dark:bg-[#3B49DF]/25 text-[#241EA8] dark:text-[#A5B4FC] text-[11px] font-bold tracking-wide uppercase">
                  <span className="w-2 h-2 rounded-full bg-[#3B49DF] animate-pulse shrink-0" />
                  INICIANDO EM BREVE
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold tracking-wide uppercase">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  AULA AO VIVO AGORA
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" />
                {isCountdown
                  ? `A aula começa em ${formatCountdownMmSs(remainingMs)}`
                  : `Em andamento há ${formatElapsedTime(elapsedMs)}`}
              </span>

              {mode === 'admin' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/80 dark:bg-[#111827]/80 border border-slate-200/80 dark:border-white/[0.08] text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  {sessionAttendances.length} de {activeStudents.length} presentes
                </span>
              )}
            </div>

            <div className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              {activeSession.title}
            </div>
          </div>

          {/* Ações */}
          {mode === 'student' ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={safeMeetUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleStudentJoin}
                className={`w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2.5 ui-interactive cursor-pointer ${
                  studentAttendance
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-[#1B2436] text-[#0F172A] dark:text-[#F8FAFC] border border-slate-200 dark:border-white/[0.12] shadow-sm'
                }`}
              >
                {studentAttendance ? (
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
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAttendeesOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-[#1B2436] border border-slate-200 dark:border-white/[0.1] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer ui-press"
              >
                <Users className="w-4 h-4 shrink-0" />
                <span>Ver Presentes</span>
              </button>

              <a
                href={safeMeetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-[#1B2436] border border-slate-200 dark:border-white/[0.1] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-2 cursor-pointer ui-press"
              >
                <GoogleMeetIcon className="w-[18px] h-[18px] shrink-0" />
                <span>Abrir Meet</span>
              </a>

              <button
                type="button"
                onClick={handleEndClass}
                disabled={ending}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] hover:opacity-90 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ui-press"
              >
                <Square className="w-3.5 h-3.5 shrink-0 fill-current" />
                <span>{ending ? 'Encerrando...' : 'Encerrar Aula'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="min-h-[44px] px-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ui-press"
              >
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Cancelar Aula</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {mode === 'admin' && (
        <>
          <LiveClassAttendeesModal
            open={attendeesOpen}
            session={activeSession}
            attendances={state.liveClassAttendances ?? []}
            activeStudents={activeStudents}
            onClose={() => setAttendeesOpen(false)}
          />
          <CancelLiveClassModal
            open={cancelOpen}
            session={activeSession}
            onClose={() => setCancelOpen(false)}
          />
        </>
      )}
    </>
  );
}
