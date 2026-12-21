import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  Users,
  X,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import type {
  LiveClassAttendance,
  LiveClassCountdownMinutes,
  LiveClassSession,
  Student,
} from '../../types/academic';
import {
  LIVE_CLASS_COUNTDOWN_OPTIONS,
  formatTimeHmBr,
  isValidHttpsUrl,
  matchesStudentAttendance,
} from '../../utils/liveClassUtils';
import { useAnimatedPresence } from '../../utils/motionConfig';
import { GoogleMeetIcon } from '../common/GoogleMeetIcon';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1B2436] border border-slate-200 dark:border-white/[0.1] text-base sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';

/**
 * Wrapper padrão de modal rápido e 100% opaco (backdrop e painel como irmãos em z-[60]).
 */
export function FastOpaqueModal({
  open,
  onClose,
  ariaLabel,
  maxWidthClass = 'max-w-lg',
  children,
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  const { shouldRender, state } = useAnimatedPresence(open, 150);
  const [isAnimating, setIsAnimating] = useState(false);

  useEffect(() => {
    if (!shouldRender) {
      setIsAnimating(false);
      return;
    }
    setIsAnimating(true);
    const timer = window.setTimeout(() => setIsAnimating(false), 180);
    return () => window.clearTimeout(timer);
  }, [open, shouldRender]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!shouldRender) return null;

  const content = (
    <div
      className={`fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 opacity-100 no-print ${
        open ? '' : 'pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        data-state={state}
        onClick={onClose}
        aria-hidden="true"
        className={`absolute inset-0 bg-slate-950/75 backdrop-fade ${
          state === 'open' ? 'opacity-100' : 'opacity-0'
        } ${isAnimating ? 'gpu-animating' : ''}`}
      />
      <div
        data-state={state}
        className={`relative z-10 w-full ${maxWidthClass} bg-white dark:bg-[#111827] border-t sm:border border-slate-200 dark:border-white/[0.08] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] modal-panel ${
          isAnimating ? 'gpu-animating' : ''
        }`}
      >
        {children}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

/**
 * Modal do Prof. Felipe Henry para iniciar nova Aula ao Vivo (Google Meet).
 */
export function StartLiveClassModal({
  open,
  onClose,
  onStarted,
}: {
  open: boolean;
  onClose: () => void;
  onStarted?: (session: LiveClassSession) => void;
}) {
  const { state, startLiveClass } = usePortal();
  const [title, setTitle] = useState('');
  const [meetUrl, setMeetUrl] = useState('');
  const [countdownMinutes, setCountdownMinutes] = useState<LiveClassCountdownMinutes>(3);
  const [notifyByEmail, setNotifyByEmail] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const activeStudentsCount = state.students.filter((s) => s.status === 'active').length;

  useEffect(() => {
    if (open) {
      setErrorMsg('');
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Informe o título ou assunto da aula.');
      return;
    }
    if (!isValidHttpsUrl(meetUrl)) {
      setErrorMsg('Cole um link válido do Google Meet começando com https://');
      return;
    }

    setSubmitting(true);
    try {
      const res = await startLiveClass({
        title: trimmedTitle,
        meetUrl,
        countdownMinutes,
        notifyByEmail,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Não foi possível iniciar a aula.');
        return;
      }
      setTitle('');
      setMeetUrl('');
      setCountdownMinutes(3);
      setNotifyByEmail(true);
      onClose();
      if (res.session) {
        onStarted?.(res.session);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FastOpaqueModal open={open} onClose={onClose} ariaLabel="Iniciar Aula ao Vivo">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-[#1B2436] border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center shrink-0">
            <GoogleMeetIcon className="w-5 h-5 shrink-0" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              Iniciar Aula ao Vivo
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
              Aviso global no portal e presença automática pelo Google Meet
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar modal"
          className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1B2436] ui-press cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form
        id="start-live-class-form"
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 overflow-y-auto modal-scroll px-4 sm:px-6 py-5 space-y-4"
      >
        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div>
          <label
            htmlFor="live-class-title"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
          >
            Título / Assunto da Aula *
          </label>
          <input
            id="live-class-title"
            type="text"
            required
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex.: Revisão ENEM — Eletrodinâmica"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor="live-class-url"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
          >
            Link do Google Meet *
          </label>
          <input
            id="live-class-url"
            type="url"
            required
            value={meetUrl}
            onChange={(e) => setMeetUrl(e.target.value)}
            placeholder="https://meet.google.com/xxx-xxxx-xxx"
            className={INPUT_CLASS}
          />
          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-1">
            Ao clicar em “Entrar na Aula”, o aluno abre o Meet e tem a presença registrada automaticamente.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#241EA8] dark:text-[#818CF8]" />
              Contagem Regressiva para Início
            </span>
            <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              {countdownMinutes === 0 ? 'Início imediato' : `Inicia em ${countdownMinutes} min`}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Contagem regressiva">
            {LIVE_CLASS_COUNTDOWN_OPTIONS.map((mins) => {
              const selected = countdownMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setCountdownMinutes(mins)}
                  className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold border cursor-pointer ui-press ${
                    selected
                      ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white border-[#241EA8] dark:border-[#3B49DF] shadow-sm'
                      : 'bg-slate-50 dark:bg-[#1B2436] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.08] hover:border-[#241EA8]/40 dark:hover:border-[#818CF8]/40'
                  }`}
                >
                  {mins === 0 ? 'Agora' : `${mins} min`}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1322] border border-slate-200/80 dark:border-white/[0.08] cursor-pointer">
          <input
            type="checkbox"
            checked={notifyByEmail}
            onChange={(e) => setNotifyByEmail(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded accent-[#241EA8] dark:accent-[#3B49DF] shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#241EA8] dark:text-[#818CF8] shrink-0" />
              <span>Avisar todos os alunos ativos por e-mail</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5 leading-relaxed">
              Envia comunicado em cópia oculta para {activeStudentsCount} aluno(s) ativo(s) com o tema da aula e link do portal.
            </p>
          </div>
        </label>
      </form>

      <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0D1322] shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#243047] cursor-pointer ui-press"
        >
          Cancelar
        </button>
        <button
          type="submit"
          form="start-live-class-form"
          disabled={submitting}
          className="min-h-[44px] px-5 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer ui-interactive"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Iniciando...</span>
            </>
          ) : (
            <span>Iniciar Contagem e Avisar Turma</span>
          )}
        </button>
      </div>
    </FastOpaqueModal>
  );
}

