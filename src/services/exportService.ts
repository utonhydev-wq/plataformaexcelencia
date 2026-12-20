import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { PortalState, Student } from '../types/academic';
import {
  calculateAcademicAverage,
  calculateAttendanceStats,
  calculateProductivityIndex,
  calculateSubjectPerformance,
} from '../utils/academicMetrics';

export interface PdfReportBlocks {
  cover: boolean;
  summary: boolean;
  essays: boolean;
  subjects: boolean;
  attendance: boolean;
  readingsAndActivities: boolean;
  difficultiesAndGoals: boolean;
  comments: boolean;
}

export const DEFAULT_PDF_BLOCKS: PdfReportBlocks = {
  cover: true,
  summary: true,
  essays: true,
  subjects: true,
  attendance: true,
  readingsAndActivities: true,
  difficultiesAndGoals: true,
  comments: true,
};

let cachedLogoEscuraDataUrl: string | null = null;
let cachedLogoAspect = 3.2;

if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 640;
      canvas.height = img.naturalHeight || 200;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        cachedLogoEscuraDataUrl = canvas.toDataURL('image/png');
        if (img.naturalWidth && img.naturalHeight) {
          cachedLogoAspect = img.naturalWidth / img.naturalHeight;
        }
      }
    } catch {
      // ignore canvas taint errors and rely on fallback text
    }
  };
  img.src = '/logo-escura.png';
}

/**
 * Gera PDF institucional da Plataforma Excelência (com capa 2026, faixas editoriais e blocos configuráveis).
 */
