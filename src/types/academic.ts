export type UserRole = 'admin' | 'student';

export type StudentStatus = 'active' | 'inactive' | 'blocked' | 'archived';

export type KnowledgeArea =
  | 'Linguagens'
  | 'Ciências Humanas'
  | 'Ciências da Natureza'
  | 'Matemática'
  | 'Redação';

export type MasteryLevel = 1 | 2 | 3 | 4 | 5 | 6;

export const MASTERY_LABELS: Record<MasteryLevel, string> = {
  1: 'Não iniciado',
  2: 'Insuficiente / Em desenvolvimento',
  3: 'Básico',
  4: 'Intermediário',
  5: 'Avançado',
  6: 'Consolidado',
};

export type AttendanceStatus =
  | 'Presença'
  | 'Falta'
  | 'Falta Justificada'
  | 'Doença'
  | 'Atraso'
  | 'Saída Antecipada';

export type ActivityCategory =
  | 'Pesquisa'
  | 'Leitura complementar'
  | 'Resumo'
  | 'Seminário'
  | 'Produção textual'
  | 'Exercícios adicionais'
  | 'Simulados'
  | 'Projetos interdisciplinares'
  | 'Atividades de revisão';

export type ActivityStatus =
  | 'Pendente'
  | 'Em andamento'
  | 'Entregue'
  | 'Entregue com atraso'
  | 'Não entregue'
  | 'Avaliada';

export type BehaviorType =
  | 'Conversas excessivas'
  | 'Desatenção'
  | 'Atrasos'
  | 'Desrespeito'
  | 'Descumprimento de atividades'
  | 'Comportamento inadequado'
  | 'Interrupções recorrentes'
  | 'Conduta positiva'
  | 'Participação exemplar';

export type NoticeType =
  | 'Geral'
  | 'Individual'
  | 'Urgente'
  | 'Lembrete'
  | 'Ausência'
  | 'Baixo Desempenho'
  | 'Nova Redação';

export type AlertType =
  | 'Queda de desempenho'
  | 'Baixo aproveitamento'
  | 'Frequência abaixo da meta'
  | 'Ausência prolongada'
  | 'Estagnação na redação'
  | 'Atividades atrasadas'
  | 'Sem avaliação recente';

export type AlertStatus = 'Pendente' | 'Em acompanhamento' | 'Resolvido' | 'Desconsiderado';

export type PeriodFilter =
  | 'all'
  | 'month'
  | 'bimester'
  | 'trimester'
  | 'semester'
  | 'year'
  | 'custom';

export interface Student {
  id: string;
  studentCode: string; // PE-2027-0001
  fullName: string;
  loginEmail: string;
  /** Senha armazenada apenas em modo local (em produção via Firebase Authentication) */
  demoPassword?: string;
  authUid?: string;
  targetCourse: string;
  targetInstitution: string;
  enrollmentDate: string; // YYYY-MM-DD
  status: StudentStatus;
  allowPasswordChange: boolean;
  reportPublished: boolean;
  lgpdConsentAt: string;
  notesPrivate: string;
  updatedAt: string;
}

export interface SubjectTopic {
  id: string;
  subjectId: string;
  title: string;
  tier: 'general' | 'deep';
  subtopics: string[];
  order: number;
}

export interface Subject {
  id: string;
  name: string;
  area: KnowledgeArea;
  colorHex: string;
  order: number;
  topics: SubjectTopic[];
}

export interface TopicMasteryHistoryEntry {
  date: string;
  previousLevel: MasteryLevel | null;
  newLevel: MasteryLevel;
  note: string;
}

export interface TopicMasteryRecord {
  id: string;
  studentId: string;
  subjectId: string;
  topicId: string;
  studyDate: string;
  lessonsCount: number;
  questionsDone: number;
  questionsCorrect: number;
  masteryLevel: MasteryLevel;
  manualOverride: boolean;
  difficultyRating: 'Baixa' | 'Média' | 'Alta' | 'Crítica';
  needsReview: boolean;
  pedagogicalComment: string;
  recommendations: string;
  isPublished: boolean;
  updatedAt: string;
  history: TopicMasteryHistoryEntry[];
}

