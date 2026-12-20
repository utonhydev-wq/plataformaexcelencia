import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownWideNarrow,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  ListOrdered,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Scale,
  Search,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { COMPETENCY_META, ESSAY_DIAGNOSTIC_CRITERIA } from '../../data/curriculumCatalog';
import { deleteEssayAsset, uploadEssayAsset } from '../../lib/firebase';
import { usePortal } from '../../services/dataStore';
import { sendPortalEmailNotification } from '../../services/emailService';
import type { Essay } from '../../types/academic';
import { calculateEssayDelayDays, calculateEssayTotalScore } from '../../utils/academicMetrics';
import { compressEssayImage, formatFileSizeKb } from '../../utils/imageCompressor';
import {
  EmptyChartState,
  PORTAL_TOOLTIP_PROPS,
  PortalChartTooltip,
  semanticPerformanceColor,
  semanticPerformanceTextClass,
  useChartAnimationProps,
} from '../common/ChartPrimitives';
import { ImageLightbox } from '../common/ImageLightbox';
import { RowActionsMenu } from '../common/RowActionsMenu';
import { SlideOverDrawer } from '../common/SlideOverDrawer';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500';
const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';

export function EssaysModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, addOrUpdateEssay, toggleEssayPublish, deleteEssay, notify } = usePortal();
  const chartAnim = useChartAnimationProps();
  const [subTab, setSubTab] = useState<'analytics' | 'tribunal' | 'diagnostics' | 'gallery'>(
    'analytics'
  );
  const [activeComp, setActiveComp] = useState<'c1' | 'c2' | 'c3' | 'c4' | 'c5'>('c1');
  const [diagSearch, setDiagSearch] = useState('');
  const [diagSort, setDiagSort] = useState<'curricular' | 'priority'>('curricular');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ label: string; dataUrl: string } | null>(null);

  // Slide-over drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isDraggingEssay, setIsDraggingEssay] = useState(false);
  const [isDraggingCorrection, setIsDraggingCorrection] = useState(false);
  const [isUploadingAsset, setIsUploadingAsset] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const defaultSt =
    selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '';
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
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
  const [c1Score, setC1Score] = useState(180);
  const [c2Score, setC2Score] = useState(180);
  const [c3Score, setC3Score] = useState(160);
  const [c4Score, setC4Score] = useState(180);
  const [c5Score, setC5Score] = useState(180);
  const [positivePoints, setPositivePoints] = useState('');
  const [mainDifficulties, setMainDifficulties] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [teacherNotesGeneral, setTeacherNotesGeneral] = useState('');
  const [teacherNotesTribunal, setTeacherNotesTribunal] = useState('');
  const [diagnosticsC1, setDiagnosticsC1] = useState<Record<string, number>>({});
  const [diagnosticsC2, setDiagnosticsC2] = useState<Record<string, number>>({});
  const [diagnosticsC3, setDiagnosticsC3] = useState<Record<string, number>>({});
  const [diagnosticsC4, setDiagnosticsC4] = useState<Record<string, number>>({});
  const [diagnosticsC5, setDiagnosticsC5] = useState<Record<string, number>>({});
  const [competencyNotes, setCompetencyNotes] = useState({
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
  const [correctionFileSizeBytes, setCorrectionFileSizeBytes] = useState<number | undefined>(undefined);
  const [isPublished, setIsPublished] = useState(true);
  const [notifyByEmail, setNotifyByEmail] = useState(true);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    state.essays
      .filter((e) => selectedStudentId === 'all' || e.studentId === selectedStudentId)
      .forEach((e) => set.add(e.sentAt.slice(0, 7)));
    return Array.from(set).sort().reverse();
  }, [state.essays, selectedStudentId]);

  const filteredEssays = useMemo(
    () =>
      state.essays
        .filter((e) => selectedStudentId === 'all' || e.studentId === selectedStudentId)
        .filter((e) => monthFilter === 'all' || e.sentAt.startsWith(monthFilter))
        .sort((a, b) => a.sentAt.localeCompare(b.sentAt)),
    [state.essays, selectedStudentId, monthFilter]
  );

  const analytics = useMemo(() => {
    const valid = filteredEssays.filter((e) => e.isDelivered && !e.isAnnulled);
    const scores = valid.map((e) => e.totalScore);
    const maxScore = scores.length ? Math.max(...scores) : null;
    const minScore = scores.length ? Math.min(...scores) : null;
    const avgScore = scores.length
      ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : null;

    const byStudent = new Map<string, number[]>();
    valid.forEach((e) => {
      const list = byStudent.get(e.studentId) ?? [];
      list.push(e.totalScore);
      byStudent.set(e.studentId, list);
    });
    const perStudentEvolutions: number[] = [];
    byStudent.forEach((stScores) => {
      if (stScores.length >= 2 && stScores[0] > 0) {
        perStudentEvolutions.push(((stScores[stScores.length - 1] - stScores[0]) / stScores[0]) * 100);
      }
    });
    const evolutionPct = perStudentEvolutions.length
      ? Math.round(
          (perStudentEvolutions.reduce((a, b) => a + b, 0) / perStudentEvolutions.length) * 10
        ) / 10
      : null;

    const monthlyBars = filteredEssays.map((e, i) => {
      const prevScore = i > 0 ? filteredEssays[i - 1].totalScore : null;
      const prevTime = i > 0 ? filteredEssays[i - 1].completionMinutes : null;
      return {
        name: `Red. ${String(i + 1).padStart(2, '0')}`,
        nota: e.totalScore,
        deltaNota: prevScore !== null ? e.totalScore - prevScore : undefined,
        tempo: e.completionMinutes,
        deltaTempo: prevTime !== null ? e.completionMinutes - prevTime : undefined,
        theme: e.theme,
        pct: Math.round((e.totalScore / Math.max(1, e.maxScore)) * 100),
      };
    });

    const avgComp = (key: 'c1Score' | 'c2Score' | 'c3Score' | 'c4Score' | 'c5Score') =>
      valid.length ? Math.round(valid.reduce((acc, e) => acc + e[key], 0) / valid.length) : 0;

    const compBars = [
      { name: 'C1', media: avgComp('c1Score') },
      { name: 'C2', media: avgComp('c2Score') },
      { name: 'C3', media: avgComp('c3Score') },
      { name: 'C4', media: avgComp('c4Score') },
      { name: 'C5', media: avgComp('c5Score') },
    ].map((c) => ({
      ...c,
      fill: semanticPerformanceColor(Math.round((c.media / 200) * 100)),
    }));

    return { maxScore, minScore, avgScore, evolutionPct, monthlyBars, compBars };
  }, [filteredEssays]);

  const diagnosticChartData = useMemo(() => {
    const criteriaList = ESSAY_DIAGNOSTIC_CRITERIA[activeComp];
    const fieldMap = {
      c1: 'diagnosticsC1',
      c2: 'diagnosticsC2',
      c3: 'diagnosticsC3',
      c4: 'diagnosticsC4',
      c5: 'diagnosticsC5',
    } as const;
    const field = fieldMap[activeComp];

    const rows = criteriaList
      .filter((criterion) =>
        !diagSearch.trim() ? true : criterion.toLowerCase().includes(diagSearch.toLowerCase())
      )
      .map((criterion) => {
        const count = filteredEssays.reduce((acc, e) => acc + (e[field]?.[criterion] ?? 0), 0);
        return {
          name: criterion,
          ocorrencias: count,
          color: count >= 3 ? '#EF4444' : count >= 1 ? '#F59E0B' : '#22C55E',
        };
      });

    if (diagSort === 'priority') {
      return [...rows].sort((a, b) => b.ocorrencias - a.ocorrencias);
    }
    return rows;
  }, [filteredEssays, activeComp, diagSearch, diagSort]);

  const resetForm = () => {
    setEditingId(undefined);
    setDraftEssayId(`es-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    setStudentId(selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? '');
    setTheme('');
    setSentAt('2027-05-01T09:00');
    setDueAt('2027-05-08T23:59');
    setSubmittedAt('2027-05-08T18:30');
    setCorrectedAt('2027-05-10T15:00');
    setCompletionMinutes('95');
    setIsDelivered(true);
    setIsAnnulled(false);
    setIsBlank(false);
    setC1Score(180);
    setC2Score(180);
    setC3Score(160);
    setC4Score(180);
    setC5Score(180);
    setPositivePoints('');
    setMainDifficulties('');
    setRecommendations('');
    setTeacherNotesGeneral('');
    setTeacherNotesTribunal('');
    setDiagnosticsC1({});
    setDiagnosticsC2({});
    setDiagnosticsC3({});
    setDiagnosticsC4({});
    setDiagnosticsC5({});
    setCompetencyNotes({ c1: '', c2: '', c3: '', c4: '', c5: '' });
    setEssayImages([]);
    setCorrectionFileName(undefined);
    setCorrectionFileUrl(undefined);
    setCorrectionStoragePath(undefined);
    setCorrectionFileSizeBytes(undefined);
    setIsPublished(true);
    setNotifyByEmail(true);
    setUploadError(null);
  };

  const openNewDrawer = () => {
    resetForm();
    setDrawerOpen(true);
  };

  const loadEssayToEdit = (e: Essay) => {
    setEditingId(e.id);
    setStudentId(e.studentId);
    setTheme(e.theme);
    setSentAt(e.sentAt.slice(0, 16));
    setDueAt(e.dueAt.slice(0, 16));
    setSubmittedAt(e.submittedAt ? e.submittedAt.slice(0, 16) : '');
    setCorrectedAt(e.correctedAt ? e.correctedAt.slice(0, 16) : '');
    setCompletionMinutes(String(e.completionMinutes));
    setIsDelivered(e.isDelivered);
    setIsAnnulled(e.isAnnulled);
    setIsBlank(e.isBlank);
    setC1Score(e.c1Score);
    setC2Score(e.c2Score);
    setC3Score(e.c3Score);
    setC4Score(e.c4Score);
    setC5Score(e.c5Score);
    setPositivePoints(e.positivePoints);
    setMainDifficulties(e.mainDifficulties);
    setRecommendations(e.recommendations);
    setTeacherNotesGeneral(e.teacherNotesGeneral);
    setTeacherNotesTribunal(e.teacherNotesTribunal);
    setDiagnosticsC1({ ...e.diagnosticsC1 });
    setDiagnosticsC2({ ...e.diagnosticsC2 });
    setDiagnosticsC3({ ...e.diagnosticsC3 });
    setDiagnosticsC4({ ...e.diagnosticsC4 });
    setDiagnosticsC5({ ...e.diagnosticsC5 });
    setCompetencyNotes({ ...e.competencyNotes });
    setEssayImages([...e.essayImages]);
    setCorrectionFileName(e.correctionFileName);
    setCorrectionFileUrl(e.correctionFileUrl);
    setCorrectionStoragePath(e.correctionStoragePath);
    setCorrectionFileSizeBytes(e.correctionFileSizeBytes);
    setDraftEssayId(e.id);
    setIsPublished(e.isPublished);
    setNotifyByEmail(true);
    setUploadError(null);
    setDrawerOpen(true);
  };

  const processSingleUpload = async (file: File, target: 'essay' | 'correction') => {
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId || 'student';
    const targetEssayId = editingId ?? draftEssayId;
    const isPdf =
      target === 'correction' &&
      (file.type.toLowerCase() === 'application/pdf' || /\.pdf$/i.test(file.name));

    if (isPdf) {
      const res = await uploadEssayAsset(sid, targetEssayId, file, 'correction');
      if (res.error || !res.url) {
        const msg = res.error || 'Falha ao anexar PDF de correção.';
        setUploadError(msg);
        notify(msg, 'error');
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
      notify(msg, 'error');
    }
  };

  const handleDropFiles = async (files: FileList | null, target: 'essay' | 'correction') => {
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
  };

  const handleSaveEssay = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = selectedStudentId !== 'all' ? selectedStudentId : studentId;
    if (!sid || !theme.trim()) return;

    const trimmedTheme = theme.trim();
    const totalScore = calculateEssayTotalScore({
      c1Score,
      c2Score,
      c3Score,
      c4Score,
      c5Score,
      isDelivered,
      isAnnulled,
      isBlank,
    });
    const targetStudent = state.students.find((s) => s.id === sid);
    const shouldNotify = isPublished && notifyByEmail && Boolean(targetStudent?.loginEmail);

    addOrUpdateEssay({
      id: editingId ?? draftEssayId,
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
      c1Score,
      c2Score,
      c3Score,
      c4Score,
      c5Score,
      maxScore: 1000,
      positivePoints,
      mainDifficulties,
      recommendations,
      teacherNotesGeneral,
      teacherNotesTribunal,
      diagnosticsC1,
      diagnosticsC2,
      diagnosticsC3,
      diagnosticsC4,
      diagnosticsC5,
      competencyNotes,
      essayImages,
      correctionFileName,
      correctionFileUrl,
      correctionStoragePath,
      correctionFileSizeBytes,
      isPublished,
    });
    notify(
      isPublished
        ? 'Redação salva e publicada para o aluno'
        : 'Redação salva como rascunho privado'
    );
    if (shouldNotify && targetStudent) {
      const compsSnapshot = {
        c1: c1Score,
        c2: c2Score,
        c3: c3Score,
        c4: c4Score,
        c5: c5Score,
      };
      void sendPortalEmailNotification({
        type: 'essay_graded',
        to: targetStudent.loginEmail,
        studentName: targetStudent.fullName,
        essayTheme: trimmedTheme,
        essayScore: totalScore,
        essayMaxScore: 1000,
        essayCompetencies: compsSnapshot,
      }).then((mailRes) => {
        if (mailRes.ok) {
          notify(`Notificação da redação enviada para ${targetStudent.loginEmail}`);
        } else {
          notify(
            `Redação salva, mas o e-mail não foi enviado: ${mailRes.error ?? 'erro SMTP.'}`,
            'error'
          );
        }
      });
    }
    setDrawerOpen(false);
    resetForm();
  };

  const computedPreviewTotal = calculateEssayTotalScore({
    c1Score,
    c2Score,
    c3Score,
    c4Score,
    c5Score,
    isDelivered,
    isAnnulled,
    isBlank,
  });
  const computedPreviewDelay = calculateEssayDelayDays(dueAt, isDelivered ? submittedAt : null);

  return (
    <div className="space-y-6">
      {/* Header limpo com ação principal em destaque */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Redações ENEM & Tribunal do Santo Ofício
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Competências C1–C5, prazos, diagnóstico de desvios e galeria de folhas manuscritas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            aria-label="Filtrar redações por mês"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111827] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC]"
          >
            <option value="all">Todos os meses</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                Período {m}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openNewDrawer}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 color-transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nova Redação
          </button>
        </div>
      </div>

      {/* Sub-abas */}
      <div
        role="tablist"
        aria-label="Visualizações do módulo de redações"
        className="flex flex-wrap gap-1.5 p-1.5 bg-slate-100/90 dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl"
      >
        {[
          { id: 'analytics', label: 'Notas & Gráficos' },
          { id: 'tribunal', label: 'Tribunal do Santo Ofício' },
          { id: 'diagnostics', label: 'Diagnóstico C1–C5' },
          { id: 'gallery', label: 'Fotos da Redação' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={subTab === t.id}
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold color-transition cursor-pointer whitespace-nowrap ${
              subTab === t.id
                ? 'bg-white dark:bg-[#3B49DF] text-[#241EA8] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ABA 1: NOTAS & GRÁFICOS */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className={`${CARD_CLASS} p-5`}>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Média das Redações</div>
              <div
                className={`text-2xl font-bold tabular-nums mt-1 ${semanticPerformanceTextClass(
                  analytics.avgScore !== null ? Math.round((analytics.avgScore / 1000) * 100) : null
                )}`}
              >
                {analytics.avgScore ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
                {filteredEssays.length} registro(s)
              </div>
            </div>
            <div className={`${CARD_CLASS} p-5`}>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Maior Nota</div>
              <div className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {analytics.maxScore ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
                Escala ENEM até 1000
              </div>
            </div>
            <div className={`${CARD_CLASS} p-5`}>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Menor Nota</div>
              <div className="text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                {analytics.minScore ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
                Base comparativa
              </div>
            </div>
            <div className={`${CARD_CLASS} p-5`}>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Evolução</div>
              <div className="text-2xl font-bold tabular-nums text-[#241EA8] dark:text-[#818CF8] mt-1">
                {analytics.evolutionPct !== null
                  ? `${analytics.evolutionPct > 0 ? '+' : ''}${analytics.evolutionPct}%`
                  : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
                1ª vs. última entrega
              </div>
            </div>
          </div>

          {filteredEssays.length === 0 ? (
            <EmptyChartState
              title="Nenhuma redação lançada neste filtro"
              description="Cadastre a primeira redação com pontuação C1–C5 e folha manuscrita para ativar os gráficos."
              actionLabel="Nova Redação"
              onAction={openNewDrawer}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className={`${CARD_CLASS} p-5 min-w-0`}>
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    Notas do Período
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
                    Verde ≥ 800 · Âmbar 600–799 · Vermelho &lt; 600
                  </p>
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.monthlyBars}
                        margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 1000]} tick={{ fontSize: 11 }} />
                        <Tooltip
                          {...PORTAL_TOOLTIP_PROPS}
                          content={<PortalChartTooltip unit=" pts" showDeltaKey="deltaNota" />}
                        />
                        <Bar dataKey="nota" name="Nota ENEM" radius={[6, 6, 0, 0]} {...chartAnim}>
                          {analytics.monthlyBars.map((entry, i) => (
                            <Cell key={i} fill={semanticPerformanceColor(entry.pct)} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className={`${CARD_CLASS} p-5 min-w-0`}>
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    Média por Competência (C1–C5)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
                    Desempenho médio em cada critério oficial (0–200)
                  </p>
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.compBars}
                        margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 200]} tick={{ fontSize: 11 }} />
                        <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" pts" />} />
                        <Bar dataKey="media" name="Média" radius={[6, 6, 0, 0]} {...chartAnim}>
                          {analytics.compBars.map((entry, i) => (
                            <Cell key={i} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className={`${CARD_CLASS} p-5 min-w-0`}>
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    Tempo de Produção (Minutos)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
                    Controle de ritmo e gestão de tempo em prova
                  </p>
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.monthlyBars}
                        margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip
                          {...PORTAL_TOOLTIP_PROPS}
                          content={<PortalChartTooltip unit=" min" showDeltaKey="deltaTempo" />}
                        />
                        <Bar dataKey="tempo" name="Tempo" fill="#3B49DF" radius={[6, 6, 0, 0]} {...chartAnim} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className={`${CARD_CLASS} p-5 min-w-0`}>
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Curva de Evolução das Redações
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-3">
                  Progressão cronológica com variação exata entre entregas
                </p>
                <div className="h-64 sm:h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={analytics.monthlyBars}
                      margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 1000]} tick={{ fontSize: 12 }} />
                      <Tooltip
                        {...PORTAL_TOOLTIP_PROPS}
                        content={<PortalChartTooltip unit=" pts" showDeltaKey="deltaNota" />}
                      />
                      <Line
                        type="monotone"
                        dataKey="nota"
                        name="Nota ENEM"
                        stroke="#3B49DF"
                        strokeWidth={2.5}
                        dot={{ r: 5, fill: '#3B49DF' }}
                        {...chartAnim}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}

          {/* Lista de redações */}
          <div className="space-y-3">
            {filteredEssays.map((essay) => {
              const st = state.students.find((s) => s.id === essay.studentId);
              const delay = calculateEssayDelayDays(essay.dueAt, essay.submittedAt);
              const scorePct = Math.round((essay.totalScore / Math.max(1, essay.maxScore)) * 100);
              return (
                <div
                  key={essay.id}
                  className={`${CARD_CLASS} p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#94A3B8]">
                      <span className="font-mono font-semibold text-[#241EA8] dark:text-[#818CF8]">
                        {st?.fullName ?? 'Estudante'}
                      </span>
                      <span>·</span>
                      <span>{essay.sentAt.slice(0, 10)}</span>
                      <span>·</span>
                      <span className="tabular-nums">{essay.completionMinutes} min</span>
                      <span>·</span>
                      <span
                        className={
                          essay.isPublished
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400 font-semibold'
                        }
                      >
                        {essay.isPublished ? 'Publicado para o aluno' : 'Rascunho privado'}
                      </span>
                      {delay > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-red-600 dark:text-red-400 font-semibold">
                            Atraso: {delay} dia(s)
                          </span>
                        </>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {essay.theme}
                    </h4>
                    <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      C1: {essay.c1Score} · C2: {essay.c2Score} · C3: {essay.c3Score} · C4:{' '}
                      {essay.c4Score} · C5: {essay.c5Score} —{' '}
                      <strong className={semanticPerformanceTextClass(scorePct)}>
                        Total: {essay.totalScore}/{essay.maxScore}
                      </strong>
                    </div>
                  </div>

                  <div className="shrink-0 self-start sm:self-center">
                    <RowActionsMenu
                      label={`Ações para redação ${essay.theme}`}
                      isOpen={openMenuId === essay.id}
                      onToggle={() => setOpenMenuId((prev) => (prev === essay.id ? null : essay.id))}
                      onClose={() => setOpenMenuId(null)}
                      items={[
                        {
                          id: 'edit',
                          label: 'Editar / Diagnóstico',
                          icon: <Pencil className="w-4 h-4 text-[#241EA8] dark:text-[#7C86FF]" />,
                          onClick: () => loadEssayToEdit(essay),
                        },
                        {
                          id: 'publish',
                          label: essay.isPublished ? 'Mover para rascunho' : 'Publicar ao aluno',
                          icon: essay.isPublished ? (
                            <EyeOff className="w-4 h-4 text-amber-500" />
                          ) : (
                            <Eye className="w-4 h-4 text-emerald-500" />
                          ),
                          onClick: () => {
                            toggleEssayPublish(essay.id);
                            notify(
                              essay.isPublished
                                ? 'Redação movida para rascunho privado'
                                : 'Redação publicada para o aluno'
                            );
                          },
                        },
                        {
                          id: 'delete',
                          label: 'Excluir redação',
                          icon: <Trash2 className="w-4 h-4" />,
                          tone: 'danger',
                          dividerBefore: true,
                          onClick: () => {
                            deleteEssay(essay.id);
                            notify('Redação excluída');
                          },
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ABA 2: TRIBUNAL DO SANTO OFÍCIO */}
      {subTab === 'tribunal' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            <Scale className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
            Tribunal do Santo Ofício — Auditoria de Prazos, Entregas e Ocorrências
          </div>
          {filteredEssays.length === 0 ? (
            <EmptyChartState
              title="Nenhum registro no Tribunal"
              description="Cadastre uma redação para auditar prazos de entrega e atrasos."
              actionLabel="Nova Redação"
              onAction={openNewDrawer}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredEssays.map((e, idx) => {
                const delay = calculateEssayDelayDays(e.dueAt, e.submittedAt);
                const st = state.students.find((s) => s.id === e.studentId);
                return (
                  <article key={e.id} className={`${CARD_CLASS} p-5 space-y-3`}>
                    <div className="text-xs font-mono text-[#241EA8] dark:text-[#818CF8]">
                      {idx + 1}. {st?.fullName} ({st?.studentCode})
                    </div>
                    <h3 className="text-sm font-extrabold uppercase tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                      {e.theme}
                    </h3>
                    <dl className="grid grid-cols-1 gap-1.5 text-xs font-mono text-slate-600 dark:text-slate-300">
                      <div>
                        <dt className="inline font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          ENVIO PELO PROFESSOR:{' '}
                        </dt>
                        <dd className="inline">{e.sentAt.replace('T', ' às ')}</dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          DATA PREVISTA DE ENTREGA:{' '}
                        </dt>
                        <dd className="inline">{e.dueAt.replace('T', ' às ')}</dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          DATA DE ENTREGA DO ALUNO:{' '}
                        </dt>
                        <dd className="inline">
                          {e.submittedAt ? e.submittedAt.replace('T', ' às ') : 'Não entregue'}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          ATRASO:{' '}
                        </dt>
                        <dd
                          className={`inline font-bold ${
                            delay > 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {delay} DIA(S)
                        </dd>
                      </div>
                    </dl>
                    <div className="pt-2.5 border-t border-slate-100 dark:border-white/[0.06] grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Entregue?
                        </div>
                        <div className="font-mono mt-0.5 text-slate-600 dark:text-[#94A3B8]">
                          {e.isDelivered ? '(X) SIM' : '(X) NÃO'}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Anulada?
                        </div>
                        <div className="font-mono mt-0.5 text-slate-600 dark:text-[#94A3B8]">
                          {e.isAnnulled ? '(X) SIM' : '(X) NÃO'}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Em branco?
                        </div>
                        <div className="font-mono mt-0.5 text-slate-600 dark:text-[#94A3B8]">
                          {e.isBlank ? '(X) SIM' : '(X) NÃO'}
                        </div>
                      </div>
                    </div>
                    {e.teacherNotesTribunal && (
                      <div className="p-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090E1A]/60 text-xs">
                        <div className="font-bold text-red-600 dark:text-red-400 mb-1">
                          ANOTAÇÕES DO PROFESSOR
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">{e.teacherNotesTribunal}</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 3: DIAGNÓSTICO DETALHADO C1–C5 */}
      {subTab === 'diagnostics' && (
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {COMPETENCY_META.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setActiveComp(c.key)}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold border color-transition cursor-pointer ${
                    activeComp === c.key
                      ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white border-[#241EA8] dark:border-[#3B49DF]'
                      : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Filtrar critério de diagnóstico"
                  value={diagSearch}
                  onChange={(e) => setDiagSearch(e.target.value)}
                  placeholder="Buscar desvio..."
                  className={`${INPUT_CLASS} pl-9`}
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setDiagSort((prev) => (prev === 'curricular' ? 'priority' : 'curricular'))
                }
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111827] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {diagSort === 'curricular' ? (
                  <>
                    <ListOrdered className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
                    Ordem curricular
                  </>
                ) : (
                  <>
                    <ArrowDownWideNarrow className="w-4 h-4 text-amber-500" />
                    Prioridades / Mais desvios
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className={`lg:col-span-8 ${CARD_CLASS} p-5 min-w-0`}>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-1">
                {COMPETENCY_META.find((c) => c.key === activeComp)?.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-4">
                Incidência acumulada de desvios · Vermelho ≥ 3 · Âmbar 1–2 · Verde 0
              </p>
              {diagnosticChartData.length === 0 ? (
                <EmptyChartState title="Nenhum critério encontrado" description="Ajuste o termo de busca." />
              ) : (
                <div
                  className="w-full min-w-0"
                  style={{ height: Math.max(280, diagnosticChartData.length * 28) }}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={diagnosticChartData}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" width={165} tick={{ fontSize: 11 }} />
                      <Tooltip {...PORTAL_TOOLTIP_PROPS} content={<PortalChartTooltip unit=" ocorr." />} />
                      <Bar dataKey="ocorrencias" name="Ocorrências" radius={[0, 6, 6, 0]} {...chartAnim}>
                        {diagnosticChartData.map((d, i) => (
                          <Cell key={i} fill={d.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className={`lg:col-span-4 ${CARD_CLASS} p-5 space-y-3`}>
              <h3 className="text-xs font-bold tracking-wider uppercase text-red-600 dark:text-red-400">
                Anotações do Professor ({activeComp.toUpperCase()})
              </h3>
              <div className="space-y-3">
                {filteredEssays
                  .filter((e) => e.competencyNotes?.[activeComp])
                  .map((e) => (
                    <div
                      key={e.id}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#090E1A]/60 border border-slate-200 dark:border-white/[0.06] text-xs space-y-1"
                    >
                      <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        {e.theme}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {e.competencyNotes[activeComp]}
                      </p>
                    </div>
                  ))}
                {filteredEssays.every((e) => !e.competencyNotes?.[activeComp]) && (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Nenhuma anotação específica registrada para {activeComp.toUpperCase()}.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 4: GALERIA DE FOTOS DA REDAÇÃO */}
      {subTab === 'gallery' && (
        <div className={`${CARD_CLASS} p-5 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Folhas Manuscritas & Correções
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Clique em qualquer folha para abrir em tela cheia com zoom.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewDrawer}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#1B2436] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Enviar foto de redação
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredEssays.flatMap((e) =>
              e.essayImages.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() =>
                    setLightboxImage({ label: `${img.label} — ${e.theme}`, dataUrl: img.dataUrl })
                  }
                  className="group text-left rounded-2xl border border-slate-200 dark:border-white/[0.08] overflow-hidden bg-slate-50 dark:bg-[#090E1A]/60 hover:border-[#241EA8] dark:hover:border-[#3B49DF] color-transition cursor-pointer"
                >
                  <div className="aspect-[3/4] overflow-hidden bg-slate-100 dark:bg-[#1B2436]">
                    <img
                      src={img.dataUrl}
                      alt={img.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.02] gpu-transition"
                    />
                  </div>
                  <div className="p-3">
                    <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {img.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate mt-0.5">
                      Nota: {e.totalScore}/1000 · {e.theme}
                    </div>
                  </div>
                </button>
              ))
            )}
            {filteredEssays.every((e) => e.essayImages.length === 0) && (
              <div className="col-span-full">
                <EmptyChartState
                  title="Nenhuma foto de redação anexada"
                  description="Anexe folhas manuscritas diretamente pelo botão '+ Nova Redação' (suporta arrastar e soltar ou câmera do celular)."
                  actionLabel="Anexar Redação"
                  onAction={openNewDrawer}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* SLIDE-OVER DRAWER: LANÇAR / EDITAR REDAÇÃO */}
      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editingId ? 'Editar Redação e Diagnóstico ENEM' : 'Nova Redação ENEM'}
        subtitle={`Nota calculada: ${computedPreviewTotal}/1000 · Atraso: ${computedPreviewDelay} dia(s)`}
        widthClass="max-w-2xl"
        footer={
          <div className="space-y-3">
            <label
              className={`inline-flex items-center gap-2 text-xs select-none ${
                isPublished
                  ? 'text-slate-700 dark:text-slate-200 cursor-pointer'
                  : 'text-slate-400 dark:text-slate-500 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                checked={isPublished && notifyByEmail}
                disabled={!isPublished}
                onChange={(e) => setNotifyByEmail(e.target.checked)}
                className="w-4 h-4 accent-[#3B49DF]"
              />
              <Mail className="w-3.5 h-3.5 text-[#241EA8] dark:text-[#818CF8]" />
              <span>
                Notificar aluno por e-mail
                {!isPublished && ' (disponível quando publicada)'}
              </span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setIsPublished((v) => !v)}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                  isPublished
                    ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-300 dark:border-white/[0.1] bg-slate-100 dark:bg-[#1B2436] text-slate-700 dark:text-slate-300'
                }`}
              >
                {isPublished ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                {isPublished ? 'Publicado para o aluno' : 'Rascunho privado'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1B2436] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  form="essay-drawer-form"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold cursor-pointer"
                >
                  {editingId ? 'Salvar Alterações' : 'Salvar Redação'}
                </button>
              </div>
            </div>
          </div>
        }
      >
        <form id="essay-drawer-form" onSubmit={handleSaveEssay} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="es-st" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                Aluno
              </label>
              <select
                id="es-st"
                value={selectedStudentId !== 'all' ? selectedStudentId : studentId}
                disabled={selectedStudentId !== 'all'}
                onChange={(e) => setStudentId(e.target.value)}
                className={INPUT_CLASS}
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.studentCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="es-min" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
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

          <div>
            <label htmlFor="es-theme" className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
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

          {/* Sliders + Input Numérico C1–C5 */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090E1A]/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Notas por Competência (C1–C5)
              </span>
              <span className="font-mono text-sm font-extrabold text-[#241EA8] dark:text-[#818CF8] tabular-nums">
                Total: {computedPreviewTotal}/1000
              </span>
            </div>
            <div className="space-y-3">
              {[
                { id: 'c1', label: 'C1 — Norma culta', val: c1Score, set: setC1Score },
                { id: 'c2', label: 'C2 — Tema e repertório', val: c2Score, set: setC2Score },
                { id: 'c3', label: 'C3 — Projeto de texto', val: c3Score, set: setC3Score },
                { id: 'c4', label: 'C4 — Coesão textual', val: c4Score, set: setC4Score },
                { id: 'c5', label: 'C5 — Proposta de intervenção', val: c5Score, set: setC5Score },
              ].map((comp) => (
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
                    value={comp.val}
                    onChange={(e) => comp.set(Number(e.target.value))}
                    className="col-span-8 sm:col-span-5 h-2 cursor-pointer"
                  />
                  <input
                    type="number"
                    aria-label={`Nota numérica ${comp.label}`}
                    min={0}
                    max={200}
                    step={20}
                    value={comp.val}
                    onChange={(e) =>
                      comp.set(Math.min(200, Math.max(0, Number(e.target.value) || 0)))
                    }
                    className="col-span-4 sm:col-span-2 min-h-[38px] px-2 py-1 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-right font-mono text-xs font-bold tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Drag-and-Drop Upload de Folhas Manuscritas & Correção */}
          <div className="space-y-3">
            <div className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Fotos da Redação Manuscrita & Correção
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
                void handleDropFiles(e.dataTransfer.files, 'essay');
              }}
              className={`flex flex-col items-center justify-center text-center p-5 rounded-2xl border-2 border-dashed color-transition cursor-pointer ${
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
                  void handleDropFiles(e.target.files, 'essay');
                  e.target.value = '';
                }}
              />
            </label>

            {essayImages.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {essayImages.map((img) => (
                  <div
                    key={img.id}
                    className="relative group rounded-xl border border-slate-200 dark:border-white/[0.08] overflow-hidden bg-slate-100 dark:bg-[#1B2436]"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxImage({ label: img.label, dataUrl: img.dataUrl })}
                      title="Ampliar foto para conferir nitidez"
                      className="relative block w-full aspect-[4/3] cursor-pointer"
                    >
                      <img
                        src={img.dataUrl}
                        alt={img.label}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-950/70 text-[10px] font-medium text-white opacity-90 group-hover:opacity-100 transition-opacity duration-200">
                        <ZoomIn className="w-3 h-3" />
                        Conferir
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (img.storagePath) void deleteEssayAsset(img.storagePath);
                        setEssayImages((prev) => prev.filter((x) => x.id !== img.id));
                      }}
                      aria-label={`Remover foto ${img.label}`}
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-slate-950/75 text-white inline-flex items-center justify-center hover:bg-red-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <div className="px-2 py-1 flex items-center justify-between gap-1.5 text-[10px] text-slate-600 dark:text-slate-300 bg-white/95 dark:bg-[#111827]/95">
                      <span className="truncate">{img.label}</span>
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
                void handleDropFiles(e.dataTransfer.files, 'correction');
              }}
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-dashed cursor-pointer color-transition ${
                isDraggingCorrection
                  ? 'border-[#241EA8] bg-[#241EA8]/5'
                  : 'border-slate-300 dark:border-white/[0.12] bg-slate-50/40 dark:bg-[#1B2436]/40'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {correctionFileUrl &&
                (correctionFileUrl.startsWith('data:image/') ||
                  /\.(jpg|jpeg|png|webp)(\?|$)/i.test(correctionFileName || '')) ? (
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                      setLightboxImage({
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
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      Otimizado · {formatFileSizeKb(correctionFileSizeBytes)}
                      {correctionFileUrl?.startsWith('data:image/') ? ' · clique na miniatura para ampliar' : ''}
                    </span>
                  ) : null}
                </div>
              </div>
              {correctionFileName ? (
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.preventDefault();
                    if (correctionStoragePath) void deleteEssayAsset(correctionStoragePath);
                    setCorrectionFileName(undefined);
                    setCorrectionFileUrl(undefined);
                    setCorrectionStoragePath(undefined);
                    setCorrectionFileSizeBytes(undefined);
                  }}
                  className="text-xs font-semibold text-red-600 dark:text-red-400 shrink-0 cursor-pointer"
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
                  void handleDropFiles(e.target.files, 'correction');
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

          {/* Prazos Tribunal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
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
            <div>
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
            <div>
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
            <div>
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
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isDelivered}
                onChange={(e) => setIsDelivered(e.target.checked)}
                className="w-4 h-4 accent-[#3B49DF]"
              />
              Entregue
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isAnnulled}
                onChange={(e) => setIsAnnulled(e.target.checked)}
                className="w-4 h-4 accent-red-600"
              />
              Anulada
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isBlank}
                onChange={(e) => setIsBlank(e.target.checked)}
                className="w-4 h-4 accent-amber-600"
              />
              Em branco
            </label>
          </div>

          {/* Checklist de Desvios C1–C5 */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Desvios por Competência ({activeComp.toUpperCase()})
              </span>
              <div className="flex gap-1">
                {(['c1', 'c2', 'c3', 'c4', 'c5'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setActiveComp(k)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      activeComp === k
                        ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white'
                        : 'bg-slate-100 dark:bg-[#1B2436] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {k.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto overflow-x-hidden pr-1">
              {ESSAY_DIAGNOSTIC_CRITERIA[activeComp].map((crit) => {
                const mapGetter = {
                  c1: diagnosticsC1,
                  c2: diagnosticsC2,
                  c3: diagnosticsC3,
                  c4: diagnosticsC4,
                  c5: diagnosticsC5,
                }[activeComp];
                const mapSetter = {
                  c1: setDiagnosticsC1,
                  c2: setDiagnosticsC2,
                  c3: setDiagnosticsC3,
                  c4: setDiagnosticsC4,
                  c5: setDiagnosticsC5,
                }[activeComp];
                const val = mapGetter[crit] ?? 0;
                return (
                  <div
                    key={crit}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/[0.08] text-xs"
                  >
                    <span className="truncate text-slate-700 dark:text-slate-300">{crit}</span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      aria-label={`Ocorrências de ${crit}`}
                      value={val}
                      onChange={(e) => {
                        const n = Math.max(0, Number(e.target.value) || 0);
                        mapSetter((prev) => ({ ...prev, [crit]: n }));
                      }}
                      className="w-14 px-2 py-1 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-right font-mono tabular-nums"
                    />
                  </div>
                );
              })}
            </div>

            <input
              type="text"
              aria-label={`Anotação para ${activeComp.toUpperCase()}`}
              value={competencyNotes[activeComp]}
              onChange={(e) =>
                setCompetencyNotes((prev) => ({ ...prev, [activeComp]: e.target.value }))
              }
              placeholder={`Anotação do professor para ${activeComp.toUpperCase()}...`}
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="es-notes-gen" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Anotações gerais (visível no relatório)
              </label>
              <textarea
                id="es-notes-gen"
                rows={2}
                value={teacherNotesGeneral}
                onChange={(e) => setTeacherNotesGeneral(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm"
              />
            </div>
            <div>
              <label htmlFor="es-notes-trib" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Anotações do Tribunal (prazos/ocorrências)
              </label>
              <textarea
                id="es-notes-trib"
                rows={2}
                value={teacherNotesTribunal}
                onChange={(e) => setTeacherNotesTribunal(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm"
              />
            </div>
          </div>
        </form>
      </SlideOverDrawer>

      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