export function exportStudentInstitutionalPdf(
  student: Student,
  state: PortalState,
  blocks: PdfReportBlocks = DEFAULT_PDF_BLOCKS,
  isTeacherCopy = true
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  const publishedOnly = !isTeacherCopy;
  const stAssess = state.assessments.filter(
    (a) => a.studentId === student.id && (!publishedOnly || a.isPublished)
  );
  const stEssays = state.essays.filter(
    (e) => e.studentId === student.id && (!publishedOnly || e.isPublished)
  );
  const stAtt = state.attendance.filter(
    (a) => a.studentId === student.id && (!publishedOnly || a.isPublished)
  );
  const stQuestions = state.questions.filter(
    (q) => q.studentId === student.id && (!publishedOnly || q.isPublished)
  );
  const stReadings = state.readings.filter(
    (r) => r.studentId === student.id && (!publishedOnly || r.isPublished)
  );
  const stActivities = state.activities.filter(
    (a) => a.studentId === student.id && (!publishedOnly || a.isPublished)
  );
  const stGoals = state.goals.filter(
    (g) => g.studentId === student.id && (!publishedOnly || g.isPublished)
  );
  const stDiff = state.difficulties.filter(
    (d) => d.studentId === student.id && (!publishedOnly || d.isPublished)
  );
  const stComments = state.comments.filter(
    (c) =>
      c.studentId === student.id &&
      (!publishedOnly || (c.visibility === 'public_student' && !c.isDiaryEntry))
  );

  const acad = calculateAcademicAverage(stAssess, stEssays, state.settings);
  const att = calculateAttendanceStats(stAtt);
  const prod = calculateProductivityIndex({
    questions: stQuestions,
    essays: stEssays,
    readings: stReadings,
    activities: stActivities,
    goals: stGoals,
    attendance: stAtt,
    settings: state.settings,
  });

  // 1. CAPA OFICIAL PLATAFORMA EXCELÊNCIA 2026
  if (blocks.cover) {
    // 4 faixas verticais à esquerda (Verde, Magenta, Âmbar, Ciano)
    const stripeColors: [number, number, number][] = [
      [34, 197, 94],
      [236, 72, 153],
      [245, 158, 11],
      [6, 182, 212],
    ];
    stripeColors.forEach(([r, g, b], idx) => {
      doc.setFillColor(r, g, b);
      doc.rect(0, 58 + idx * 36, 22, 34, 'F');
    });

    // Marca oficial topo direito (/logo-escura.png com fallback tipográfico)
    if (cachedLogoEscuraDataUrl) {
      const logoH = 14;
      const logoW = Math.min(54, logoH * cachedLogoAspect);
      doc.addImage(cachedLogoEscuraDataUrl, 'PNG', pageW - 20 - logoW, 18, logoW, logoH);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(17, 19, 34);
      doc.text('PLATAFORMA', pageW - 20, 24, { align: 'right' });
      doc.setTextColor(36, 30, 168);
      doc.text('EXCELÊNCIA', pageW - 20, 30, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(75, 85, 99);
      doc.text('Prof. Felipe Henry', pageW - 20, 35, { align: 'right' });
    }

    // Ano e título
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(6, 182, 212);
    doc.text('2026', 34, 72);

    doc.setDrawColor(17, 19, 34);
    doc.setLineWidth(1.2);
    doc.line(34, 78, pageW - 24, 78);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(34);
    doc.setTextColor(17, 19, 34);
    doc.text('Relatório do', 34, 102);
    doc.text('aluno', 34, 118);

    doc.line(34, 132, pageW - 24, 132);

    // Identificação do aluno
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.setTextColor(17, 19, 34);
    doc.text(student.fullName, pageW / 2, 178, { align: 'center' });

    doc.setFont('courier', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(36, 30, 168);
    doc.text(student.studentCode, pageW / 2, 188, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(75, 85, 99);
    doc.text(
      `Objetivo: ${student.targetCourse || 'Não informado'} · ${student.targetInstitution || 'Instituição alvo'}`,
      pageW / 2,
      198,
      { align: 'center' }
    );
    doc.text(
      `Emitido em ${new Date().toLocaleDateString('pt-BR')}`,
      pageW / 2,
      206,
      { align: 'center' }
    );

    if (isTeacherCopy) {
      doc.setFontSize(8);
      doc.setTextColor(107, 114, 128);
      doc.text('*USO EXCLUSIVO DO PROFESSOR', pageW - 18, pageH - 12, { align: 'right' });
    }

    doc.addPage();
  }

  let y = 20;
  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 18) {
      doc.addPage();
      y = 20;
    }
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(18);
    doc.setFillColor(36, 30, 168);
    doc.rect(14, y, 3, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(25, 20, 122);
    doc.text(title, 20, y + 5);
    y += 11;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(31, 41, 55);
  };

  // Cabeçalho da página interna
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(36, 30, 168);
  doc.text('PORTAL DE DESEMPENHO ACADÊMICO — PLATAFORMA EXCELÊNCIA', 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(107, 114, 128);
  doc.text(`${student.fullName} (${student.studentCode})`, pageW - 14, 12, { align: 'right' });
  doc.setDrawColor(229, 231, 235);
  doc.line(14, 15, pageW - 14, 15);
  y = 22;

  if (blocks.summary) {
    drawSectionHeader('1. Resumo Executivo de Desempenho');
    const lines = [
      `Média Acadêmica Geral (Notas + Redações): ${acad.overallPct !== null ? `${acad.overallPct}%` : 'Sem registros'}`,
      `Média em Avaliações: ${acad.assessmentsPct !== null ? `${acad.assessmentsPct}%` : 'Sem registros'}  |  Média em Redações: ${acad.essaysAvgScore !== null ? `${acad.essaysAvgScore} pts` : 'Sem registros'}`,
      `Índice de Produtividade Acadêmica (independente da nota): ${prod.index !== null ? `${prod.index}/100` : 'Sem registros'}`,
      `Frequência Geral: ${att.attendanceRatePct !== null ? `${att.attendanceRatePct}%` : 'Sem registros'} (${att.unjustifiedAbsences} falta(s) não justificada(s), ${att.justifiedAbsences + att.illnessAbsences} justificada(s)/doença)`,
      `Questões resolvidas: ${stQuestions.reduce((a, b) => a + b.totalQuestions, 0)}  |  Páginas lidas: ${stReadings.reduce((a, b) => a + b.pagesRead, 0)}  |  Atividades extracurriculares: ${stActivities.length}`,
    ];
    lines.forEach((line) => {
      ensureSpace(6);
      doc.text(line, 16, y);
      y += 5.5;
    });
    y += 4;
  }

  if (blocks.essays) {
    drawSectionHeader('2. Redações (ENEM C1–C5 e Tribunal do Santo Ofício)');
    if (stEssays.length === 0) {
      doc.text('Nenhuma redação registrada no período.', 16, y);
      y += 6;
    } else {
      stEssays.forEach((e, idx) => {
        ensureSpace(16);
        doc.setFont('helvetica', 'bold');
        doc.text(`${idx + 1}. ${e.theme} — ${e.totalScore}/${e.maxScore} pts (${e.completionMinutes} min)`, 16, y);
        y += 5;
        doc.setFont('helvetica', 'normal');
        doc.text(
          `C1: ${e.c1Score} | C2: ${e.c2Score} | C3: ${e.c3Score} | C4: ${e.c4Score} | C5: ${e.c5Score} | Entregue: ${e.isDelivered ? 'Sim' : 'Não'} | Anulada: ${e.isAnnulled ? 'Sim' : 'Não'}`,
          18,
          y
        );
        y += 5;
        if (e.recommendations) {
          const recLines = doc.splitTextToSize(`Recomendações: ${e.recommendations}`, pageW - 34);
          ensureSpace(recLines.length * 4.5);
          doc.text(recLines, 18, y);
          y += recLines.length * 4.5 + 2;
        }
      });
    }
    y += 3;
  }

  if (blocks.subjects) {
    drawSectionHeader('3. Desempenho por Disciplina');
    const perf = calculateSubjectPerformance(student.id, state, publishedOnly).filter(
      (p) => p.combinedPct !== null || p.masteryAvg !== null
    );
    if (perf.length === 0) {
      doc.text('Sem registros disciplinares suficientes.', 16, y);
      y += 6;
    } else {
      perf.forEach((p) => {
        ensureSpace(6);
        doc.text(
          `${p.subjectName} (${p.area}): Aproveitamento ${p.combinedPct !== null ? `${p.combinedPct}%` : '—'} | Questões: ${p.questionsCorrect}/${p.questionsTotal} | Domínio médio: ${p.masteryAvg !== null ? `${p.masteryAvg}/6` : '—'}`,
          16,
          y
        );
        y += 5.5;
      });
    }
    y += 3;
  }

  if (blocks.attendance) {
    drawSectionHeader('4. Frequência e Diário de Classe');
    stAtt.slice(0, 12).forEach((a) => {
      ensureSpace(6);
      doc.text(`${a.classDate} (${a.classTime}) — ${a.status}: ${a.contentTaught}`, 16, y);
      y += 5.2;
    });
    y += 3;
  }

  if (blocks.readingsAndActivities) {
    drawSectionHeader('5. Leituras e Atividades Extracurriculares');
    stReadings.forEach((r) => {
      ensureSpace(6);
      doc.text(`Leitura: ${r.bookTitle} (${r.pagesRead} págs. em ${r.readingDate})`, 16, y);
      y += 5.2;
    });
    stActivities.forEach((act) => {
      ensureSpace(6);
      doc.text(`Atividade [${act.category}]: ${act.title} — ${act.status}`, 16, y);
      y += 5.2;
    });
    y += 3;
  }

  if (blocks.difficultiesAndGoals) {
    drawSectionHeader('6. Mapa de Dificuldades e Metas Individuais');
    stDiff.forEach((d) => {
      ensureSpace(10);
      const txt = doc.splitTextToSize(
        `[${d.priority} · ${d.status}] ${d.problemDescription} -> Plano: ${d.revisionPlan}`,
        pageW - 32
      );
      doc.text(txt, 16, y);
      y += txt.length * 4.5 + 2;
    });
    stGoals.forEach((g) => {
      ensureSpace(6);
      const pct = g.targetValue > 0 ? Math.min(100, Math.round((g.currentValue / g.targetValue) * 100)) : 0;
      doc.text(`Meta: ${g.title} — ${g.currentValue}/${g.targetValue} ${g.unit} (${pct}%) · Prazo: ${g.dueDate}`, 16, y);
      y += 5.2;
    });
    y += 3;
  }

  if (blocks.comments && stComments.length > 0) {
    drawSectionHeader('7. Parecer e Comentários Pedagógicos — Prof. Felipe Henry');
    stComments.forEach((c) => {
      ensureSpace(14);
      doc.setFont('helvetica', 'bold');
      doc.text(`${c.commentDate} — ${c.title}`, 16, y);
      y += 4.8;
      doc.setFont('helvetica', 'normal');
      const wrapped = doc.splitTextToSize(c.body, pageW - 32);
      ensureSpace(wrapped.length * 4.5);
      doc.text(wrapped, 16, y);
      y += wrapped.length * 4.5 + 3;
    });
  }

  doc.save(`Relatorio_Excelencia_2026_${student.studentCode}.pdf`);
}

/**
 * Exportação real para Excel (.xlsx) com abas estruturadas da Plataforma Excelência.
 */
export function exportPortalExcel(state: PortalState, studentId?: string): void {
  const wb = XLSX.utils.book_new();
  const filterByStudent = <T extends { studentId: string }>(arr: T[]) =>
    studentId ? arr.filter((item) => item.studentId === studentId) : arr;

  const studentRows = (studentId ? state.students.filter((s) => s.id === studentId) : state.students).map(
    (s) => ({
      Codigo: s.studentCode,
      Nome: s.fullName,
      Email_Login: s.loginEmail,
      Curso_Alvo: s.targetCourse,
      Instituicao: s.targetInstitution,
      Status: s.status,
      Relatorio_Publicado: s.reportPublished ? 'Sim' : 'Não',
    })
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(studentRows), 'Alunos');

  const essayRows = filterByStudent(state.essays).map((e) => ({
    Aluno_ID: e.studentId,
    Tema: e.theme,
    Envio: e.sentAt,
    Prazo: e.dueAt,
    Entrega: e.submittedAt ?? 'Não entregue',
    Minutos: e.completionMinutes,
    C1: e.c1Score,
    C2: e.c2Score,
    C3: e.c3Score,
    C4: e.c4Score,
    C5: e.c5Score,
    Nota_Total: e.totalScore,
    Publicada: e.isPublished ? 'Sim' : 'Não',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(essayRows), 'Redacoes');

  const assessRows = filterByStudent(state.assessments).map((a) => ({
    Aluno_ID: a.studentId,
    Disciplina_ID: a.subjectId,
    Titulo: a.title,
    Tipo: a.assessmentType,
    Data: a.assessmentDate,
    Nota: a.score,
    Maximo: a.maxScore,
    Peso: a.weight,
    Publicada: a.isPublished ? 'Sim' : 'Não',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(assessRows), 'Avaliacoes');

  const questionRows = filterByStudent(state.questions).map((q) => ({
    Aluno_ID: q.studentId,
    Disciplina_ID: q.subjectId,
    Data: q.logDate,
    Questoes: q.totalQuestions,
    Acertos: q.correctAnswers,
    Aproveitamento_Pct:
      q.totalQuestions > 0 ? Math.round((q.correctAnswers / q.totalQuestions) * 100) : 0,
    Dificuldade: q.difficulty,
    Banca: q.sourceBoard,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(questionRows), 'Questoes');

  const attendanceRows = filterByStudent(state.attendance).map((a) => ({
    Aluno_ID: a.studentId,
    Data: a.classDate,
    Horario: a.classTime,
    Situacao: a.status,
    Conteudo: a.contentTaught,
    Observacoes: a.observations,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(attendanceRows), 'Frequencia');

  XLSX.writeFile(wb, `Plataforma_Excelencia_2026_${studentId ? 'Individual' : 'Turma'}.xlsx`);
}

/**
 * Exportação real em CSV UTF-8 (com BOM para compatibilidade direta com Excel em Português).
 */
export function exportRowsCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",;\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

/**
 * Backup completo JSON da plataforma.
 */
export function exportBackupJson(state: PortalState): void {
  const payload = {
    schemaVersion: '2026.1',
    exportedAt: new Date().toISOString(),
    institution: 'Plataforma Excelência — Prof. Felipe Henry',
    data: state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, `Backup_Plataforma_Excelencia_${new Date().toISOString().slice(0, 10)}.json`);
}

/**
 * Valida e interpreta arquivo JSON de restauração.
 */
export function parseBackupJson(rawText: string): PortalState | null {
  try {
    const parsed = JSON.parse(rawText);
    const candidate = parsed?.data ?? parsed;
    if (
      candidate &&
      Array.isArray(candidate.students) &&
      Array.isArray(candidate.subjects) &&
      Array.isArray(candidate.essays) &&
      Array.isArray(candidate.assessments) &&
      candidate.settings &&
      typeof candidate.settings.gradeWeightAssessments === 'number'
    ) {
      return candidate as PortalState;
    }
    return null;
  } catch {
    return null;
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