export interface Assessment {
  id: string;
  studentId: string;
  subjectId: string;
  title: string;
  assessmentType: 'Prova' | 'Simulado' | 'Lista Avaliativa' | 'Diagnóstico' | 'Recuperação';
  assessmentDate: string;
  score: number;
  maxScore: number;
  weight: number;
  notes: string;
  isPublished: boolean;
}

export interface Essay {
  id: string;
  studentId: string;
  theme: string;
  sentAt: string; // ISO or YYYY-MM-DDTHH:mm
  dueAt: string;
  submittedAt: string | null;
  correctedAt: string | null;
  completionMinutes: number;
  isDelivered: boolean;
  isAnnulled: boolean;
  isBlank: boolean;
  c1Score: number;
  c2Score: number;
  c3Score: number;
  c4Score: number;
  c5Score: number;
  totalScore: number;
  maxScore: number;
  positivePoints: string;
  mainDifficulties: string;
  recommendations: string;
  teacherNotesGeneral: string;
  teacherNotesTribunal: string;
  /** Mapa critério -> incidência (0 a 100 ou contagem de ocorrências) */
  diagnosticsC1: Record<string, number>;
  diagnosticsC2: Record<string, number>;
  diagnosticsC3: Record<string, number>;
  diagnosticsC4: Record<string, number>;
  diagnosticsC5: Record<string, number>;
  competencyNotes: {
    c1: string;
    c2: string;
    c3: string;
    c4: string;
    c5: string;
  };
  essayImages: {
    id: string;
    label: string;
    dataUrl: string;
    storagePath?: string;
    sizeBytes?: number;
    width?: number;
    height?: number;
    mimeType?: string;
  }[];
  imagesInSubcollection?: boolean;
  correctionFileUrl?: string;
  correctionFileName?: string;
  correctionStoragePath?: string;
  correctionFileSizeBytes?: number;
  isPublished: boolean;
}

export interface QuestionLog {
  id: string;
  studentId: string;
  subjectId: string;
  topicId?: string;
  logDate: string;
  totalQuestions: number;
  correctAnswers: number;
  difficulty: 'Fácil' | 'Média' | 'Difícil' | 'Mista';
  sourceBoard: string;
  observations: string;
  isPublished: boolean;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  subjectId: string;
  classDate: string;
  classTime: string;
  contentTaught: string;
  status: AttendanceStatus;
  observations: string;
  justification?: string;
  originType?: 'manual' | 'live_auto' | 'live_adjusted';
  liveSessionId?: string;
  liveSessionTitle?: string;
  isPublished: boolean;
}

export interface ReadingLog {
  id: string;
  studentId: string;
  bookTitle: string;
  author: string;
  readingDate: string;
  pagesRead: number;
  chaptersCompleted: string;
  relatedActivity: string;
  isPublished: boolean;
}

export interface ExtracurricularActivity {
  id: string;
  studentId: string;
  subjectId?: string;
  title: string;
  description: string;
  category: ActivityCategory;
  assignedDate: string;
  dueDate: string;
  submittedDate?: string;
  status: ActivityStatus;
  score?: number;
  maxScore: number;
  comments: string;
  attachmentName?: string;
  isPublished: boolean;
}

export interface BehaviorRecord {
  id: string;
  studentId: string;
  recordDate: string;
  recordType: BehaviorType;
  polarity: 'warning' | 'praise';
  severity: 'Leve' | 'Moderada' | 'Grave' | 'Positiva';
  actionTaken: string;
  observation: string;
  studentAcknowledged: boolean;
  isPublished: boolean;
}

