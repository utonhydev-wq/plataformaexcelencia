import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mail,
  X,
  ZoomIn,
} from 'lucide-react';
import { ESSAY_DIAGNOSTIC_CRITERIA } from '../../data/curriculumCatalog';
import { deleteEssayAsset, uploadEssayAsset } from '../../lib/firebase';
import { sendPortalEmailNotification } from '../../services/emailService';
import type { Essay, Student } from '../../types/academic';
import { calculateEssayDelayDays, calculateEssayTotalScore } from '../../utils/academicMetrics';
import { compressEssayImage, formatFileSizeKb } from '../../utils/imageCompressor';
import {
  clampIntFromInput,
  sanitizeDigitsInput,
} from '../../utils/numericInputUtils';
import { CustomSelect } from '../CustomSelect';
import { SlideOverDrawer } from '../common/SlideOverDrawer';

function ClampedIntInput({
  value,
  min,
  max,
  ariaLabel,
  className,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  ariaLabel: string;
  className: string;
  onCommit: (next: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      aria-label={ariaLabel}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => setText(sanitizeDigitsInput(e.target.value, String(max).length))}
      onBlur={() => {
        setFocused(false);
        const clamped = clampIntFromInput(text, min, max, min);
        setText(String(clamped));
        onCommit(clamped);
      }}
      className={className}
    />
  );
}

type CompKey = 'c1' | 'c2' | 'c3' | 'c4' | 'c5';

const COMP_KEYS: readonly CompKey[] = ['c1', 'c2', 'c3', 'c4', 'c5'] as const;

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-base sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';

const TEXTAREA_CLASS =
  'w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-base sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';

const COMP_SLIDER_META: readonly { id: CompKey; label: string }[] = [
  { id: 'c1', label: 'C1 — Norma culta' },
  { id: 'c2', label: 'C2 — Tema e repertório' },
  { id: 'c3', label: 'C3 — Projeto de texto' },
  { id: 'c4', label: 'C4 — Coesão textual' },
  { id: 'c5', label: 'C5 — Proposta de intervenção' },
];

interface CompetencySlidersProps {
  scores: Record<CompKey, number>;
  previewTotal: number;
  onChangeScore: (key: CompKey, value: number) => void;
}

