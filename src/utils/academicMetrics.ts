import type {
  Assessment,
  AttendanceRecord,
  Essay,
  ExtracurricularActivity,
  MasteryLevel,
  PedagogicalAlert,
  PeriodFilter,
  PlatformSettings,
  PortalState,
  QuestionLog,
  ReadingLog,
  Student,
  StudentGoal,
  TopicMasteryRecord,
} from '../types/academic';

/**
 * Gera o próximo código sequencial individual no padrão PE-2027-XXXX.
 */
export function generateNextStudentCode(existingStudents: Student[], year = 2027): string {
  const prefix = `PE-${year}-`;
  let maxNum = 0;
  for (const s of existingStudents) {
    if (s.studentCode.startsWith(prefix)) {
      const parsed = parseInt(s.studentCode.slice(prefix.length), 10);
      if (!Number.isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

/**
 * Gera uma senha forte individual para o estudante.
 */
export function generateStudentPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  // Embaralhamento simples Fisher-Yates
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/**
 * Calcula automaticamente o atraso em dias entre a data prevista de entrega e a entrega efetiva.
 */
export function calculateEssayDelayDays(dueAt: string, submittedAt: string | null): number {
  if (!dueAt || !submittedAt) return 0;
  const due = new Date(dueAt).getTime();
  const submitted = new Date(submittedAt).getTime();
  if (Number.isNaN(due) || Number.isNaN(submitted) || submitted <= due) return 0;
  return Math.ceil((submitted - due) / (1000 * 60 * 60 * 24));
}

/**
 * Calcula a nota total de uma redação ENEM (0 a 1000) respeitando anulação ou entrega em branco.
 */
export function calculateEssayTotalScore(essay: Pick<
  Essay,
  'c1Score' | 'c2Score' | 'c3Score' | 'c4Score' | 'c5Score' | 'isAnnulled' | 'isBlank' | 'isDelivered'
>): number {
  if (!essay.isDelivered || essay.isAnnulled || essay.isBlank) return 0;
  const sum =
    clampScore(essay.c1Score, 0, 200) +
    clampScore(essay.c2Score, 0, 200) +
    clampScore(essay.c3Score, 0, 200) +
    clampScore(essay.c4Score, 0, 200) +
    clampScore(essay.c5Score, 0, 200);
  return clampScore(sum, 0, 1000);
}

export function clampScore(val: number, min: number, max: number): number {
  if (Number.isNaN(val)) return min;
  return Math.max(min, Math.min(max, val));
}

/**
 * Filtra datas conforme período selecionado (mês, bimestre, trimestre, semestre, ano ou personalizado).
 */
export function isDateInPeriod(
  dateStr: string,
  period: PeriodFilter,
  referenceDate = '2027-06-30',
  customStart?: string,
  customEnd?: string
): boolean {
  if (period === 'all') return true;
  if (!dateStr) return false;
  const d = new Date(dateStr.slice(0, 10) + 'T12:00:00');
  const ref = new Date(referenceDate.slice(0, 10) + 'T12:00:00');
  if (Number.isNaN(d.getTime()) || Number.isNaN(ref.getTime())) return true;

  if (period === 'custom') {
    const startOk = customStart ? d >= new Date(customStart + 'T00:00:00') : true;
    const endOk = customEnd ? d <= new Date(customEnd + 'T23:59:59') : true;
    return startOk && endOk;
  }

  const daysMap: Record<Exclude<PeriodFilter, 'all' | 'custom'>, number> = {
    month: 31,
    bimester: 62,
    trimester: 93,
    semester: 186,
    year: 366,
  };
  const diffDays = (ref.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays >= -30 && diffDays <= daysMap[period];
}

/**
 * Calcula a Média Acadêmica (0 a 100) estritamente separada de frequência e comportamento.
 */
export function calculateAcademicAverage(
  assessments: Assessment[],
  essays: Essay[],
  settings: PlatformSettings
): {
  overallPct: number | null;
  assessmentsPct: number | null;
  essaysAvgScore: number | null;
  essaysPct: number | null;
} {
  let assessmentsPct: number | null = null;
  if (assessments.length > 0) {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const a of assessments) {
      if (a.maxScore <= 0) continue;
      const pct = (a.score / a.maxScore) * 100;
      const w = a.weight > 0 ? a.weight : 1;
      weightedSum += pct * w;
      totalWeight += w;
    }
    if (totalWeight > 0) {
      assessmentsPct = round1(weightedSum / totalWeight);
    }
  }

  const validEssays = essays.filter((e) => e.isDelivered && !e.isAnnulled);
  let essaysAvgScore: number | null = null;
  let essaysPct: number | null = null;
  if (validEssays.length > 0) {
    const sum = validEssays.reduce((acc, e) => acc + e.totalScore, 0);
    essaysAvgScore = round1(sum / validEssays.length);
    const pctSum = validEssays.reduce(
      (acc, e) => acc + (e.maxScore > 0 ? (e.totalScore / e.maxScore) * 100 : 0),
      0
    );
    essaysPct = round1(pctSum / validEssays.length);
  }

  let overallPct: number | null = null;
  if (assessmentsPct !== null && essaysPct !== null) {
    const totalW = settings.gradeWeightAssessments + settings.gradeWeightEssays;
    if (totalW > 0) {
      overallPct = round1(
        (assessmentsPct * settings.gradeWeightAssessments +
          essaysPct * settings.gradeWeightEssays) /
          totalW
      );
    }
  } else if (assessmentsPct !== null) {
    overallPct = assessmentsPct;
  } else if (essaysPct !== null) {
    overallPct = essaysPct;
  }

  return { overallPct, assessmentsPct, essaysAvgScore, essaysPct };
}

/**
 * Estatísticas de frequência diferenciando claramente faltas não justificadas vs. justificadas/doença.
 */
export function calculateAttendanceStats(records: AttendanceRecord[]): {
  totalClasses: number;
  presences: number;
  unjustifiedAbsences: number;
  justifiedAbsences: number;
  illnessAbsences: number;
  delays: number;
  earlyDepartures: number;
  attendanceRatePct: number | null;
  effectiveRateIncludingJustifiedPct: number | null;
  hasRecentAbsence: boolean;
  latestAbsenceDate: string | null;
} {
  const totalClasses = records.length;
  let presences = 0;
  let unjustifiedAbsences = 0;
  let justifiedAbsences = 0;
  let illnessAbsences = 0;
  let delays = 0;
  let earlyDepartures = 0;

  const absenceDates: string[] = [];

  for (const r of records) {
    switch (r.status) {
      case 'Presença':
        presences++;
        break;
      case 'Falta':
        unjustifiedAbsences++;
        absenceDates.push(r.classDate);
        break;
      case 'Falta Justificada':
        justifiedAbsences++;
        absenceDates.push(r.classDate);
        break;
      case 'Doença':
        illnessAbsences++;
        absenceDates.push(r.classDate);
        break;
      case 'Atraso':
        delays++;
        break;
      case 'Saída Antecipada':
        earlyDepartures++;
        break;
    }
  }

  const attended = presences + delays + earlyDepartures;
  const attendanceRatePct = totalClasses > 0 ? round1((attended / totalClasses) * 100) : null;
  const effectiveRateIncludingJustifiedPct =
    totalClasses > 0
      ? round1(((attended + justifiedAbsences + illnessAbsences) / totalClasses) * 100)
      : null;

  absenceDates.sort((a, b) => b.localeCompare(a));
  const latestAbsenceDate = absenceDates[0] ?? null;
  const hasRecentAbsence = unjustifiedAbsences > 0 || justifiedAbsences > 0 || illnessAbsences > 0;

  return {
    totalClasses,
    presences,
    unjustifiedAbsences,
    justifiedAbsences,
    illnessAbsences,
    delays,
    earlyDepartures,
    attendanceRatePct,
    effectiveRateIncludingJustifiedPct,
    hasRecentAbsence,
    latestAbsenceDate,
  };
}

/**
 * Sugestão automática de Nível de Domínio (1 a 6) baseada em questões feitas e % de acerto.
 * Nunca sobrescreve um diagnóstico manual marcado pelo professor.
 */
export function suggestMasteryLevel(questionsDone: number, questionsCorrect: number): MasteryLevel {
  if (questionsDone <= 0) return 1;
  const pct = (questionsCorrect / questionsDone) * 100;
  if (pct < 40) return 2;
  if (pct < 55) return 3;
  if (pct < 72) return 4;
  if (pct < 86) return 5;
  return 6;
}

/**
 * Índice de Produtividade Acadêmica (0 a 100) independente da média de notas.
 * REGRA CRÍTICA: Nunca penaliza categorias em que nenhuma atividade foi proposta ao aluno —
 * os pesos são renormalizados apenas sobre os pilares efetivamente propostos/registrados.
 */
export function calculateProductivityIndex(params: {
  questions: QuestionLog[];
  essays: Essay[];
  readings: ReadingLog[];
  activities: ExtracurricularActivity[];
  goals: StudentGoal[];
  attendance: AttendanceRecord[];
  settings: PlatformSettings;
}): {
  index: number | null;
  breakdown: { key: string; label: string; score: number | null; weightUsed: number }[];
} {
  const { questions, essays, readings, activities, goals, attendance, settings } = params;

  // Pilar 1: Questões (meta de referência 120 questões/mês ou volume registrado)
  const totalQ = questions.reduce((acc, q) => acc + q.totalQuestions, 0);
  const qScore = questions.length > 0 ? Math.min(100, round1((totalQ / 120) * 100)) : null;

  // Pilar 2: Redações (entregas pontuais e concluídas)
  let essayScore: number | null = null;
  if (essays.length > 0) {
    const delivered = essays.filter((e) => e.isDelivered && !e.isBlank).length;
    const onTime = essays.filter(
      (e) => e.isDelivered && calculateEssayDelayDays(e.dueAt, e.submittedAt) === 0
    ).length;
    essayScore = round1(((delivered / essays.length) * 0.7 + (onTime / essays.length) * 0.3) * 100);
  }

  // Pilar 3: Leituras (meta de referência 150 páginas)
  const totalPages = readings.reduce((acc, r) => acc + r.pagesRead, 0);
  const readScore = readings.length > 0 ? Math.min(100, round1((totalPages / 150) * 100)) : null;

  // Pilar 4: Atividades extracurriculares (somente se propostas)
  let actScore: number | null = null;
  if (activities.length > 0) {
    const completed = activities.filter(
      (a) => a.status === 'Entregue' || a.status === 'Avaliada'
    ).length;
    const late = activities.filter((a) => a.status === 'Entregue com atraso').length;
    actScore = round1(((completed + late * 0.65) / activities.length) * 100);
  }

  // Pilar 5: Metas (somente se definidas)
  let goalScore: number | null = null;
  if (goals.length > 0) {
    const avgProgress =
      goals.reduce((acc, g) => acc + Math.min(1, g.targetValue > 0 ? g.currentValue / g.targetValue : 0), 0) /
      goals.length;
    goalScore = round1(avgProgress * 100);
  }

  // Pilar 6: Regularidade (presença/participação nas aulas)
  const attStats = calculateAttendanceStats(attendance);
  const regScore = attStats.attendanceRatePct;

  const rawPillars = [
    { key: 'questions', label: 'Questões', score: qScore, baseWeight: settings.prodWeightQuestions },
    { key: 'essays', label: 'Redações', score: essayScore, baseWeight: settings.prodWeightEssays },
    { key: 'reading', label: 'Leituras', score: readScore, baseWeight: settings.prodWeightReading },
    { key: 'activities', label: 'Atividades', score: actScore, baseWeight: settings.prodWeightActivities },
    { key: 'goals', label: 'Metas', score: goalScore, baseWeight: settings.prodWeightGoals },
    { key: 'regularity', label: 'Regularidade', score: regScore, baseWeight: settings.prodWeightRegularity },
  ];

  const activeWeightSum = rawPillars.reduce(
    (acc, p) => (p.score !== null ? acc + p.baseWeight : acc),
    0
  );

  if (activeWeightSum === 0) {
    return {
      index: null,
      breakdown: rawPillars.map((p) => ({
        key: p.key,
        label: p.label,
        score: null,
        weightUsed: 0,
      })),
    };
  }

  let weightedTotal = 0;
  const breakdown = rawPillars.map((p) => {
    const weightUsed = p.score !== null ? round1((p.baseWeight / activeWeightSum) * 100) : 0;
    if (p.score !== null) {
      weightedTotal += p.score * (p.baseWeight / activeWeightSum);
    }
    return {
      key: p.key,
      label: p.label,
      score: p.score,
      weightUsed,
    };
  });

  return { index: round1(weightedTotal), breakdown };
}

/**
 * Analisa a tendência real de uma série temporal, diferenciando evolução consistente de oscilações pontuais.
 */
export function analyzeTrend(values: number[]): {
  direction: 'evolucao_consistente' | 'oscilacao_pontual' | 'estavel' | 'queda_consistente' | 'dados_insuficientes';
  label: string;
  deltaFirstLast: number;
  slope: number;
} {
  if (values.length < 2) {
    return {
      direction: 'dados_insuficientes',
      label: 'Dados insuficientes para tendência',
      deltaFirstLast: 0,
      slope: 0,
    };
  }

  const n = values.length;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (values[i] - meanY);
    den += (i - meanX) * (i - meanX);
  }
  const slope = den === 0 ? 0 : round1(num / den);
  const deltaFirstLast = round1(values[n - 1] - values[0]);

  // Verifica consistência (oscilação alta quando variância de passos é grande e slope é pequeno)
  let signChanges = 0;
  for (let i = 2; i < n; i++) {
    const prevDiff = values[i - 1] - values[i - 2];
    const currDiff = values[i] - values[i - 1];
    if (prevDiff * currDiff < 0) signChanges++;
  }

  if (Math.abs(slope) < 1.5 && Math.abs(deltaFirstLast) < 4) {
    return { direction: 'estavel', label: 'Desempenho estável', deltaFirstLast, slope };
  }

  if (n >= 4 && signChanges >= n - 2 && Math.abs(slope) < 4) {
    return {
      direction: 'oscilacao_pontual',
      label: 'Oscilação pontual (sem tendência consolidada)',
      deltaFirstLast,
      slope,
    };
  }

  if (slope > 0 && deltaFirstLast > 0) {
    return {
      direction: 'evolucao_consistente',
      label: 'Evolução consistente',
      deltaFirstLast,
      slope,
    };
  }

  if (slope < 0 && deltaFirstLast < 0) {
    return {
      direction: 'queda_consistente',
      label: 'Queda consistente — requer intervenção',
      deltaFirstLast,
      slope,
    };
  }

  return {
    direction: 'oscilacao_pontual',
    label: 'Oscilação pontual',
    deltaFirstLast,
    slope,
  };
}

/**
 * Calcula média anônima da turma respeitando o limite mínimo de privacidade (LGPD).
 */
export function calculateAnonymousClassBenchmark(
  state: PortalState
): {
  allowed: boolean;
  activeCount: number;
  minRequired: number;
  avgAcademicPct: number | null;
  avgEssayScore: number | null;
  avgAttendancePct: number | null;
  avgProductivity: number | null;
} {
  const activeStudents = state.students.filter((s) => s.status === 'active');
  const activeCount = activeStudents.length;
  const minRequired = state.settings.minStudentsForComparison;
  const allowed =
    state.settings.enableAnonymousClassComparison && activeCount >= minRequired;

  if (!allowed) {
    return {
      allowed: false,
      activeCount,
      minRequired,
      avgAcademicPct: null,
      avgEssayScore: null,
      avgAttendancePct: null,
      avgProductivity: null,
    };
  }

  const academicVals: number[] = [];
  const essayVals: number[] = [];
  const attVals: number[] = [];
  const prodVals: number[] = [];

  for (const st of activeStudents) {
    const stAssess = state.assessments.filter((a) => a.studentId === st.id && a.isPublished);
    const stEssays = state.essays.filter((e) => e.studentId === st.id && e.isPublished);
    const stAtt = state.attendance.filter((a) => a.studentId === st.id && a.isPublished);
    const stQ = state.questions.filter((q) => q.studentId === st.id && q.isPublished);
    const stRead = state.readings.filter((r) => r.studentId === st.id && r.isPublished);
    const stAct = state.activities.filter((a) => a.studentId === st.id && a.isPublished);
    const stGoals = state.goals.filter((g) => g.studentId === st.id && g.isPublished);

    const acad = calculateAcademicAverage(stAssess, stEssays, state.settings);
    if (acad.overallPct !== null) academicVals.push(acad.overallPct);
    if (acad.essaysAvgScore !== null) essayVals.push(acad.essaysAvgScore);

    const att = calculateAttendanceStats(stAtt);
    if (att.attendanceRatePct !== null) attVals.push(att.attendanceRatePct);

    const prod = calculateProductivityIndex({
      questions: stQ,
      essays: stEssays,
      readings: stRead,
      activities: stAct,
      goals: stGoals,
      attendance: stAtt,
      settings: state.settings,
    });
    if (prod.index !== null) prodVals.push(prod.index);
  }

  return {
    allowed: true,
    activeCount,
    minRequired,
    avgAcademicPct: averageOrNull(academicVals),
    avgEssayScore: averageOrNull(essayVals),
    avgAttendancePct: averageOrNull(attVals),
    avgProductivity: averageOrNull(prodVals),
  };
}

/**
 * Gera alertas pedagógicos automáticos a partir da fonte única de verdade (sem duplicar alertas existentes).
 */
export function detectPedagogicalAlerts(state: PortalState): PedagogicalAlert[] {
  const generated: PedagogicalAlert[] = [];

  for (const student of state.students.filter((s) => s.status === 'active')) {
    const stAttendance = state.attendance.filter((a) => a.studentId === student.id);
    const attStats = calculateAttendanceStats(stAttendance);

    if (
      attStats.attendanceRatePct !== null &&
      attStats.attendanceRatePct < state.settings.attendanceTargetPct
    ) {
      generated.push({
        id: `auto-att-${student.id}`,
        studentId: student.id,
        alertType: 'Frequência abaixo da meta',
        severity: attStats.attendanceRatePct < 75 ? 'Crítica' : 'Alta',
        description: `Frequência atual de ${attStats.attendanceRatePct}% (meta institucional: ${state.settings.attendanceTargetPct}%). ${attStats.unjustifiedAbsences} falta(s) não justificada(s).`,
        status: 'Pendente',
        teacherNote: '',
        createdAt: new Date().toISOString().slice(0, 10),
        autoGenerated: true,
      });
    }

    const stQuestions = state.questions.filter((q) => q.studentId === student.id);
    const totalQ = stQuestions.reduce((acc, q) => acc + q.totalQuestions, 0);
    const totalCorrect = stQuestions.reduce((acc, q) => acc + q.correctAnswers, 0);
    if (totalQ >= 15 && (totalCorrect / totalQ) * 100 < 60) {
      const pct = round1((totalCorrect / totalQ) * 100);
      generated.push({
        id: `auto-q-${student.id}`,
        studentId: student.id,
        alertType: 'Baixo aproveitamento',
        severity: pct < 50 ? 'Crítica' : 'Alta',
        description: `Aproveitamento acumulado em questões de ${pct}% (${totalCorrect}/${totalQ} acertos).`,
        status: 'Pendente',
        teacherNote: '',
        createdAt: new Date().toISOString().slice(0, 10),
        autoGenerated: true,
      });
    }

    const stEssays = state.essays
      .filter((e) => e.studentId === student.id && e.isDelivered && !e.isAnnulled)
      .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    if (stEssays.length >= 3) {
      const lastThree = stEssays.slice(-3).map((e) => e.totalScore);
      const spread = Math.max(...lastThree) - Math.min(...lastThree);
      if (spread <= 20 && lastThree[2] < 880) {
        generated.push({
          id: `auto-essay-stag-${student.id}`,
          studentId: student.id,
          alertType: 'Estagnação na redação',
          severity: 'Atenção',
          description: `Últimas 3 redações sem ganho expressivo (${lastThree.join(' → ')} pts).`,
          status: 'Pendente',
          teacherNote: '',
          createdAt: new Date().toISOString().slice(0, 10),
          autoGenerated: true,
        });
      }
    }

    const overdueActivities = state.activities.filter(
      (a) =>
        a.studentId === student.id &&
        (a.status === 'Não entregue' || a.status === 'Entregue com atraso')
    );
    if (overdueActivities.length > 0) {
      generated.push({
        id: `auto-act-${student.id}`,
        studentId: student.id,
        alertType: 'Atividades atrasadas',
        severity: overdueActivities.length >= 2 ? 'Alta' : 'Atenção',
        description: `${overdueActivities.length} atividade(s) extracurricular(es) com atraso ou não entregue.`,
        status: 'Pendente',
        teacherNote: '',
        createdAt: new Date().toISOString().slice(0, 10),
        autoGenerated: true,
      });
    }
  }

  return generated;
}

/**
 * Calcula aproveitamento por disciplina combinando questões e avaliações do aluno.
 */
export function calculateSubjectPerformance(
  studentId: string,
  state: PortalState,
  publishedOnly = false
): {
  subjectId: string;
  subjectName: string;
  area: string;
  colorHex: string;
  questionsTotal: number;
  questionsCorrect: number;
  accuracyPct: number | null;
  assessmentsAvgPct: number | null;
  combinedPct: number | null;
  masteryAvg: number | null;
}[] {
  return state.subjects.map((sub) => {
    const qs = state.questions.filter(
      (q) =>
        q.studentId === studentId &&
        q.subjectId === sub.id &&
        (!publishedOnly || q.isPublished)
    );
    const questionsTotal = qs.reduce((acc, q) => acc + q.totalQuestions, 0);
    const questionsCorrect = qs.reduce((acc, q) => acc + q.correctAnswers, 0);
    const accuracyPct =
      questionsTotal > 0 ? round1((questionsCorrect / questionsTotal) * 100) : null;

    const assess = state.assessments.filter(
      (a) =>
        a.studentId === studentId &&
        a.subjectId === sub.id &&
        (!publishedOnly || a.isPublished)
    );
    const assessmentsAvgPct =
      assess.length > 0
        ? round1(
            assess.reduce((acc, a) => acc + (a.maxScore > 0 ? (a.score / a.maxScore) * 100 : 0), 0) /
              assess.length
          )
        : null;

    let combinedPct: number | null = null;
    if (accuracyPct !== null && assessmentsAvgPct !== null) {
      combinedPct = round1(accuracyPct * 0.4 + assessmentsAvgPct * 0.6);
    } else {
      combinedPct = assessmentsAvgPct ?? accuracyPct;
    }

    const mast: TopicMasteryRecord[] = state.mastery.filter(
      (m) =>
        m.studentId === studentId &&
        m.subjectId === sub.id &&
        (!publishedOnly || m.isPublished)
    );
    const masteryAvg =
      mast.length > 0
        ? round1(mast.reduce((acc, m) => acc + m.masteryLevel, 0) / mast.length)
        : null;

    return {
      subjectId: sub.id,
      subjectName: sub.name,
      area: sub.area,
      colorHex: sub.colorHex,
      questionsTotal,
      questionsCorrect,
      accuracyPct,
      assessmentsAvgPct,
      combinedPct,
      masteryAvg,
    };
  });
}

export function round1(num: number): number {
  return Math.round(num * 10) / 10;
}

function averageOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  return round1(values.reduce((a, b) => a + b, 0) / values.length);
}