export interface PedagogicalComment {
  id: string;
  studentId: string;
  subjectId?: string;
  topicId?: string;
  commentDate: string;
  title: string;
  body: string;
  visibility: 'public_student' | 'private_teacher';
  isDiaryEntry: boolean;
}

export interface DifficultyPlan {
  id: string;
  studentId: string;
  subjectId: string;
  topicId?: string;
  priority: 'Baixa' | 'Média' | 'Alta' | 'Urgente';
  problemDescription: string;
  revisionPlan: string;
  reassessmentDue: string;
  postRevisionResult: string;
  status: 'Identificada' | 'Em revisão' | 'Reavaliada' | 'Superada';
  isPublished: boolean;
}

export interface StudentGoal {
  id: string;
  studentId: string;
  title: string;
  category: string;
  targetValue: number;
  currentValue: number;
  unit: string;
  dueDate: string;
  status: 'Em andamento' | 'Concluída' | 'Atrasada' | 'Pausada';
  isPublished: boolean;
}

export interface StudyScheduleItem {
  id: string;
  studentId: string;
  subjectId: string;
  topicId?: string;
  scheduledDate: string;
  estimatedMinutes: number;
  priority: 'Baixa' | 'Média' | 'Alta';
  status: 'Planejado' | 'Em execução' | 'Concluído' | 'Reagendado';
  notes: string;
  isPublished: boolean;
}

export interface AcademicBulletin {
  id: string;
  studentId: string;
  periodType: 'Mensal' | 'Bimestral' | 'Semestral' | 'Anual';
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  teacherSummary: string;
  isAuthorized: boolean;
  authorizedAt?: string;
  createdAt: string;
}

export interface Achievement {
  id: string;
  studentId: string;
  title: string;
  description: string;
  milestoneCategory: string;
  earnedDate: string;
  isAuthorized: boolean;
}

export interface Notice {
  id: string;
  studentId: string | null; // null = geral
  noticeType: NoticeType;
  title: string;
  message: string;
  priority: 'Normal' | 'Alta' | 'Urgente';
  validUntil?: string;
  isPublished: boolean;
  createdAt: string;
  readByStudentIds: string[];
}

export interface PedagogicalAlert {
  id: string;
  studentId: string;
  alertType: AlertType;
  severity: 'Atenção' | 'Alta' | 'Crítica';
  description: string;
  status: AlertStatus;
  teacherNote: string;
  createdAt: string;
  autoGenerated?: boolean;
}

export interface PlatformSettings {
  gradeWeightAssessments: number; // default 0.6
  gradeWeightEssays: number; // default 0.4
  prodWeightQuestions: number; // default 0.25
  prodWeightEssays: number; // default 0.25
  prodWeightReading: number; // default 0.15
  prodWeightActivities: number; // default 0.15
  prodWeightGoals: number; // default 0.10
  prodWeightRegularity: number; // default 0.10
  enableAnonymousClassComparison: boolean;
  minStudentsForComparison: number;
  attendanceTargetPct: number;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE' | 'LOGIN' | 'PUBLISH' | 'EXPORT';
  entity: string;
  recordId: string;
  previousValue?: string;
  currentValue?: string;
  occurredAt: string;
}

export interface PortalState {
  students: Student[];
  subjects: Subject[];
  mastery: TopicMasteryRecord[];
  assessments: Assessment[];
  essays: Essay[];
  questions: QuestionLog[];
  attendance: AttendanceRecord[];
  readings: ReadingLog[];
  activities: ExtracurricularActivity[];
  behaviors: BehaviorRecord[];
  comments: PedagogicalComment[];
  difficulties: DifficultyPlan[];
  goals: StudentGoal[];
  schedules: StudyScheduleItem[];
  bulletins: AcademicBulletin[];
  achievements: Achievement[];
  notices: Notice[];
  alerts: PedagogicalAlert[];
  liveClasses: LiveClassSession[];
  liveClassAttendances: LiveClassAttendance[];
  settings: PlatformSettings;
  auditLogs: AuditLogEntry[];
}