const CompetencySlidersSection = memo(function CompetencySlidersSection({
  scores,
  previewTotal,
  onChangeScore,
}: CompetencySlidersProps) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090E1A]/50 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Notas por Competência (C1–C5)
        </span>
        <span className="font-mono text-sm font-extrabold text-[#241EA8] dark:text-[#818CF8] tabular-nums shrink-0">
          Total: {previewTotal}/1000
        </span>
      </div>
      <div className="space-y-3">
        {COMP_SLIDER_META.map((comp) => {
          const val = scores[comp.id];
          return (
            <div key={comp.id} className="grid grid-cols-12 items-center gap-3">
              <label
                htmlFor={`es-slider-${comp.id}`}
                className="col-span-12 sm:col-span-5 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {comp.label}
              </label>
              <input
                id={`es-slider-${comp.id}`}
                type="range"
                min={0}
                max={200}
                step={20}
                value={val}
                onChange={(e) => onChangeScore(comp.id, Number(e.target.value))}
                className="col-span-8 sm:col-span-5 h-2 cursor-pointer"
              />
              <ClampedIntInput
                ariaLabel={`Nota numérica ${comp.label}`}
                min={0}
                max={200}
                value={val}
                onCommit={(n) => onChangeScore(comp.id, n)}
                className="col-span-4 sm:col-span-2 min-h-[44px] sm:min-h-[38px] px-2 py-1 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-right font-mono text-base sm:text-xs font-bold tabular-nums"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
});

interface EssayUploadSectionProps {
  essayImages: Essay['essayImages'];
  correctionFileName?: string;
  correctionFileUrl?: string;
  correctionStoragePath?: string;
  correctionFileSizeBytes?: number;
  isUploadingAsset: boolean;
  uploadError: string | null;
  onDropFiles: (files: FileList | null, target: 'essay' | 'correction') => void;
  onRemoveEssayImage: (id: string, storagePath?: string) => void;
  onRemoveCorrectionFile: () => void;
  onPreviewImage: (img: { label: string; dataUrl: string }) => void;
}

const EssayUploadSection = memo(function EssayUploadSection({
  essayImages,
  correctionFileName,
  correctionFileUrl,
  correctionFileSizeBytes,
  isUploadingAsset,
  uploadError,
  onDropFiles,
  onRemoveEssayImage,
  onRemoveCorrectionFile,
  onPreviewImage,
}: EssayUploadSectionProps) {
  const [isDraggingEssay, setIsDraggingEssay] = useState(false);
  const [isDraggingCorrection, setIsDraggingCorrection] = useState(false);

  const isCorrectionImage = Boolean(
    correctionFileUrl &&
      (correctionFileUrl.startsWith('data:image/') ||
        /\.(jpg|jpeg|png|webp)(\?|$)/i.test(correctionFileName || ''))
  );

  return (
    <div className="space-y-3">
      <div className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
        Fotos da Redação Manuscrita &amp; Correção
      </div>

      <label
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingEssay(true);
        }}
        onDragLeave={() => setIsDraggingEssay(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingEssay(false);
          onDropFiles(e.dataTransfer.files, 'essay');
        }}
        className={`flex flex-col items-center justify-center text-center p-4 sm:p-5 rounded-2xl border-2 border-dashed color-transition cursor-pointer ${
          isDraggingEssay
            ? 'border-[#241EA8] dark:border-[#3B49DF] bg-[#241EA8]/5 dark:bg-[#3B49DF]/10'
            : 'border-slate-300 dark:border-white/[0.12] bg-slate-50/60 dark:bg-[#1B2436]/50 hover:border-[#241EA8] dark:hover:border-[#3B49DF]'
        }`}
      >
        {isUploadingAsset ? (
          <Loader2 className="w-6 h-6 text-[#241EA8] dark:text-[#818CF8] mb-1.5 animate-spin" />
        ) : (
          <ImageIcon className="w-6 h-6 text-[#241EA8] dark:text-[#818CF8] mb-1.5" />
        )}
        <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
          {isUploadingAsset
            ? 'Otimizando imagem...'
            : 'Arraste a foto da redação ou clique para enviar'}
        </span>
        <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
          JPG, PNG ou WebP · compressão automática preservando a nitidez da escrita
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          multiple
          disabled={isUploadingAsset}
          className="sr-only"
          onChange={(e) => {
            onDropFiles(e.target.files, 'essay');
            e.target.value = '';
          }}
        />
      </label>

      {essayImages.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {essayImages.map((img) => (
            <div
              key={img.id}
              className="relative group min-w-0 rounded-xl border border-slate-200 dark:border-white/[0.08] overflow-hidden bg-slate-100 dark:bg-[#1B2436]"
            >
              <button
                type="button"
                onClick={() => onPreviewImage({ label: img.label, dataUrl: img.dataUrl })}
                title="Ampliar foto para conferir nitidez"
                className="relative block w-full aspect-[4/3] cursor-pointer"
              >
                <img
                  src={img.dataUrl}
                  alt={img.label}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-950/75 text-[10px] font-medium text-white opacity-95 group-hover:opacity-100 transition-opacity duration-200">
                  <ZoomIn className="w-3 h-3" />
                  Conferir
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRemoveEssayImage(img.id, img.storagePath)}
                aria-label={`Remover foto ${img.label}`}
                className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-slate-950/75 text-white inline-flex items-center justify-center hover:bg-red-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <div className="px-2 py-1 flex items-center justify-between gap-1.5 text-[10px] text-slate-600 dark:text-slate-300 bg-white/95 dark:bg-[#111827]/95">
                <span className="truncate min-w-0">{img.label}</span>
                {img.sizeBytes ? (
                  <span className="shrink-0 font-semibold text-slate-500 dark:text-slate-400">
                    {formatFileSizeKb(img.sizeBytes)}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      <label
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingCorrection(true);
        }}
        onDragLeave={() => setIsDraggingCorrection(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingCorrection(false);
          onDropFiles(e.dataTransfer.files, 'correction');
        }}
        className={`flex items-center justify-between gap-3 px-4 py-3 min-h-[44px] rounded-xl border border-dashed cursor-pointer color-transition ${
          isDraggingCorrection
            ? 'border-[#241EA8] bg-[#241EA8]/5'
            : 'border-slate-300 dark:border-white/[0.12] bg-slate-50/40 dark:bg-[#1B2436]/40'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {isCorrectionImage && correctionFileUrl ? (
            <button
              type="button"
              onClick={(ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                onPreviewImage({
                  label: correctionFileName || 'Folha corrigida',
                  dataUrl: correctionFileUrl,
                });
              }}
              title="Ampliar foto corrigida para conferir nitidez"
              className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.1] shrink-0 cursor-pointer"
            >
              <img
                src={correctionFileUrl}
                alt={correctionFileName || 'Folha corrigida'}
                className="w-full h-full object-cover"
              />
            </button>
          ) : isUploadingAsset ? (
            <Loader2 className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8] shrink-0 animate-spin" />
          ) : (
            <FileText className="w-4 h-4 text-slate-500 shrink-0" />
          )}
          <div className="min-w-0">
            <span className="block text-xs text-slate-700 dark:text-slate-300 truncate">
              {isUploadingAsset
                ? 'Otimizando imagem...'
                : correctionFileName
                  ? `Folha corrigida: ${correctionFileName}`
                  : 'Anexar folha corrigida / espelho em imagem ou PDF (opcional)'}
            </span>
            {correctionFileName && correctionFileSizeBytes ? (
              <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                Otimizado · {formatFileSizeKb(correctionFileSizeBytes)}
                {correctionFileUrl?.startsWith('data:image/')
                  ? ' · toque na miniatura para ampliar'
                  : ''}
              </span>
            ) : null}
          </div>
        </div>
        {correctionFileName ? (
          <button
            type="button"
            onClick={(ev) => {
              ev.preventDefault();
              onRemoveCorrectionFile();
            }}
            className="min-h-[44px] px-2 text-xs font-semibold text-red-600 dark:text-red-400 shrink-0 cursor-pointer"
          >
            Remover
          </button>
        ) : (
          <span className="text-xs font-semibold text-[#241EA8] dark:text-[#818CF8] shrink-0">
            Selecionar
          </span>
        )}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*,application/pdf"
          disabled={isUploadingAsset}
          className="sr-only"
          onChange={(e) => {
            onDropFiles(e.target.files, 'correction');
            e.target.value = '';
          }}
        />
      </label>

      {uploadError && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {uploadError}
        </p>
      )}
    </div>
  );
});

interface DiagnosticsSectionProps {
  diagnostics: Record<CompKey, Record<string, number>>;
  competencyNotes: Record<CompKey, string>;
  onChangeDiagnostic: (comp: CompKey, criterion: string, value: number) => void;
  onChangeNote: (comp: CompKey, note: string) => void;
}

/**
 * Grade de desvios por competência (C1–C5) SEM scroll interno (scroll-trap eliminado):
 * expande naturalmente no único scroll do modal, usando abas C1–C5 para altura compacta.
 */
const DiagnosticsSection = memo(function DiagnosticsSection({
  diagnostics,
  competencyNotes,
  onChangeDiagnostic,
  onChangeNote,
}: DiagnosticsSectionProps) {
  const [activeTab, setActiveTab] = useState<CompKey>('c1');
  const activeCriteria = ESSAY_DIAGNOSTIC_CRITERIA[activeTab];
  const activeMap = diagnostics[activeTab];

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Desvios por Competência ({activeTab.toUpperCase()})
        </span>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Competências para desvios">
          {COMP_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={activeTab === k}
              onClick={() => setActiveTab(k)}
              className={`min-h-[36px] min-w-[40px] px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer color-transition ${
                activeTab === k
                  ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white'
                  : 'bg-slate-100 dark:bg-[#1B2436] text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-[#232F46]'
              }`}
            >
              {k.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Expansão natural sem altura fixa nem barra de rolagem dupla dentro do modal */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {activeCriteria.map((crit) => {
          const val = activeMap[crit] ?? 0;
          return (
            <div
              key={crit}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 min-w-0 rounded-xl border border-slate-200 dark:border-white/[0.08] text-xs"
            >
              <span className="truncate min-w-0 text-slate-700 dark:text-slate-300" title={crit}>
                {crit}
              </span>
              <ClampedIntInput
                min={0}
                max={20}
                ariaLabel={`Ocorrências de ${crit}`}
                value={val}
                onCommit={(n) => onChangeDiagnostic(activeTab, crit, n)}
                className="w-14 shrink-0 min-h-[40px] sm:min-h-[34px] px-2 py-1 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-right font-mono text-base sm:text-xs tabular-nums"
              />
            </div>
          );
        })}
      </div>

      <input
        type="text"
        aria-label={`Anotação para ${activeTab.toUpperCase()}`}
        value={competencyNotes[activeTab]}
        onChange={(e) => onChangeNote(activeTab, e.target.value)}
        placeholder={`Anotação do professor para ${activeTab.toUpperCase()}...`}
        className={INPUT_CLASS}
      />
    </div>
  );
});

export interface EssayEditorDrawerProps {
  open: boolean;
  editingEssay: Essay | null;
  selectedStudentId: string;
  students: Student[];
  onClose: () => void;
  onSaveEssay: (
    item: Omit<Essay, 'id' | 'totalScore'> & { id?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
  onPreviewImage: (img: { label: string; dataUrl: string }) => void;
}

/**
 * Drawer isolado de cadastro/edição de Redação ENEM.
 * Mantém todo o estado de sliders, datas, desvios, uploads e anotações 100% local,
 * impedindo qualquer re-render nos gráficos/KPIs de fundo enquanto o professor edita.
 */
export const EssayEditorDrawer = memo(function EssayEditorDrawer({
  open,
  editingEssay,
  selectedStudentId,
  students,
  onClose,
  onSaveEssay,
  onNotify,
  onPreviewImage,
}: EssayEditorDrawerProps) {
  const defaultSt =
    selectedStudentId !== 'all' ? selectedStudentId : students[0]?.id ?? '';

  const [draftEssayId, setDraftEssayId] = useState<string>(() => `es-${Date.now()}`);
  const [studentId, setStudentId] = useState(defaultSt);
  const [theme, setTheme] = useState('');
  const [sentAt, setSentAt] = useState('2027-05-01T09:00');
  const [dueAt, setDueAt] = useState('2027-05-08T23:59');
  const [submittedAt, setSubmittedAt] = useState('2027-05-08T18:30');
  const [correctedAt, setCorrectedAt] = useState('2027-05-10T15:00');
  const [completionMinutes, setCompletionMinutes] = useState('95');
  const [isDelivered, setIsDelivered] = useState(true);
  const [isAnnulled, setIsAnnulled] = useState(false);
  const [isBlank, setIsBlank] = useState(false);
  const [scores, setScores] = useState<Record<CompKey, number>>({
    c1: 180,
    c2: 180,
    c3: 160,
    c4: 180,
    c5: 180,
  });
  const [positivePoints, setPositivePoints] = useState('');
  const [mainDifficulties, setMainDifficulties] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [teacherNotesGeneral, setTeacherNotesGeneral] = useState('');
  const [teacherNotesTribunal, setTeacherNotesTribunal] = useState('');
  const [diagnostics, setDiagnostics] = useState<Record<CompKey, Record<string, number>>>({
    c1: {},
    c2: {},
    c3: {},
    c4: {},
    c5: {},
  });
  const [competencyNotes, setCompetencyNotes] = useState<Record<CompKey, string>>({
    c1: '',
    c2: '',
    c3: '',
    c4: '',
    c5: '',
  });
  const [essayImages, setEssayImages] = useState<Essay['essayImages']>([]);
  const [correctionFileName, setCorrectionFileName] = useState<string | undefined>(undefined);
  const [correctionFileUrl, setCorrectionFileUrl] = useState<string | undefined>(undefined);
  const [correctionStoragePath, setCorrectionStoragePath] = useState<string | undefined>(undefined);
  const [correctionFileSizeBytes, setCorrectionFileSizeBytes] = useState<number | undefined>(
    undefined
  );
  const [isPublished, setIsPublished] = useState(true);
  const [notifyByEmail, setNotifyByEmail] = useState(true);
  const [isUploadingAsset, setIsUploadingAsset] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Hidrata/reseta o estado local exclusivamente quando o drawer abre ou muda de redação em edição
  useEffect(() => {
    if (!open) return;

    if (editingEssay) {
      setDraftEssayId(editingEssay.id);
      setStudentId(editingEssay.studentId);
      setTheme(editingEssay.theme);
      setSentAt(editingEssay.sentAt.slice(0, 16));
      setDueAt(editingEssay.dueAt.slice(0, 16));
      setSubmittedAt(editingEssay.submittedAt ? editingEssay.submittedAt.slice(0, 16) : '');
      setCorrectedAt(editingEssay.correctedAt ? editingEssay.correctedAt.slice(0, 16) : '');
      setCompletionMinutes(String(editingEssay.completionMinutes));
      setIsDelivered(editingEssay.isDelivered);
      setIsAnnulled(editingEssay.isAnnulled);
      setIsBlank(editingEssay.isBlank);
      setScores({
        c1: editingEssay.c1Score,
        c2: editingEssay.c2Score,
        c3: editingEssay.c3Score,
        c4: editingEssay.c4Score,
        c5: editingEssay.c5Score,
      });
      setPositivePoints(editingEssay.positivePoints);
      setMainDifficulties(editingEssay.mainDifficulties);
      setRecommendations(editingEssay.recommendations);
      setTeacherNotesGeneral(editingEssay.teacherNotesGeneral);
      setTeacherNotesTribunal(editingEssay.teacherNotesTribunal);
      setDiagnostics({
        c1: { ...editingEssay.diagnosticsC1 },
        c2: { ...editingEssay.diagnosticsC2 },
        c3: { ...editingEssay.diagnosticsC3 },
        c4: { ...editingEssay.diagnosticsC4 },
        c5: { ...editingEssay.diagnosticsC5 },
      });
      setCompetencyNotes({ ...editingEssay.competencyNotes });
      setEssayImages([...editingEssay.essayImages]);
      setCorrectionFileName(editingEssay.correctionFileName);
      setCorrectionFileUrl(editingEssay.correctionFileUrl);
      setCorrectionStoragePath(editingEssay.correctionStoragePath);
      setCorrectionFileSizeBytes(editingEssay.correctionFileSizeBytes);
      setIsPublished(editingEssay.isPublished);
    } else {
      setDraftEssayId(`es-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      setStudentId(selectedStudentId !== 'all' ? selectedStudentId : students[0]?.id ?? '');
      setTheme('');
      setSentAt('2027-05-01T09:00');
      setDueAt('2027-05-08T23:59');
      setSubmittedAt('2027-05-08T18:30');
      setCorrectedAt('2027-05-10T15:00');
      setCompletionMinutes('95');
      setIsDelivered(true);
      setIsAnnulled(false);
      setIsBlank(false);
      setScores({ c1: 180, c2: 180, c3: 160, c4: 180, c5: 180 });
      setPositivePoints('');
      setMainDifficulties('');
      setRecommendations('');
      setTeacherNotesGeneral('');
      setTeacherNotesTribunal('');
      setDiagnostics({ c1: {}, c2: {}, c3: {}, c4: {}, c5: {} });
      setCompetencyNotes({ c1: '', c2: '', c3: '', c4: '', c5: '' });
      setEssayImages([]);
      setCorrectionFileName(undefined);
      setCorrectionFileUrl(undefined);
      setCorrectionStoragePath(undefined);
      setCorrectionFileSizeBytes(undefined);
      setIsPublished(true);
    }
    setNotifyByEmail(true);
    setUploadError(null);
    setIsSaving(false);
  }, [open, editingEssay, selectedStudentId, students]);

  const handleChangeScore = useCallback((key: CompKey, value: number) => {
    setScores((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
  }, []);

  const handleChangeDiagnostic = useCallback(
    (comp: CompKey, criterion: string, value: number) => {
      setDiagnostics((prev) => ({
        ...prev,
        [comp]: { ...prev[comp], [criterion]: value },
      }));
    },
    []
  );

  const handleChangeNote = useCallback((comp: CompKey, note: string) => {
    setCompetencyNotes((prev) => ({ ...prev, [comp]: note }));
  }, []);

  const handleRemoveEssayImage = useCallback((id: string, storagePath?: string) => {
    if (storagePath) void deleteEssayAsset(storagePath);
    setEssayImages((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const handleRemoveCorrectionFile = useCallback(() => {
    if (correctionStoragePath) void deleteEssayAsset(correctionStoragePath);
    setCorrectionFileName(undefined);
    setCorrectionFileUrl(undefined);
    setCorrectionStoragePath(undefined);
    setCorrectionFileSizeBytes(undefined);
  }, [correctionStoragePath]);

  const processSingleUpload = useCallback(
    async (file: File, target: 'essay' | 'correction') => {
      const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId || 'student';
      const targetEssayId = editingEssay?.id ?? draftEssayId;
      const isPdf =
        target === 'correction' &&
        (file.type.toLowerCase() === 'application/pdf' || /\.pdf$/i.test(file.name));

      if (isPdf) {
        const res = await uploadEssayAsset(sid, targetEssayId, file, 'correction');
        if (res.error || !res.url) {
          const msg = res.error || 'Falha ao anexar PDF de correção.';
          setUploadError(msg);
          onNotify(msg, 'error');
          return;
        }
        if (correctionStoragePath) {
          void deleteEssayAsset(correctionStoragePath);
        }
        setCorrectionFileName(file.name);
        setCorrectionFileUrl(res.url);
        setCorrectionStoragePath(res.storagePath);
        setCorrectionFileSizeBytes(file.size);
        return;
      }

      try {
        const compressed = await compressEssayImage(file);
        if (target === 'essay') {
          setEssayImages((prev) => [
            ...prev,
            {
              id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              label: file.name,
              dataUrl: compressed.dataUrl,
              sizeBytes: compressed.compressedBytes,
              width: compressed.width,
              height: compressed.height,
              mimeType: compressed.mimeType,
            },
          ]);
        } else {
          if (correctionStoragePath) {
            void deleteEssayAsset(correctionStoragePath);
          }
          setCorrectionFileName(file.name);
          setCorrectionFileUrl(compressed.dataUrl);
          setCorrectionStoragePath(undefined);
          setCorrectionFileSizeBytes(compressed.compressedBytes);
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Formato não suportado. Envie uma imagem em JPG, PNG ou WebP.';
        setUploadError(msg);
        onNotify(msg, 'error');
      }
    },
    [selectedStudentId, studentId, editingEssay?.id, draftEssayId, correctionStoragePath, onNotify]
  );

  const handleDropFiles = useCallback(
    async (files: FileList | null, target: 'essay' | 'correction') => {
      if (!files || files.length === 0) return;
      setUploadError(null);
      setIsUploadingAsset(true);
      try {
        if (target === 'essay') {
          for (const f of Array.from(files)) {
            await processSingleUpload(f, 'essay');
          }
        } else {
          await processSingleUpload(files[0], 'correction');
        }
      } finally {
        setIsUploadingAsset(false);
      }
    },
    [processSingleUpload]
  );

  const previewTotal = useMemo(
    () =>
      calculateEssayTotalScore({
        c1Score: scores.c1,
        c2Score: scores.c2,
        c3Score: scores.c3,
        c4Score: scores.c4,
        c5Score: scores.c5,
        isDelivered,
        isAnnulled,
        isBlank,
      }),
    [scores, isDelivered, isAnnulled, isBlank]
  );

  const previewDelay = useMemo(
    () => calculateEssayDelayDays(dueAt, isDelivered ? submittedAt : null),
    [dueAt, isDelivered, submittedAt]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isUploadingAsset) return;
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !theme.trim()) return;

    const trimmedTheme = theme.trim();
    const targetStudent = students.find((s) => s.id === sid);
    const shouldNotify = isPublished && notifyByEmail && Boolean(targetStudent?.loginEmail);
    const compsSnapshot = { ...scores };

    setIsSaving(true);
    try {
      const saveRes = await onSaveEssay({
        id: editingEssay?.id ?? draftEssayId,
        studentId: sid,
        theme: trimmedTheme,
        sentAt,
        dueAt,
        submittedAt: isDelivered && submittedAt ? submittedAt : null,
        correctedAt: correctedAt || null,
        completionMinutes: Math.max(0, Number(completionMinutes) || 0),
        isDelivered,
        isAnnulled,
        isBlank,
        c1Score: scores.c1,
        c2Score: scores.c2,
        c3Score: scores.c3,
        c4Score: scores.c4,
        c5Score: scores.c5,
        maxScore: 1000,
        positivePoints,
        mainDifficulties,
        recommendations,
        teacherNotesGeneral,
        teacherNotesTribunal,
        diagnosticsC1: diagnostics.c1,
        diagnosticsC2: diagnostics.c2,
        diagnosticsC3: diagnostics.c3,
        diagnosticsC4: diagnostics.c4,
        diagnosticsC5: diagnostics.c5,
        competencyNotes,
        essayImages,
        correctionFileName,
        correctionFileUrl,
        correctionStoragePath,
        correctionFileSizeBytes,
        isPublished,
      });

      if (!saveRes.ok) {
        onNotify(saveRes.error || 'Não foi possível salvar a redação no Firestore.', 'error');
        return;
      }

      onNotify(
        isPublished
          ? 'Redação salva e publicada para o aluno'
          : 'Redação salva como rascunho privado'
      );

      // Fecha imediatamente após confirmação do Firestore; e-mail roda em segundo plano sem travar o UI
      onClose();

      if (shouldNotify && targetStudent) {
        void sendPortalEmailNotification({
          type: 'essay_graded',
          to: targetStudent.loginEmail,
          studentName: targetStudent.fullName,
          essayTheme: trimmedTheme,
          essayScore: previewTotal,
          essayMaxScore: 1000,
          essayCompetencies: compsSnapshot,
        }).then((mailRes) => {
          if (mailRes.ok) {
            onNotify(`Notificação da redação enviada para ${targetStudent.loginEmail}`);
          } else {
            onNotify(
              `Redação salva, mas o e-mail não foi enviado: ${mailRes.error ?? 'erro SMTP.'}`,
              'error'
            );
          }
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SlideOverDrawer
      open={open}
      onClose={isSaving ? () => {} : onClose}
      title={editingEssay ? 'Editar Redação e Diagnóstico ENEM' : 'Nova Redação ENEM'}
      subtitle={`Nota calculada: ${previewTotal}/1000 · Atraso: ${previewDelay} dia(s)`}
      widthClass="max-w-2xl"
      footer={
        <div className="space-y-3">
          <label
            className={`flex items-center gap-2.5 min-h-[32px] text-xs select-none ${
              isPublished
                ? 'text-slate-700 dark:text-slate-200 cursor-pointer'
                : 'text-slate-400 dark:text-slate-500 cursor-not-allowed'
            }`}
          >
            <input
              type="checkbox"
              checked={isPublished && notifyByEmail}
              disabled={!isPublished || isSaving}
              onChange={(e) => setNotifyByEmail(e.target.checked)}
              className="w-4 h-4 accent-[#3B49DF] shrink-0"
            />
            <Mail className="w-3.5 h-3.5 text-[#241EA8] dark:text-[#818CF8] shrink-0" />
            <span className="min-w-0 truncate">
              Notificar aluno por e-mail
              {!isPublished && ' (quando publicada)'}
            </span>
          </label>

          {/* Empilhado de forma limpa no mobile (<640px) com área de toque >= 44px */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setIsPublished((v) => !v)}
              className={`w-full sm:w-auto min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center sm:justify-start gap-2 cursor-pointer disabled:opacity-60 ${
                isPublished
                  ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-white/[0.1] bg-slate-100 dark:bg-[#1B2436] text-slate-700 dark:text-slate-300'
              }`}
            >
              {isPublished ? <Eye className="w-4 h-4 shrink-0" /> : <EyeOff className="w-4 h-4 shrink-0" />}
              <span className="truncate">
                {isPublished ? 'Publicado para o aluno' : 'Rascunho privado'}
              </span>
            </button>

            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1B2436] cursor-pointer disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="essay-drawer-form"
                disabled={isSaving || isUploadingAsset}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {isSaving && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>
                  {isSaving
                    ? 'Salvando...'
                    : editingEssay
                      ? 'Salvar Alterações'
                      : 'Salvar Redação'}
                </span>
              </button>
            </div>
          </div>
        </div>
      }
    >
      <form id="essay-drawer-form" onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label
              htmlFor="es-st"
              className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1"
            >
              Aluno
            </label>
            <CustomSelect
              id="es-st"
              aria-label="Aluno"
              value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
              disabled={selectedStudentId !== 'all'}
              onChange={setStudentId}
              options={students.map((s) => ({
                value: s.id,
                label: `${s.fullName} (${s.studentCode})`,
              }))}
              className="w-full"
            />
          </div>
          <div className="min-w-0">
            <label
              htmlFor="es-min"
              className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1"
            >
              Tempo gasto (minutos)
            </label>
            <input
              id="es-min"
              type="number"
              min={0}
              value={completionMinutes}
              onChange={(e) => setCompletionMinutes(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="es-theme"
            className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1"
          >
            Tema da redação *
          </label>
          <input
            id="es-theme"
            type="text"
            required
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            placeholder="Ex.: Perspectivas acerca do envelhecimento na sociedade brasileira"
            className={INPUT_CLASS}
          />
        </div>

        <CompetencySlidersSection
          scores={scores}
          previewTotal={previewTotal}
          onChangeScore={handleChangeScore}
        />

        <EssayUploadSection
          essayImages={essayImages}
          correctionFileName={correctionFileName}
          correctionFileUrl={correctionFileUrl}
          correctionStoragePath={correctionStoragePath}
          correctionFileSizeBytes={correctionFileSizeBytes}
          isUploadingAsset={isUploadingAsset}
          uploadError={uploadError}
          onDropFiles={(files, target) => void handleDropFiles(files, target)}
          onRemoveEssayImage={handleRemoveEssayImage}
          onRemoveCorrectionFile={handleRemoveCorrectionFile}
          onPreviewImage={onPreviewImage}
        />

        {/* Prazos Tribunal */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor="es-sent" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Envio pelo professor
            </label>
            <input
              id="es-sent"
              type="datetime-local"
              value={sentAt}
              onChange={(e) => setSentAt(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="es-due" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Data prevista entrega
            </label>
            <input
              id="es-due"
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="es-sub" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Entrega do aluno
            </label>
            <input
              id="es-sub"
              type="datetime-local"
              value={submittedAt}
              onChange={(e) => setSubmittedAt(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="es-corr" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Data de correção
            </label>
            <input
              id="es-corr"
              type="datetime-local"
              value={correctedAt}
              onChange={(e) => setCorrectedAt(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-5 text-xs text-slate-700 dark:text-slate-300">
          <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
            <input
              type="checkbox"
              checked={isDelivered}
              onChange={(e) => setIsDelivered(e.target.checked)}
              className="w-4 h-4 accent-[#3B49DF]"
            />
            Entregue
          </label>
          <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
            <input
              type="checkbox"
              checked={isAnnulled}
              onChange={(e) => setIsAnnulled(e.target.checked)}
              className="w-4 h-4 accent-red-600"
            />
            Anulada
          </label>
          <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
            <input
              type="checkbox"
              checked={isBlank}
              onChange={(e) => setIsBlank(e.target.checked)}
              className="w-4 h-4 accent-amber-600"
            />
            Em branco
          </label>
        </div>

        <DiagnosticsSection
          diagnostics={diagnostics}
          competencyNotes={competencyNotes}
          onChangeDiagnostic={handleChangeDiagnostic}
          onChangeNote={handleChangeNote}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label
              htmlFor="es-notes-gen"
              className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1"
            >
              Anotações gerais (visível no relatório)
            </label>
            <textarea
              id="es-notes-gen"
              rows={2}
              value={teacherNotesGeneral}
              onChange={(e) => setTeacherNotesGeneral(e.target.value)}
              className={TEXTAREA_CLASS}
            />
          </div>
          <div className="min-w-0">
            <label
              htmlFor="es-notes-trib"
              className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1"
            >
              Anotações do Tribunal (prazos/ocorrências)
            </label>
            <textarea
              id="es-notes-trib"
              rows={2}
              value={teacherNotesTribunal}
              onChange={(e) => setTeacherNotesTribunal(e.target.value)}
              className={TEXTAREA_CLASS}
            />
          </div>
        </div>
      </form>
    </SlideOverDrawer>
  );
});
