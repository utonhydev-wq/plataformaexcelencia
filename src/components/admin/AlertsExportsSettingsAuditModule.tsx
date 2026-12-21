import React, { useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import {
  DEFAULT_PDF_BLOCKS,
  exportBackupJson,
  exportPortalExcel,
  exportRowsCsv,
  exportStudentInstitutionalPdf,
  parseBackupJson,
  type PdfReportBlocks,
} from '../../services/exportService';
import type { AlertStatus } from '../../types/academic';
import {
  clampDecimalFromInput,
  clampIntFromInput,
  sanitizeDecimalInput,
  sanitizeDigitsInput,
} from '../../utils/numericInputUtils';
import { CustomSelect } from '../CustomSelect';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC]';
const CARD_CLASS =
  'bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs dark:shadow-none';

export function AlertsModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, allAlerts, updateAlertStatus, notify } = usePortal();
  const rows = allAlerts.filter(
    (a) => selectedStudentId === 'all' || a.studentId === selectedStudentId
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Alertas Pedagógicos ({rows.length})
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
          Detecção automática de frequência abaixo da meta, baixo aproveitamento, estagnação e atrasos.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className={`${CARD_CLASS} p-8 text-center text-sm text-slate-500 dark:text-[#94A3B8]`}>
          Nenhum alerta pedagógico ativo para o filtro selecionado.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((al) => {
            const st = state.students.find((s) => s.id === al.studentId);
            return (
              <div
                key={al.id}
                className={`${CARD_CLASS} p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      al.severity === 'Crítica'
                        ? 'text-red-500'
                        : al.severity === 'Alta'
                          ? 'text-amber-500'
                          : 'text-cyan-500'
                    }`}
                  />
                  <div className="space-y-1">
                    <div className="text-xs flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                        {al.alertType}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-[#241EA8] dark:text-[#818CF8]">
                        {st?.fullName} ({st?.studentCode})
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                        {al.severity}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{al.description}</p>
                  </div>
                </div>
                <CustomSelect
                  aria-label={`Status do alerta ${al.alertType}`}
                  value={al.status}
                  onChange={(val) => {
                    updateAlertStatus(al.id, val as AlertStatus);
                    notify('Status do alerta atualizado');
                  }}
                  options={[
                    { value: 'Pendente', label: 'Pendente' },
                    { value: 'Em acompanhamento', label: 'Em acompanhamento' },
                    { value: 'Resolvido', label: 'Resolvido' },
                    { value: 'Desconsiderado', label: 'Desconsiderado' },
                  ]}
                  className="min-w-[175px] !text-xs font-semibold shrink-0"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ExportsModule({ selectedStudentId }: { selectedStudentId: string }) {
  const { state, recordAuditExport, notify } = usePortal();
  const [studentId, setStudentId] = useState(
    selectedStudentId !== 'all' ? selectedStudentId : state.students[0]?.id ?? ''
  );
  const [blocks, setBlocks] = useState<PdfReportBlocks>(DEFAULT_PDF_BLOCKS);

  const selectedStudent = state.students.find((s) => s.id === studentId) ?? state.students[0];

  const toggleBlock = (key: keyof PdfReportBlocks) =>
    setBlocks((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleExportPdf = () => {
    if (!selectedStudent) return;
    exportStudentInstitutionalPdf(selectedStudent, state, blocks, true);
    recordAuditExport(`PDF Institucional Personalizado (${selectedStudent.studentCode})`);
    notify('PDF institucional gerado');
  };

  const handleExportExcel = () => {
    exportPortalExcel(state, selectedStudentId === 'all' ? undefined : selectedStudentId);
    recordAuditExport('Planilha Excel (.xlsx) Plataforma Excelência');
    notify('Planilha Excel (.xlsx) exportada');
  };

  const handleExportCsv = () => {
    const headers = ['Codigo', 'Nome', 'Email', 'Curso', 'Instituicao', 'Status'];
    const rows = state.students.map((s) => [
      s.studentCode,
      s.fullName,
      s.loginEmail,
      s.targetCourse,
      s.targetInstitution,
      s.status,
    ]);
    exportRowsCsv('Plataforma_Excelencia_Alunos_2027.csv', headers, rows);
    recordAuditExport('Exportação CSV de Alunos');
    notify('Cadastro exportado em CSV');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Relatórios e Exportações
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
          Gere PDF institucional personalizado ou exporte dados completos em Excel (.xlsx) e CSV.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={`lg:col-span-7 ${CARD_CLASS} p-5 space-y-4`}>
          <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            <FileText className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
            Construtor de PDF Institucional
          </div>

          <div>
            <label htmlFor="exp-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
              Estudante
            </label>
            <CustomSelect
              id="exp-st"
              aria-label="Estudante"
              value={selectedStudent?.id ?? ''}
              onChange={setStudentId}
              options={state.students.map((s) => ({
                value: s.id,
                label: `${s.fullName} (${s.studentCode})`,
              }))}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
            {[
              { key: 'cover', label: 'Capa Oficial 2027 (4 Faixas)' },
              { key: 'summary', label: 'Resumo Executivo de KPIs' },
              { key: 'essays', label: 'Redações ENEM (C1–C5)' },
              { key: 'subjects', label: 'Desempenho por Disciplina' },
              { key: 'attendance', label: 'Frequência e Diário de Classe' },
              { key: 'readingsAndActivities', label: 'Leituras e Atividades' },
              { key: 'difficultiesAndGoals', label: 'Dificuldades e Metas' },
              { key: 'comments', label: 'Pareceres do Prof. Felipe Henry' },
            ].map((item) => (
              <label key={item.key} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={blocks[item.key as keyof PdfReportBlocks]}
                  onChange={() => toggleBlock(item.key as keyof PdfReportBlocks)}
                  className="w-4 h-4 accent-[#3B49DF]"
                />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {item.label}
                </span>
              </label>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!selectedStudent}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Gerar e Baixar PDF Institucional
          </button>
        </div>

        <div className={`lg:col-span-5 ${CARD_CLASS} p-5 space-y-4`}>
          <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            Planilhas e Dados Abertos
          </div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] leading-relaxed">
            Exporte tabelas completas de alunos, redações, avaliações, questões e frequência para Excel ou arquivamento.
          </p>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleExportExcel}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar Planilha Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-[#1B2436] cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Exportar Cadastro em CSV (UTF-8)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsModule() {
  const { state, updateSettings, restoreBackupState, resetDemoData, isDemoMode, recordAuditExport, notify } =
    usePortal();
  const [restoreMsg, setRestoreMsg] = useState<string | null>(null);
  const [wAssessText, setWAssessText] = useState(String(state.settings.gradeWeightAssessments));
  const [wEssayText, setWEssayText] = useState(String(state.settings.gradeWeightEssays));
  const [attTargetText, setAttTargetText] = useState(String(state.settings.attendanceTargetPct));
  const [minStText, setMinStText] = useState(String(state.settings.minStudentsForComparison));

  const handleRestore = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseBackupJson(String(reader.result ?? ''));
      if (!parsed) {
        setRestoreMsg('Arquivo JSON inválido ou incompatível.');
        return;
      }
      restoreBackupState(parsed);
      setRestoreMsg('Backup restaurado com sucesso.');
      notify('Backup restaurado com sucesso');
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Configurações e Backup
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
          Pesos de cálculo, metas de frequência, privacidade e cópias de segurança.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={`${CARD_CLASS} p-5 space-y-4`}>
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Pesos da Média Acadêmica & Metas
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="set-w-assess" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Peso Avaliações (0–1)
              </label>
              <input
                id="set-w-assess"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={wAssessText}
                onChange={(e) => setWAssessText(sanitizeDecimalInput(e.target.value, 5))}
                onBlur={() => {
                  const val = clampDecimalFromInput(wAssessText, 0, 1, 0.6);
                  setWAssessText(String(val));
                  updateSettings({ gradeWeightAssessments: val });
                }}
                className={`${INPUT_CLASS} font-mono text-base sm:text-sm tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="set-w-essay" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Peso Redações (0–1)
              </label>
              <input
                id="set-w-essay"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={wEssayText}
                onChange={(e) => setWEssayText(sanitizeDecimalInput(e.target.value, 5))}
                onBlur={() => {
                  const val = clampDecimalFromInput(wEssayText, 0, 1, 0.4);
                  setWEssayText(String(val));
                  updateSettings({ gradeWeightEssays: val });
                }}
                className={`${INPUT_CLASS} font-mono text-base sm:text-sm tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="set-att-target" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Meta de Frequência (%)
              </label>
              <input
                id="set-att-target"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={attTargetText}
                onChange={(e) => setAttTargetText(sanitizeDigitsInput(e.target.value, 3))}
                onBlur={() => {
                  const val = clampIntFromInput(attTargetText, 50, 100, 85);
                  setAttTargetText(String(val));
                  updateSettings({ attendanceTargetPct: val });
                }}
                className={`${INPUT_CLASS} font-mono text-base sm:text-sm tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="set-min-st" className="block text-xs text-slate-500 dark:text-[#94A3B8] mb-1">
                Mín. Alunos p/ Comparação
              </label>
              <input
                id="set-min-st"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={minStText}
                onChange={(e) => setMinStText(sanitizeDigitsInput(e.target.value, 2))}
                onBlur={() => {
                  const val = clampIntFromInput(minStText, 2, 20, 3);
                  setMinStText(String(val));
                  updateSettings({ minStudentsForComparison: val });
                }}
                className={`${INPUT_CLASS} font-mono text-base sm:text-sm tabular-nums`}
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={state.settings.enableAnonymousClassComparison}
              onChange={(e) =>
                updateSettings({ enableAnonymousClassComparison: e.target.checked })
              }
              className="w-4 h-4 accent-[#3B49DF]"
            />
            Exibir média anônima da turma no portal do estudante
          </label>
        </div>

        <div className={`${CARD_CLASS} p-5 space-y-4`}>
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#241EA8] dark:text-[#818CF8]" />
            Backup e Restauração (JSON)
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] leading-relaxed">
            Exporte uma cópia integral do portal ou restaure um arquivo salvo anteriormente.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                exportBackupJson(state);
                recordAuditExport('Backup Completo JSON');
                notify('Backup JSON baixado');
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Baixar Backup JSON
            </button>

            <label className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-white/[0.1] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1B2436]">
              <Upload className="w-4 h-4" /> Restaurar JSON
              <input
                type="file"
                accept="application/json"
                className="sr-only"
                onChange={(e) => handleRestore(e.target.files?.[0] ?? null)}
              />
            </label>

            {isDemoMode && (
              <button
                type="button"
                onClick={() => {
                  resetDemoData();
                  setRestoreMsg('Dados restaurados para o estado inicial.');
                  notify('Dados iniciais restaurados');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-amber-300 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Redefinir Dados
              </button>
            )}
          </div>
          {restoreMsg && (
            <p className="text-xs font-medium text-[#241EA8] dark:text-[#818CF8]">{restoreMsg}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export function AuditDiaryModule() {
  const { state } = usePortal();
  const privateDiary = state.comments.filter((c) => c.visibility === 'private_teacher' || c.isDiaryEntry);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Auditoria e Diário Privado
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Histórico de alterações e anotações restritas ao Prof. Felipe Henry.
          </p>
        </div>
        <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4" />
          Acesso restrito ao administrador
        </div>
      </div>

      <section className={`${CARD_CLASS} p-5 space-y-3`}>
        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Diário Pedagógico Privado ({privateDiary.length})
        </h3>
        {privateDiary.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Nenhum registro privado no diário. Adicione entradas privadas em "Comentários".
          </p>
        ) : (
          <div className="space-y-2.5">
            {privateDiary.map((d) => {
              const st = state.students.find((s) => s.id === d.studentId);
              return (
                <div
                  key={d.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#090E1A]/60 border border-slate-200/80 dark:border-white/[0.06]"
                >
                  <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {st?.fullName}
                    </span>{' '}
                    · <span className="font-mono">{d.commentDate}</span>
                  </div>
                  <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">
                    {d.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{d.body}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={`${CARD_CLASS} overflow-hidden`}>
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08]">
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Histórico de Auditoria ({state.auditLogs.length} eventos)
          </h3>
        </div>
        <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-5 py-2.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090E1A]/50 text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
          <div className="col-span-3">Data / Hora</div>
          <div className="col-span-2">Autor</div>
          <div className="col-span-2">Operação</div>
          <div className="col-span-2">Entidade</div>
          <div className="col-span-3">Detalhes</div>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {state.auditLogs.map((log) => (
            <div
              key={log.id}
              className="px-4 sm:px-5 py-3 text-xs hover:bg-slate-50/60 dark:hover:bg-[#1B2436]/40 transition-colors flex flex-col gap-1 sm:grid sm:grid-cols-12 sm:items-center sm:gap-3"
            >
              <div className="sm:col-span-3 font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] tabular-nums truncate">
                {log.occurredAt.replace('T', ' ').slice(0, 19)}
              </div>
              <div className="sm:col-span-2 font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate min-w-0">
                {log.actorName}
              </div>
              <div className="sm:col-span-2 font-mono font-bold text-[#241EA8] dark:text-[#818CF8] truncate min-w-0">
                {log.operation}
              </div>
              <div className="sm:col-span-2 font-mono text-slate-600 dark:text-slate-300 truncate min-w-0">
                {log.entity} ({log.recordId})
              </div>
              <div className="sm:col-span-3 text-slate-600 dark:text-slate-300 truncate min-w-0">
                {log.previousValue ? `${log.previousValue} → ` : ''}
                {log.currentValue ?? '—'}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