/**
 * Modal de confirmação para Cancelar Aula ao Vivo com motivo opcional + aviso automático por e-mail.
 */
export function CancelLiveClassModal({
  open,
  session,
  onClose,
}: {
  open: boolean;
  session: LiveClassSession | null;
  onClose: () => void;
}) {
  const { cancelLiveClass } = usePortal();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setErrorMsg('');
    }
  }, [open]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || submitting) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await cancelLiveClass(session.id, reason);
      if (!res.ok) {
        setErrorMsg(res.error || 'Não foi possível cancelar a aula.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FastOpaqueModal open={open} onClose={onClose} ariaLabel="Cancelar Aula ao Vivo" maxWidthClass="max-w-md">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
            Cancelar Aula ao Vivo
          </h3>
          {session && (
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate mt-0.5">
              {session.title}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar modal"
          className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1B2436] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form id="cancel-live-class-form" onSubmit={handleConfirm} className="px-4 sm:px-6 py-5 space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
          O aviso de aula será removido imediatamente, todos os alunos ativos serão notificados por e-mail e o cancelamento ficará registrado na aba <strong>Aulas</strong> sem contabilizar falta.
        </div>

        <div>
          <label
            htmlFor="cancel-live-reason"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
          >
            Motivo do cancelamento (opcional)
          </label>
          <textarea
            id="cancel-live-reason"
            rows={3}
            maxLength={280}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex.: Imprevisto técnico — nova data será informada"
            className={`${INPUT_CLASS} min-h-[88px] resize-none`}
          />
        </div>
      </form>

      <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0D1322] pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#243047] cursor-pointer"
        >
          Voltar
        </button>
        <button
          type="submit"
          form="cancel-live-class-form"
          disabled={submitting}
          className="min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Cancelando...</span>
            </>
          ) : (
            <span>Confirmar Cancelamento</span>
          )}
        </button>
      </div>
    </FastOpaqueModal>
  );
}

/**
 * Modal de lista de presentes em tempo real para o Prof. Felipe Henry.
 */
export function LiveClassAttendeesModal({
  open,
  session,
  attendances,
  activeStudents,
  onClose,
}: {
  open: boolean;
  session: LiveClassSession | null;
  attendances: LiveClassAttendance[];
  activeStudents: Student[];
  onClose: () => void;
}) {
  const sessionAtts = session
    ? attendances
        .filter((a) => a.sessionId === session.id && a.status === 'presente')
        .sort((a, b) => Date.parse(a.joinedAt) - Date.parse(b.joinedAt))
    : [];

  const pendingStudents = activeStudents.filter(
    (st) => !sessionAtts.some((a) => matchesStudentAttendance(a, st))
  );

  return (
    <FastOpaqueModal open={open} onClose={onClose} ariaLabel="Lista de presentes na aula">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              Presença na Aula
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate tabular-nums">
              {sessionAtts.length} de {activeStudents.length} aluno(s) ativo(s) presente(s)
              {session ? ` · ${session.title}` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar lista de presentes"
          className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1B2436] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto modal-scroll px-4 sm:px-6 py-5 space-y-5">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Presença confirmada ({sessionAtts.length})</span>
          </div>
          {sessionAtts.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1322] border border-slate-200/80 dark:border-white/[0.06] text-xs text-slate-500 dark:text-[#94A3B8] text-center">
              Nenhum aluno clicou em “Entrar na Aula” ainda.
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
              {sessionAtts.map((att) => (
                <div
                  key={att.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-[#111827]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {att.studentName}
                    </span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                    Entrou às {formatTimeHmBr(att.joinedAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {pendingStudents.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-[#94A3B8]">
              {session?.status === 'ended'
                ? `Sem registro de entrada (${pendingStudents.length})`
                : `Aguardando entrada (${pendingStudents.length})`}
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
              {pendingStudents.map((st) => (
                <div
                  key={st.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-slate-50/60 dark:bg-[#0D1322]/60"
                >
                  <span className="text-sm text-slate-600 dark:text-slate-300 truncate">
                    {st.fullName.replace(' (Demo)', '')}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                    {session?.status === 'ended' ? 'Ausente' : 'Pendente'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </FastOpaqueModal>
  );
}