export type LiveClassStatus = 'countdown' | 'live' | 'ended' | 'cancelled';

export type LiveClassCountdownMinutes = 0 | 1 | 3 | 5 | 10;

export interface LiveClassSession {
  id: string;
  title: string;
  meetUrl: string;
  status: LiveClassStatus;
  countdownMinutes: LiveClassCountdownMinutes;
  createdAt: string;
  startsAt: string;
  startedAt?: string | null;
  endedAt?: string | null;
  durationMinutes?: number | null;
  cancelledAt?: string | null;
  cancelReason?: string;
  createdBy: string;
}

export type LiveClassAttendanceStatus = 'presente' | 'falta' | 'justificada' | 'removida';

export interface LiveClassAttendance {
  id: string;
  sessionId: string;
  sessionTitle: string;
  studentId: string;
  studentDocId: string;
  studentName: string;
  joinedAt: string;
  status: LiveClassAttendanceStatus;
  justification?: string;
  observations?: string;
  updatedBy?: 'professor' | 'sistema';
  updatedAt?: string;
}

export type AdminModuleId =
  | 'overview'
  | 'students'
  | 'individual_reports'
  | 'subjects'
  | 'live_classes'
  | 'assessments'
  | 'essays'
  | 'questions'
  | 'attendance'
  | 'readings'
  | 'activities'
  | 'behavior'
  | 'comments'
  | 'mastery_map'
  | 'difficulty_map'
  | 'productivity'
  | 'goals_planning'
  | 'evolution'
  | 'bulletins'
  | 'achievements'
  | 'notices'
  | 'alerts'
  | 'exports'
  | 'settings'
  | 'audit_diary';

export type StudentModuleId =
  | 's_dashboard'
  | 's_live_classes'
  | 's_report'
  | 's_performance'
  | 's_subjects'
  | 's_mastery'
  | 's_difficulties'
  | 's_essays'
  | 's_questions'
  | 's_attendance'
  | 's_readings'
  | 's_activities'
  | 's_planning'
  | 's_goals'
  | 's_productivity'
  | 's_achievements'
  | 's_bulletins'
  | 's_notices'
  | 's_history';

export interface AuthSession {
  role: UserRole;
  displayName: string;
  email: string;
  studentId?: string;
  /** Quando o Prof. Felipe Henry ativa "Pré-visualizar como Aluno" */
  previewAsStudentId?: string;
  isDemoMode: boolean;
}

export type QuestionBankSource = 'enem_oficial' | 'ia_enem';

export type QuestionBankArea = 'Linguagens' | 'Humanas' | 'Natureza' | 'Matemática';

export type QuestionBankDifficulty = 'Fácil' | 'Média' | 'Difícil';

export type QuestionOptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface QuestionBankOption {
  letter: QuestionOptionLetter;
  text: string;
  file?: string | null;
}

export interface QuestionBankItem {
  id: string;
  source: QuestionBankSource;
  examYear?: number;
  area: QuestionBankArea;
  subject: string;
  topic: string;
  difficulty: QuestionBankDifficulty;
  contextText: string;
  files?: string[];
  statement: string;
  options: QuestionBankOption[];
  correctOption: QuestionOptionLetter;
  explanation: string;
  fingerprint: string;
  createdAt: string;
  createdBy: string;
}

export type StudentQuestionAssignedBy = 'professor' | 'pratica';

export interface StudentQuestionRecord {
  id: string;
  questionId: string;
  studentId: string;
  assignedBy: StudentQuestionAssignedBy;
  selectedOption: QuestionOptionLetter | null;
  isCorrect: boolean | null;
  answeredAt: string | null;
  createdAt: string;
}

export interface ProfessorQuestionAttempt {
  id: string;
  professorUid: string;
  questionId: string;
  selectedOption: QuestionOptionLetter;
  correctOption: QuestionOptionLetter;
  isCorrect: boolean;
  answeredAt: string;
  updatedAt: string;
}



