import React, { useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import type {
  QuestionBankItem,
  QuestionOptionLetter,
  StudentQuestionRecord,
} from '../../types/academic';
import { cleanContextMarkdownImages, isSafeHttpUrl } from '../../utils/questionBankUtils';
import { RowActionsMenu } from './RowActionsMenu';

const DIFFICULTY_STYLES: Record<QuestionBankItem['difficulty'], string> = {
  Fácil:
    'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25',
  Média:
    'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25',
  Difícil:
    'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/25',
};

const AREA_STYLES: Record<QuestionBankItem['area'], string> = {
  Linguagens:
    'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/25',
  Humanas:
    'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25',
  Natureza:
    'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25',
  Matemática:
    'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/25',
};

export interface QuestionCardRendererProps {
  question: QuestionBankItem;
  mode: 'admin' | 'student-solve' | 'student-review';
  /** No modo aluno: registro existente (pendente ou respondido) */
  studentRecord?: StudentQuestionRecord | null;
  isAssignedByProfessor?: boolean;
  /** Callback de lightbox ao clicar em imagem oficial */
  onOpenImage?: (image: { label: string; dataUrl: string }) => void;
  /** Ações administrativas */
  onSendToStudent?: (question: QuestionBankItem) => void;
  onDeleteQuestion?: (question: QuestionBankItem) => void;
  menuOpen?: boolean;
  onToggleMenu?: () => void;
  onCloseMenu?: () => void;
  /** Callback de confirmação de resposta no portal do aluno */
  onSubmitAnswer?: (
    question: QuestionBankItem,
    selectedOption: QuestionOptionLetter
  ) => Promise<void> | void;
}

export function QuestionCardRenderer({
  question,
  mode,
  studentRecord,
  isAssignedByProfessor = false,
  onOpenImage,
  onSendToStudent,
  onDeleteQuestion,
  menuOpen = false,
  onToggleMenu,
  onCloseMenu,
  onSubmitAnswer,
}: QuestionCardRendererProps) {
  const [showSolutionAdmin, setShowSolutionAdmin] = useState(false);
  const [selectedOption, setSelectedOption] = useState<QuestionOptionLetter | null>(
    studentRecord?.selectedOption ?? null
  );
  const [submittedRecord, setSubmittedRecord] = useState<{
    selectedOption: QuestionOptionLetter;
    isCorrect: boolean;
  } | null>(
    mode === 'student-review' && studentRecord?.selectedOption
      ? {
          selectedOption: studentRecord.selectedOption,
          isCorrect: Boolean(studentRecord.isCorrect),
        }
      : null
  );
  const [submitting, setSubmitting] = useState(false);

  const safeFiles = (question.files ?? []).filter(isSafeHttpUrl);
  const cleanedContext = cleanContextMarkdownImages(question.contextText || '');

  const isAnswered =
    mode === 'student-review' ||
    Boolean(submittedRecord) ||
    Boolean(studentRecord?.selectedOption);
  const effectiveSelected =
    submittedRecord?.selectedOption ?? studentRecord?.selectedOption ?? selectedOption;
  const effectiveIsCorrect =
    submittedRecord?.isCorrect ??
    (studentRecord?.selectedOption ? Boolean(studentRecord.isCorrect) : null);

  const revealAnswerKey = mode === 'admin' ? showSolutionAdmin : isAnswered;

  const handleConfirmAnswer = async () => {
    if (!selectedOption || submitting || isAnswered || !onSubmitAnswer) return;
    setSubmitting(true);
    try {
      await onSubmitAnswer(question, selectedOption);
      setSubmittedRecord({
        selectedOption,
        isCorrect: selectedOption === question.correctOption,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <article className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0 shadow-xs dark:shadow-none">
      {/* Cabeçalho de metadados */}
      <div className="flex items-start justify-between gap-3 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {question.source === 'enem_oficial' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 dark:bg-white/[0.06] dark:text-slate-200 dark:border-white/[0.1]">
              <BookOpenCheck className="w-3.5 h-3.5 shrink-0 text-[#241EA8] dark:text-[#818CF8]" />
              <span>ENEM {question.examYear ?? 'Oficial'}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 text-[#241EA8] border border-indigo-200/80 dark:bg-[#3B49DF]/20 dark:text-[#A5B4FC] dark:border-[#3B49DF]/35">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>IA Inédita</span>
            </span>
          )}

          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${AREA_STYLES[question.area]}`}
          >
            {question.area}
          </span>

          <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-50 text-slate-600 border border-slate-200/80 dark:bg-[#1B2436] dark:text-slate-300 dark:border-white/[0.08] max-w-[200px] truncate">
            {question.subject}
          </span>

          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${DIFFICULTY_STYLES[question.difficulty]}`}
          >
            {question.difficulty}
          </span>

          {mode === 'student-solve' && isAssignedByProfessor && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-600 text-white dark:bg-[#3B49DF]">
              Lista do Professor
            </span>
          )}

          {mode === 'student-review' && effectiveIsCorrect !== null && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                effectiveIsCorrect
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                  : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
              }`}
            >
              {effectiveIsCorrect ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Acerto</span>
                </>
              ) : (
                <>
                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Erro</span>
                </>
              )}
            </span>
          )}
        </div>

        {mode === 'admin' && onDeleteQuestion && onToggleMenu && onCloseMenu && (
          <div className="shrink-0">
            <RowActionsMenu
              label={`Ações para questão ${question.topic || question.id}`}
              isOpen={menuOpen}
              onToggle={onToggleMenu}
              onClose={onCloseMenu}
              items={[
                ...(onSendToStudent
                  ? [
                      {
                        id: 'send',
                        label: 'Enviar para aluno',
                        icon: <Send className="w-4 h-4" />,
                        onClick: () => onSendToStudent(question),
                      },
                    ]
                  : []),
                {
                  id: 'delete',
                  label: 'Excluir do banco',
                  icon: <Trash2 className="w-4 h-4" />,
                  tone: 'danger' as const,
                  onClick: () => onDeleteQuestion(question),
                },
              ]}
            />
          </div>
        )}
      </div>

      {/* Assunto / Título */}
      {question.topic && (
        <div className="text-xs font-semibold text-slate-600 dark:text-[#94A3B8] break-words">
          {question.topic}
        </div>
      )}

      {/* Texto-base / Suporte */}
      {cleanedContext && (
        <div className="rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-white/[0.06] p-3.5 sm:p-4 text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line break-words">
          {cleanedContext}
        </div>
      )}

      {/* Imagens oficiais da questão (quando houver) */}
      {safeFiles.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {safeFiles.map((url, idx) => (
            <button
              key={`${question.id}-img-${idx}`}
              type="button"
              onClick={() =>
                onOpenImage?.({
                  label: `${question.topic || question.id} — Imagem ${idx + 1}`,
                  dataUrl: url,
                })
              }
              className="group relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1220] p-2 text-left cursor-pointer"
              aria-label={`Ampliar imagem ${idx + 1} da questão`}
            >
              <img
                src={url}
                alt={`Imagem ${idx + 1} da questão ${question.topic || question.id}`}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full max-h-72 object-contain rounded-lg mx-auto"
              />
              <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-[#94A3B8] group-hover:text-[#241EA8] dark:group-hover:text-[#818CF8]">
                <ZoomIn className="w-3.5 h-3.5" />
                <span>Toque para ampliar</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Enunciado */}
      <p className="text-sm sm:text-[15px] font-semibold text-[#0F172A] dark:text-[#F8FAFC] leading-relaxed whitespace-pre-line break-words">
        {question.statement}
      </p>

      {/* Alternativas A–E */}
      <div className="space-y-2">
        {question.options.map((opt) => {
          const isCorrectLetter = opt.letter === question.correctOption;
          const isSelectedLetter = effectiveSelected === opt.letter;
          const optSafeImage = isSafeHttpUrl(opt.file) ? opt.file : null;

          let optionToneClass =
            'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436]/45 text-slate-800 dark:text-slate-100';
          let badgeToneClass =
            'bg-slate-100 dark:bg-[#1B2436] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/[0.1]';

          if (revealAnswerKey) {
            if (isCorrectLetter) {
              optionToneClass =
                'border-emerald-400 dark:border-emerald-500/60 bg-emerald-50/90 dark:bg-emerald-500/12 text-emerald-950 dark:text-emerald-100';
              badgeToneClass = 'bg-emerald-600 text-white border-emerald-600';
            } else if (isSelectedLetter && !isCorrectLetter) {
              optionToneClass =
                'border-rose-400 dark:border-rose-500/60 bg-rose-50/90 dark:bg-rose-500/12 text-rose-950 dark:text-rose-100';
              badgeToneClass = 'bg-rose-600 text-white border-rose-600';
            }
          } else if (mode === 'student-solve' && isSelectedLetter) {
            optionToneClass =
              'border-[#241EA8] dark:border-[#3B49DF] bg-indigo-50/80 dark:bg-[#3B49DF]/20 text-[#0F172A] dark:text-white';
            badgeToneClass =
              'bg-[#241EA8] dark:bg-[#3B49DF] text-white border-[#241EA8] dark:border-[#3B49DF]';
          }

          if (mode === 'student-solve') {
            return (
              <button
                key={opt.letter}
                type="button"
                disabled={isAnswered || submitting}
                onClick={() => setSelectedOption(opt.letter)}
                aria-pressed={isSelectedLetter}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-start gap-3 color-transition ${optionToneClass} ${
                  isAnswered
                    ? 'cursor-default'
                    : 'hover:border-[#241EA8]/60 dark:hover:border-[#3B49DF]/70 cursor-pointer'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5 ${badgeToneClass}`}
                >
                  {opt.letter}
                </span>
                <div className="flex-1 min-w-0 space-y-2">
                  <span className="block text-sm leading-relaxed break-words">{opt.text}</span>
                  {optSafeImage && (
                    <img
                      src={optSafeImage}
                      alt={`Imagem da alternativa ${opt.letter}`}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="max-h-40 rounded-lg border border-slate-200 dark:border-white/10 bg-white p-1"
                    />
                  )}
                </div>
              </button>
            );
          }

          return (
            <div
              key={opt.letter}
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border flex items-start gap-3 ${optionToneClass}`}
            >
              <span
                className={`w-7 h-7 rounded-lg font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5 ${badgeToneClass}`}
              >
                {opt.letter}
              </span>
              <div className="flex-1 min-w-0 space-y-2">
                <span className="block text-sm leading-relaxed break-words">{opt.text}</span>
                {optSafeImage && (
                  <img
                    src={optSafeImage}
                    alt={`Imagem da alternativa ${opt.letter}`}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="max-h-40 rounded-lg border border-slate-200 dark:border-white/10 bg-white p-1"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Feedback imediato no modo aluno */}
      {mode === 'student-solve' && !isAnswered && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
          <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
            {selectedOption
              ? `Alternativa ${selectedOption} selecionada.`
              : 'Selecione uma alternativa (A–E) para confirmar.'}
          </span>
          <button
            type="button"
            disabled={!selectedOption || submitting}
            onClick={() => void handleConfirmAnswer()}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold inline-flex items-center justify-center gap-2 ui-interactive cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Salvando...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirmar Resposta</span>
              </>
            )}
          </button>
        </div>
      )}

      {mode === 'student-solve' && isAnswered && effectiveIsCorrect !== null && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 text-sm font-semibold ${
            effectiveIsCorrect
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-200'
              : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-200'
          }`}
        >
          {effectiveIsCorrect ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <XCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
          )}
          <div>
            {effectiveIsCorrect
              ? `Resposta correta! Você acertou marcando a alternativa ${effectiveSelected}.`
              : `Você marcou a alternativa ${effectiveSelected}, mas o gabarito oficial é a alternativa ${question.correctOption}.`}
          </div>
        </div>
      )}

      {/* Rodapé de ações do Professor */}
      {mode === 'admin' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => setShowSolutionAdmin((prev) => !prev)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 hover:bg-slate-100 dark:bg-[#1B2436]/70 dark:hover:bg-[#1B2436] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-2 ui-press cursor-pointer"
          >
            {showSolutionAdmin ? (
              <>
                <EyeOff className="w-4 h-4 text-slate-500 dark:text-[#94A3B8]" />
                <span>Ocultar gabarito e resolução</span>
              </>
            ) : (
              <>
                <Eye className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
                <span>Ver gabarito e resolução</span>
              </>
            )}
          </button>

          {onSendToStudent && (
            <button
              type="button"
              onClick={() => onSendToStudent(question)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold inline-flex items-center gap-2 ui-interactive cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enviar para aluno</span>
            </button>
          )}
        </div>
      )}

      {/* Resolução comentada passo a passo */}
      {revealAnswerKey && (
        <div className="rounded-xl bg-indigo-50/70 dark:bg-[#1B2436]/70 border border-indigo-200/80 dark:border-[#3B49DF]/30 p-3.5 sm:p-4 space-y-1.5">
          <div className="text-xs font-bold text-[#241EA8] dark:text-[#A5B4FC]">
            Gabarito: Alternativa {question.correctOption} — Resolução Comentada
          </div>
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line break-words">
            {question.explanation || `Alternativa correta: ${question.correctOption}.`}
          </p>
        </div>
      )}
    </article>
  );
}
