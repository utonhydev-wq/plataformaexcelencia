import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import { collection, doc, getDoc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  createDemoSeedState,
  createEmptyProductionState,
  DEMO_ADMIN_CREDENTIALS,
} from '../data/demoSeed';
import {
  ADMIN_INSTITUTIONAL_EMAIL,
  FIRESTORE_COLLECTIONS,
  auth,
  callDeleteStudentApi,
  callUpsertStudentCredentialsApi,
  createStudentAuthAccount,
  db,
  deleteEssayAsset,
  deleteEssayWithImagesFromFirestore,
  isFirebaseConfigured,
  isOfficialAdminEmail,
  isValidEmailAddress,
  loadPortalStateFromFirestore,
  normalizeEmail,
  removeFirestoreDoc,
  resolveStudentAuthEmail,
  saveEssayWithImagesToFirestore,
  syncEssayImagesPublishState,
  translateFirebaseError,
  upsertFirestoreDoc,
  upsertFirestoreDocStrict,
} from '../lib/firebase';
import type {
  AcademicBulletin,
  Achievement,
  Assessment,
  AttendanceRecord,
  AuditLogEntry,
  AuthSession,
  BehaviorRecord,
  DifficultyPlan,
  Essay,
  ExtracurricularActivity,
  LiveClassAttendance,
  LiveClassCountdownMinutes,
  LiveClassSession,
  Notice,
  PedagogicalAlert,
  PedagogicalComment,
  PlatformSettings,
  PortalState,
  QuestionLog,
  ReadingLog,
  Student,
  StudentGoal,
  StudentQuestionRecord,
  StudyScheduleItem,
  Subject,
  TopicMasteryRecord,
} from '../types/academic';
import {
  calculateEssayTotalScore,
  detectPedagogicalAlerts,
  generateNextStudentCode,
  suggestMasteryLevel,
} from '../utils/academicMetrics';
import {
  buildLiveAttendanceId,
  calculateDurationMinutes,
  normalizeMeetUrl,
} from '../utils/liveClassUtils';
import { sendLiveClassEmailNotification } from './emailService';
import {
  readDemoStudentQuestionsSnapshot,
  STUDENT_QUESTIONS_UPDATED_EVENT,
} from './questionBankService';

const LOCAL_STORAGE_KEY = 'plataforma_excelencia_demo_state_v1';

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadInitialLocalState(): PortalState {
  const fallback = createDemoSeedState();
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<PortalState>;
      if (parsed && Array.isArray(parsed.students) && Array.isArray(parsed.subjects)) {
        return {
          ...fallback,
          ...parsed,
          liveClasses: Array.isArray(parsed.liveClasses) ? parsed.liveClasses : fallback.liveClasses,
          liveClassAttendances: Array.isArray(parsed.liveClassAttendances)
            ? parsed.liveClassAttendances
            : fallback.liveClassAttendances,
        } as PortalState;
      }
    }
  } catch {
    // Fallback para seed padrão
  }
  return fallback;
}

function serializeStudentForFirestore(student: Student): Record<string, unknown> {
  // Isola notas privadas (vão para student_private_notes) e nunca grava senha local no Firestore
  const { notesPrivate: _privateNotes, demoPassword: _localPass, ...publicFields } = student;
  const cleanEmail = normalizeEmail(student.loginEmail);
  return {
    ...publicFields,
    id: student.id,
    authUid: student.authUid || student.id,
    email: cleanEmail,
    loginEmail: cleanEmail,
    published: Boolean(student.reportPublished),
  };
}

export type ToastTone = 'success' | 'info' | 'warning' | 'error';

export interface PortalContextValue {
  state: PortalState;
  studentQuestionRecords: StudentQuestionRecord[];
  allAlerts: PedagogicalAlert[];
  session: AuthSession | null;
  authChecked: boolean;
  isLoadingData: boolean;
  isDemoMode: boolean;
  toast: { id: number; message: string; tone: ToastTone } | null;
  notify: (message: string, tone?: ToastTone) => void;
  dismissToast: () => void;
  loginUnified: (identifier: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  loginAsAdmin: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  loginAsStudent: (identifier: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  setPreviewAsStudent: (studentId: string | undefined) => void;
  changeOwnStudentPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  markNoticeReadByStudent: (noticeId: string, studentId: string) => void;
  // Operações exclusivas do Prof. Felipe Henry (bloqueadas para alunos)
  addStudent: (
    input: Omit<Student, 'id' | 'studentCode' | 'updatedAt' | 'lgpdConsentAt'>
  ) => Promise<{ student: Student | null; error?: string }>;
  updateStudent: (id: string, patch: Partial<Student>) => Promise<{ ok: boolean; error?: string }>;
  deleteStudent: (id: string) => Promise<{ ok: boolean; error?: string }>;
  addSubject: (subject: Omit<Subject, 'id' | 'order'>) => void;
  updateSubject: (id: string, patch: Partial<Subject>) => void;
  deleteSubject: (id: string) => void;
  addTopicToSubject: (subjectId: string, title: string, tier: 'general' | 'deep') => void;
  renameTopicInSubject: (subjectId: string, topicId: string, newTitle: string) => void;
  removeTopicFromSubject: (subjectId: string, topicId: string) => void;
  reorderSubjectTopics: (subjectId: string, topicId: string, direction: 'up' | 'down') => void;
  addAssessment: (item: Omit<Assessment, 'id'>) => void;
  toggleAssessmentPublish: (id: string) => void;
  deleteAssessment: (id: string) => void;
  addOrUpdateEssay: (
    item: Omit<Essay, 'id' | 'totalScore'> & { id?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleEssayPublish: (id: string) => void;
  deleteEssay: (id: string) => void;
  addQuestionLog: (item: Omit<QuestionLog, 'id'>) => void;
  deleteQuestionLog: (id: string) => void;
  addAttendance: (item: Omit<AttendanceRecord, 'id'>) => void;
  updateAttendance: (
    id: string,
    patch: Pick<AttendanceRecord, 'status' | 'observations' | 'justification'>
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteAttendance: (id: string) => void;
  addReading: (item: Omit<ReadingLog, 'id'>) => void;
  deleteReading: (id: string) => void;
  addActivity: (item: Omit<ExtracurricularActivity, 'id'>) => void;
  updateActivityStatus: (
    id: string,
    status: ExtracurricularActivity['status'],
    score?: number
  ) => void;
  deleteActivity: (id: string) => void;
  addBehavior: (item: Omit<BehaviorRecord, 'id'>) => void;
  toggleBehaviorAck: (id: string) => void;
  deleteBehavior: (id: string) => void;
  addComment: (item: Omit<PedagogicalComment, 'id'>) => void;
  deleteComment: (id: string) => void;
  upsertMastery: (item: Omit<TopicMasteryRecord, 'id' | 'updatedAt' | 'history'>) => void;
  addDifficulty: (item: Omit<DifficultyPlan, 'id'>) => void;
  updateDifficulty: (id: string, patch: Partial<DifficultyPlan>) => void;
  deleteDifficulty: (id: string) => void;
  addGoal: (item: Omit<StudentGoal, 'id'>) => void;
  updateGoalProgress: (id: string, currentValue: number, status?: StudentGoal['status']) => void;
  deleteGoal: (id: string) => void;
  addSchedule: (item: Omit<StudyScheduleItem, 'id'>) => void;
  updateScheduleStatus: (id: string, status: StudyScheduleItem['status']) => void;
  deleteSchedule: (id: string) => void;
  addBulletin: (item: Omit<AcademicBulletin, 'id' | 'createdAt'>) => void;
  toggleBulletinAuthorization: (id: string) => void;
  deleteBulletin: (id: string) => void;
  addAchievement: (item: Omit<Achievement, 'id'>) => void;
  toggleAchievementAuthorization: (id: string) => void;
  deleteAchievement: (id: string) => void;
  addNotice: (item: Omit<Notice, 'id' | 'createdAt' | 'readByStudentIds'>) => void;
  deleteNotice: (id: string) => void;
  updateAlertStatus: (
    alertId: string,
    status: PedagogicalAlert['status'],
    teacherNote?: string
  ) => void;
  updateSettings: (patch: Partial<PlatformSettings>) => void;
  restoreBackupState: (newState: PortalState) => void;
  resetDemoData: () => void;
  recordAuditExport: (label: string) => void;
  // Módulo Aulas ao Vivo (Google Meet)
  startLiveClass: (input: {
    title: string;
    meetUrl: string;
    countdownMinutes: LiveClassCountdownMinutes;
    notifyByEmail: boolean;
  }) => Promise<{ ok: boolean; session?: LiveClassSession; error?: string }>;
  activateLiveClassNow: (sessionId: string) => Promise<void>;
  endLiveClass: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
  cancelLiveClass: (
    sessionId: string,
    cancelReason?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  joinLiveClass: (
    session: LiveClassSession,
    student: Student
  ) => Promise<{ ok: boolean; attendance?: LiveClassAttendance; alreadyRegistered?: boolean }>;
  overrideLiveClassAttendance: (input: {
    sessionId: string;
    sessionTitle: string;
    student: Pick<Student, 'id' | 'authUid' | 'fullName'>;
    status: LiveClassAttendance['status'];
    justification?: string;
    observations?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const isDemoMode = !isFirebaseConfigured;
  const [state, setState] = useState<PortalState>(() =>
    isDemoMode ? loadInitialLocalState() : createEmptyProductionState()
  );
  const [session, setSession] = useState<AuthSession | null>(null);
  const [studentQuestionRecords, setStudentQuestionRecords] = useState<StudentQuestionRecord[]>(
    () => (isDemoMode ? readDemoStudentQuestionsSnapshot() : [])
  );
  const [authChecked, setAuthChecked] = useState<boolean>(isDemoMode);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    tone: ToastTone;
  } | null>(null);

  const notify = (message: string, tone: ToastTone = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(
      () => {
        setToast((curr) => (curr?.id === id ? null : curr));
      },
      tone === 'error' ? 5600 : 3600
    );
  };

  const dismissToast = () => setToast(null);

  // Persistência local quando VITE_FIREBASE_* não estiver configurado
  useEffect(() => {
    if (isDemoMode) {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignora cota excedida caso imagens grandes sejam anexadas localmente
      }
    }
  }, [state, isDemoMode]);

  // Hidratação automática da sessão e dos dados via Firebase Auth + Cloud Firestore
  useEffect(() => {
    if (isDemoMode || !auth || !db) return;

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setSession(null);
        setAuthChecked(true);
        return;
      }

      try {
        const userSnap = await getDoc(doc(db, FIRESTORE_COLLECTIONS.users, fbUser.uid));
        const userData = userSnap.exists()
          ? (userSnap.data() as {
              role?: 'admin' | 'student';
              fullName?: string;
              isActive?: boolean;
              studentCode?: string;
            })
          : null;

        const isAdminByEmail = isOfficialAdminEmail(fbUser.email, ADMIN_INSTITUTIONAL_EMAIL);

        if (isAdminByEmail || (userData?.role === 'admin' && userData.isActive !== false)) {
          if (!userData && isAdminByEmail) {
            void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.users, fbUser.uid, {
              role: 'admin',
              fullName: 'Prof. Felipe Henry',
              email: (fbUser.email ?? ADMIN_INSTITUTIONAL_EMAIL).toLowerCase(),
              isActive: true,
              createdAt: new Date().toISOString(),
            });
          }
          setSession({
            role: 'admin',
            displayName: userData?.fullName || 'Prof. Felipe Henry',
            email: fbUser.email ?? ADMIN_INSTITUTIONAL_EMAIL,
            isDemoMode: false,
          });
          setIsLoadingData(true);
          try {
            const remote = await loadPortalStateFromFirestore('admin', undefined, state);
            if (remote) {
              setState((prev) => ({
                ...prev,
                ...remote,
                subjects: remote.subjects && remote.subjects.length > 0 ? remote.subjects : prev.subjects,
                settings: remote.settings ?? prev.settings,
              }));
            }
          } finally {
            setIsLoadingData(false);
          }
          return;
        }

        if (userData?.isActive === false) {
          await signOut(auth);
          setSession(null);
          return;
        }

        const remote = await loadPortalStateFromFirestore('student', fbUser.uid, state);
        const studentRecord = remote?.students?.[0];
        if (studentRecord && studentRecord.status !== 'active') {
          await signOut(auth);
          setSession(null);
          return;
        }

        setSession({
          role: 'student',
          displayName:
            studentRecord?.fullName || userData?.fullName || fbUser.displayName || fbUser.email || 'Estudante',
          email: fbUser.email ?? '',
          studentId: fbUser.uid,
          isDemoMode: false,
        });
        if (remote) {
          setState((prev) => ({
            ...prev,
            ...remote,
            subjects: remote.subjects && remote.subjects.length > 0 ? remote.subjects : prev.subjects,
            settings: remote.settings ?? prev.settings,
          }));
        }
      } catch (err) {
        console.error('[Firebase] Falha ao restaurar sessão:', err);
      } finally {
        setAuthChecked(true);
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemoMode]);

  // Listeners em tempo real para Aulas ao Vivo e Presença Automática
  useEffect(() => {
    if (isDemoMode || !db || !session) return;

    const unsubClasses = onSnapshot(
      collection(db, FIRESTORE_COLLECTIONS.liveClasses),
      (snapshot) => {
        const list: LiveClassSession[] = snapshot.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveClassSession, 'id'>) }))
          .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
        setState((prev) => ({ ...prev, liveClasses: list }));
      },
      () => {
        // Falha silenciosa em caso de desconexão momentânea
      }
    );

    const attendanceQuery =
      session.role === 'admin'
        ? collection(db, FIRESTORE_COLLECTIONS.liveClassAttendances)
        : query(
            collection(db, FIRESTORE_COLLECTIONS.liveClassAttendances),
            where('studentId', '==', session.studentId || '__none__')
          );

    const unsubAttendances = onSnapshot(
      attendanceQuery,
      (snapshot) => {
        const list: LiveClassAttendance[] = snapshot.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveClassAttendance, 'id'>) }))
          .sort((a, b) => Date.parse(b.joinedAt || '') - Date.parse(a.joinedAt || ''));
        setState((prev) => ({ ...prev, liveClassAttendances: list }));
      },
      () => {
        // Falha silenciosa em caso de desconexão momentânea
      }
    );

    const studentQuestionsQuery =
      session.role === 'admin'
        ? query(collection(db, FIRESTORE_COLLECTIONS.studentQuestions), limit(300))
        : query(
            collection(db, FIRESTORE_COLLECTIONS.studentQuestions),
            where('studentId', '==', session.studentId || '__none__'),
            limit(300)
          );

    const unsubStudentQuestions = onSnapshot(
      studentQuestionsQuery,
      (snapshot) => {
        const list: StudentQuestionRecord[] = snapshot.docs.map(
          (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as StudentQuestionRecord
        );
        setStudentQuestionRecords(list);
      },
      () => {
        // Falha silenciosa em caso de desconexão momentânea
      }
    );

    return () => {
      unsubClasses();
      unsubAttendances();
      unsubStudentQuestions();
    };
  }, [isDemoMode, session?.role, session?.studentId]);

  // Sincroniza respostas de questões dos alunos no Modo Demonstração quando editadas/removidas
  useEffect(() => {
    if (!isDemoMode || typeof window === 'undefined') return;
    const syncDemo = () => setStudentQuestionRecords(readDemoStudentQuestionsSnapshot());
    syncDemo();
    window.addEventListener(STUDENT_QUESTIONS_UPDATED_EVENT, syncDemo);
    window.addEventListener('storage', syncDemo);
    return () => {
      window.removeEventListener(STUDENT_QUESTIONS_UPDATED_EVENT, syncDemo);
      window.removeEventListener('storage', syncDemo);
    };
  }, [isDemoMode]);

  // Alertas pedagógicos derivados da fonte única de verdade + overrides manuais
  const allAlerts = useMemo(() => {
    const auto = detectPedagogicalAlerts(state);
    const manualById = new Map(state.alerts.map((a) => [a.id, a]));
    const merged: PedagogicalAlert[] = [];
    for (const a of auto) {
      const existing = manualById.get(a.id);
      merged.push(
        existing ? { ...a, status: existing.status, teacherNote: existing.teacherNote } : a
      );
    }
    for (const m of state.alerts) {
      if (!m.autoGenerated && !merged.some((x) => x.id === m.id)) {
        merged.push(m);
      }
    }
    return merged;
  }, [state]);

  const isAdminSession = () => session?.role === 'admin';

  const appendAudit = (
    prev: PortalState,
    entry: Omit<AuditLogEntry, 'id' | 'actorName' | 'occurredAt'>
  ): AuditLogEntry[] => {
    const record: AuditLogEntry = {
      id: uid('aud'),
      actorName: session?.displayName ?? 'Prof. Felipe Henry',
      occurredAt: new Date().toISOString(),
      ...entry,
    };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.auditLogs, record.id, { ...record });
    }
    return [record, ...prev.auditLogs].slice(0, 250);
  };

  const loginFirebaseByEmail = async (identifierOrEmail: string, password: string) => {
    if (!auth || !db) {
      return { ok: false, error: 'Serviço de autenticação não inicializado.' };
    }
    const raw = identifierOrEmail.trim();
    const cleanEmail = raw.includes('@') ? normalizeEmail(raw) : resolveStudentAuthEmail(raw);
    if (!cleanEmail) {
      return { ok: false, error: 'Informe um e-mail ou código de acesso válido.' };
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const userSnap = await getDoc(doc(db, FIRESTORE_COLLECTIONS.users, cred.user.uid));
      const userData = userSnap.exists()
        ? (userSnap.data() as { role?: 'admin' | 'student'; fullName?: string; isActive?: boolean })
        : null;

      const isAdminEmail = isOfficialAdminEmail(
        cred.user.email ?? cleanEmail,
        ADMIN_INSTITUTIONAL_EMAIL
      );

      if (isAdminEmail || (userData?.role === 'admin' && userData.isActive !== false)) {
        if (!userData && isAdminEmail) {
          void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.users, cred.user.uid, {
            role: 'admin',
            fullName: 'Prof. Felipe Henry',
            email: normalizeEmail(cred.user.email ?? cleanEmail),
            isActive: true,
            createdAt: new Date().toISOString(),
          });
        }
        setSession({
          role: 'admin',
          displayName: userData?.fullName || 'Prof. Felipe Henry',
          email: cred.user.email ?? cleanEmail,
          isDemoMode: false,
        });
        setIsLoadingData(true);
        try {
          const remote = await loadPortalStateFromFirestore('admin', undefined, state);
          if (remote) {
            setState((prev) => ({
              ...prev,
              ...remote,
              subjects: remote.subjects && remote.subjects.length > 0 ? remote.subjects : prev.subjects,
              settings: remote.settings ?? prev.settings,
            }));
          }
        } finally {
          setIsLoadingData(false);
        }
        return { ok: true };
      }

      if (userData?.isActive === false) {
        await signOut(auth);
        return {
          ok: false,
          error: 'Conta indisponível ou bloqueada. Contate o Prof. Felipe Henry.',
        };
      }

      const remote = await loadPortalStateFromFirestore('student', cred.user.uid, state);
      const studentRecord = remote?.students?.[0];
      if (studentRecord && studentRecord.status !== 'active') {
        await signOut(auth);
        return {
          ok: false,
          error: 'Este cadastro está bloqueado, inativo ou arquivado. Contate o Prof. Felipe Henry.',
        };
      }

      setSession({
        role: 'student',
        displayName:
          studentRecord?.fullName || userData?.fullName || cred.user.displayName || cleanEmail,
        email: cred.user.email ?? cleanEmail,
        studentId: cred.user.uid,
        isDemoMode: false,
      });
      if (remote) {
        setState((prev) => ({
          ...prev,
          ...remote,
          subjects: remote.subjects && remote.subjects.length > 0 ? remote.subjects : prev.subjects,
          settings: remote.settings ?? prev.settings,
        }));
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: translateFirebaseError(
          err,
          'E-mail, código ou senha incorretos. Verifique seus dados de acesso.'
        ),
      };
    }
  };

  const loginAsAdmin = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { ok: false, error: 'Informe o e-mail institucional e a senha administrativa.' };
    }

    if (!isDemoMode && auth) {
      return loginFirebaseByEmail(cleanEmail, password);
    }

    const expectedEmail = ADMIN_INSTITUTIONAL_EMAIL.toLowerCase();
    const isValidEmail =
      cleanEmail === expectedEmail || cleanEmail === DEMO_ADMIN_CREDENTIALS.email.toLowerCase();
    if (!isValidEmail || password !== DEMO_ADMIN_CREDENTIALS.password) {
      return {
        ok: false,
        error: 'E-mail ou senha incorretos. Verifique suas credenciais e tente novamente.',
      };
    }

    setSession({
      role: 'admin',
      displayName: 'Prof. Felipe Henry',
      email: cleanEmail,
      isDemoMode: true,
    });
    setState((prev) => ({
      ...prev,
      auditLogs: appendAudit(prev, {
        operation: 'LOGIN',
        entity: 'auth',
        recordId: cleanEmail,
        currentValue: 'Acesso administrativo autenticado',
      }),
    }));
    return { ok: true };
  };

  const loginAsStudent = async (identifier: string, password: string) => {
    const clean = identifier.trim();
    if (!clean || !password) {
      return {
        ok: false,
        error: 'Informe seu e-mail ou código individual (PE-2027-XXXX) e sua senha.',
      };
    }

    if (!isDemoMode && auth) {
      return loginFirebaseByEmail(clean, password);
    }

    const matched = state.students.find(
      (s) =>
        s.studentCode.toLowerCase() === clean.toLowerCase() ||
        s.loginEmail.toLowerCase() === clean.toLowerCase()
    );
    if (!matched) {
      return {
        ok: false,
        error: 'Aluno não encontrado. Verifique o código PE-2027-XXXX ou e-mail.',
      };
    }
    if (matched.status !== 'active') {
      return {
        ok: false,
        error: 'Este cadastro está bloqueado, inativo ou arquivado. Contate o Prof. Felipe Henry.',
      };
    }
    if (matched.demoPassword !== password) {
      return { ok: false, error: 'Senha incorreta. Solicite a credencial atualizada ao professor.' };
    }

    setSession({
      role: 'student',
      displayName: matched.fullName,
      email: matched.loginEmail,
      studentId: matched.id,
      isDemoMode: true,
    });
    setState((prev) => ({
      ...prev,
      auditLogs: appendAudit(prev, {
        operation: 'LOGIN',
        entity: 'student_portal',
        recordId: matched.studentCode,
        currentValue: 'Acesso somente leitura do estudante',
      }),
    }));
    return { ok: true };
  };

  /**
   * Autenticação unificada: identifica automaticamente Prof. Felipe Henry (Administrador)
   * ou Estudante sem necessidade de abas de perfil.
   */
  const loginUnified = async (identifier: string, password: string) => {
    const clean = identifier.trim();
    if (!clean || !password) {
      return { ok: false, error: 'Informe seu e-mail ou código de acesso e sua senha.' };
    }

    if (!isDemoMode && auth) {
      return loginFirebaseByEmail(clean, password);
    }

    const cleanLower = clean.toLowerCase();
    const expectedAdminEmail = ADMIN_INSTITUTIONAL_EMAIL.toLowerCase();
    const isAdminEmail =
      cleanLower === expectedAdminEmail || cleanLower === DEMO_ADMIN_CREDENTIALS.email.toLowerCase();
    if (isAdminEmail) {
      if (password !== DEMO_ADMIN_CREDENTIALS.password) {
        return {
          ok: false,
          error: 'Senha incorreta. Verifique suas credenciais e tente novamente.',
        };
      }
      return loginAsAdmin(cleanLower, password);
    }

    return loginAsStudent(clean, password);
  };

  const logout = async () => {
    if (!isDemoMode && auth) {
      await signOut(auth);
    }
    setSession(null);
  };

  const setPreviewAsStudent = (studentId: string | undefined) => {
    if (!isAdminSession()) return;
    setSession((prev) => (prev ? { ...prev, previewAsStudentId: studentId } : null));
  };

  const changeOwnStudentPassword = async (currentPassword: string, newPassword: string) => {
    if (!session || session.role !== 'student' || !session.studentId) {
      return { ok: false, error: 'Ação disponível apenas na sessão do estudante.' };
    }
    const st = state.students.find((s) => s.id === session.studentId);
    if (!st) return { ok: false, error: 'Estudante não localizado.' };
    if (!st.allowPasswordChange) {
      return { ok: false, error: 'A troca de senha não está habilitada para este cadastro.' };
    }
    if (newPassword.length < 6) {
      return { ok: false, error: 'A nova senha deve conter pelo menos 6 caracteres.' };
    }

    if (!isDemoMode && auth?.currentUser && auth.currentUser.email) {
      try {
        const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
        await reauthenticateWithCredential(auth.currentUser, credential);
        await updatePassword(auth.currentUser, newPassword);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: 'Não foi possível atualizar a senha. Verifique se a senha atual está correta.',
        };
      }
    }

    if (st.demoPassword !== currentPassword) {
      return { ok: false, error: 'A senha atual informada está incorreta.' };
    }
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === st.id ? { ...s, demoPassword: newPassword, updatedAt: new Date().toISOString() } : s
      ),
      auditLogs: appendAudit(prev, {
        operation: 'UPDATE',
        entity: 'students_password',
        recordId: st.studentCode,
        currentValue: 'Senha atualizada pelo próprio estudante',
      }),
    }));
    return { ok: true };
  };

  const markNoticeReadByStudent = (noticeId: string, studentId: string) => {
    setState((prev) => {
      const target = prev.notices.find((n) => n.id === noticeId);
      const nextReadIds =
        target && !target.readByStudentIds.includes(studentId)
          ? [...target.readByStudentIds, studentId]
          : null;
      if (nextReadIds && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.notices, noticeId, {
          readByStudentIds: nextReadIds,
        });
      }
      return {
        ...prev,
        notices: prev.notices.map((n) =>
          n.id === noticeId && !n.readByStudentIds.includes(studentId)
            ? { ...n, readByStudentIds: [...n.readByStudentIds, studentId] }
            : n
        ),
      };
    });
  };

  // =========================================================================
  // MUTAÇÕES EXCLUSIVAS DO PROFESSOR FELIPE HENRY (ADMIN GUARD)
  // =========================================================================
  const addStudent: PortalContextValue['addStudent'] = async (input) => {
    if (!isAdminSession()) return { student: null, error: 'Ação exclusiva do administrador.' };

    const nextStudentCode = generateNextStudentCode(state.students);
    const rawEmail = (input.loginEmail ?? '').trim();
    const cleanEmail = rawEmail
      ? rawEmail.includes('@')
        ? normalizeEmail(rawEmail)
        : resolveStudentAuthEmail(rawEmail)
      : resolveStudentAuthEmail(nextStudentCode);

    if (!cleanEmail || !isValidEmailAddress(cleanEmail)) {
      return {
        student: null,
        error: 'Informe um e-mail válido para cadastrar o estudante.',
      };
    }

    const passwordToUse = (input.demoPassword ?? '').trim();
    if (passwordToUse.length < 6) {
      return {
        student: null,
        error: 'A senha do aluno deve conter no mínimo 6 caracteres.',
      };
    }

    let studentId = uid('st');
    let authUid: string | undefined;

    if (!isDemoMode) {
      const createdAuth = await createStudentAuthAccount(cleanEmail, passwordToUse);
      if (createdAuth.error || !createdAuth.uid) {
        return {
          student: null,
          error:
            createdAuth.error ||
            'Não foi possível criar a conta do aluno no Firebase Authentication.',
        };
      }
      studentId = createdAuth.uid;
      authUid = createdAuth.uid;
    }

    const now = new Date().toISOString();
    const newStudent: Student = {
      ...input,
      loginEmail: cleanEmail,
      id: studentId,
      authUid,
      studentCode: nextStudentCode,
      lgpdConsentAt: now,
      updatedAt: now,
    };

    if (!isDemoMode) {
      // Gravação estrita no Cloud Firestore: se houver erro (ex.: permission-denied),
      // nunca salva apenas no estado local fingindo que deu certo.
      const studentWrite = await upsertFirestoreDocStrict(
        FIRESTORE_COLLECTIONS.students,
        newStudent.id,
        serializeStudentForFirestore(newStudent)
      );
      if (studentWrite.ok === false) {
        return { student: null, error: studentWrite.error };
      }

      const [userWrite, notesWrite] = await Promise.all([
        upsertFirestoreDocStrict(FIRESTORE_COLLECTIONS.users, newStudent.id, {
          role: 'student',
          fullName: newStudent.fullName,
          email: cleanEmail,
          authUid: newStudent.authUid ?? newStudent.id,
          studentCode: newStudent.studentCode,
          isActive: newStudent.status === 'active',
          createdAt: now,
        }),
        upsertFirestoreDocStrict('student_private_notes', newStudent.id, {
          notesPrivate: newStudent.notesPrivate,
          updatedAt: now,
        }),
      ]);

      if (userWrite.ok === false) {
        return { student: null, error: userWrite.error };
      }
      if (notesWrite.ok === false) {
        return { student: null, error: notesWrite.error };
      }
    }

    setState((prev) => ({
      ...prev,
      students: [newStudent, ...prev.students],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'students',
        recordId: newStudent.studentCode,
        currentValue: `${newStudent.fullName} (${newStudent.loginEmail})`,
      }),
    }));
    return { student: newStudent };
  };

  const updateStudent: PortalContextValue['updateStudent'] = async (id, patch) => {
    if (!isAdminSession()) return { ok: false, error: 'Ação exclusiva do administrador.' };

    const old = state.students.find((s) => s.id === id);
    if (!old) {
      return { ok: false, error: 'Estudante não localizado.' };
    }

    const cleanPatchEmail =
      patch.loginEmail !== undefined ? normalizeEmail(patch.loginEmail) : old.loginEmail;
    if (!cleanPatchEmail || !isValidEmailAddress(cleanPatchEmail)) {
      return { ok: false, error: 'Informe um e-mail válido para o aluno.' };
    }

    const requestedPassword =
      typeof patch.demoPassword === 'string' ? patch.demoPassword.trim() : '';
    if (requestedPassword && requestedPassword.length < 6) {
      return { ok: false, error: 'A senha do aluno deve conter no mínimo 6 caracteres.' };
    }

    const now = new Date().toISOString();
    let resolvedAuthUid = old.authUid;

    if (!isDemoMode) {
      const emailChanged = cleanPatchEmail !== normalizeEmail(old.loginEmail);
      const statusChanged = patch.status !== undefined && patch.status !== old.status;
      const shouldSyncAuth =
        emailChanged || Boolean(requestedPassword) || statusChanged || !old.authUid;

      if (shouldSyncAuth) {
        const authRes = await callUpsertStudentCredentialsApi({
          studentId: old.id,
          authUid: old.authUid,
          email: cleanPatchEmail,
          previousEmail: old.loginEmail,
          password: requestedPassword || undefined,
          displayName: (patch.fullName ?? old.fullName).trim(),
          disabled: (patch.status ?? old.status) !== 'active',
        });
        if (!authRes.ok) {
          return {
            ok: false,
            error:
              authRes.error ||
              'Não foi possível atualizar as credenciais do aluno no Firebase Authentication.',
          };
        }
        if (authRes.uid) {
          resolvedAuthUid = authRes.uid;
        }
      }

      const updatedForFirestore: Student = {
        ...old,
        ...patch,
        loginEmail: cleanPatchEmail,
        authUid: resolvedAuthUid || old.id,
        updatedAt: now,
      };

      const studentWrite = await upsertFirestoreDocStrict(
        FIRESTORE_COLLECTIONS.students,
        id,
        serializeStudentForFirestore(updatedForFirestore)
      );
      if (studentWrite.ok === false) {
        return { ok: false, error: studentWrite.error };
      }

      const userWrite = await upsertFirestoreDocStrict(FIRESTORE_COLLECTIONS.users, id, {
        role: 'student',
        fullName: updatedForFirestore.fullName,
        email: cleanPatchEmail,
        authUid: updatedForFirestore.authUid,
        studentCode: updatedForFirestore.studentCode,
        isActive: updatedForFirestore.status === 'active',
        updatedAt: now,
      });
      if (userWrite.ok === false) {
        return { ok: false, error: userWrite.error };
      }

      // Se um aluno legado recebeu um novo UID no Firebase Auth diferente do ID do documento,
      // espelha também em students/{authUid} e users/{authUid} para que o login do aluno encontre seu perfil.
      if (resolvedAuthUid && resolvedAuthUid !== id) {
        await Promise.all([
          upsertFirestoreDocStrict(
            FIRESTORE_COLLECTIONS.students,
            resolvedAuthUid,
            serializeStudentForFirestore({ ...updatedForFirestore, id: resolvedAuthUid })
          ),
          upsertFirestoreDocStrict(FIRESTORE_COLLECTIONS.users, resolvedAuthUid, {
            role: 'student',
            fullName: updatedForFirestore.fullName,
            email: cleanPatchEmail,
            authUid: resolvedAuthUid,
            studentCode: updatedForFirestore.studentCode,
            isActive: updatedForFirestore.status === 'active',
            updatedAt: now,
          }),
        ]);
      }

      if (patch.notesPrivate !== undefined) {
        const notesWrite = await upsertFirestoreDocStrict('student_private_notes', id, {
          notesPrivate: patch.notesPrivate,
          updatedAt: now,
        });
        if (notesWrite.ok === false) {
          return { ok: false, error: notesWrite.error };
        }
      }
    }

    setState((prev) => {
      const current = prev.students.find((s) => s.id === id);
      const nextPatch: Partial<Student> = {
        ...patch,
        loginEmail: cleanPatchEmail,
        authUid: resolvedAuthUid ?? current?.authUid,
        updatedAt: now,
      };
      return {
        ...prev,
        students: prev.students.map((s) => (s.id === id ? { ...s, ...nextPatch } : s)),
        auditLogs: appendAudit(prev, {
          operation: patch.reportPublished !== undefined ? 'PUBLISH' : 'UPDATE',
          entity: 'students',
          recordId: current?.studentCode ?? id,
          previousValue: current ? `${current.fullName} [${current.status}]` : undefined,
          currentValue: `${nextPatch.fullName ?? current?.fullName ?? ''} (${cleanPatchEmail})`,
        }),
      };
    });
    return { ok: true };
  };

  const deleteStudent = async (id: string) => {
    if (!isAdminSession()) return { ok: false, error: 'Ação exclusiva do administrador.' };

    const target = state.students.find((s) => s.id === id);

    if (!isDemoMode) {
      const apiRes = await callDeleteStudentApi({
        studentId: id,
        authUid: target?.authUid,
        email: target?.loginEmail,
      });
      if (!apiRes.ok) {
        return apiRes;
      }
    }

    // Limpa eventuais anexos do Firebase Storage e subcoleções de fotos vinculadas às redações do aluno
    const studentEssays = state.essays.filter((e) => e.studentId === id);
    for (const essay of studentEssays) {
      for (const img of essay.essayImages) {
        if (img.storagePath) void deleteEssayAsset(img.storagePath);
      }
      if (essay.correctionStoragePath) void deleteEssayAsset(essay.correctionStoragePath);
      if (!isDemoMode) {
        void deleteEssayWithImagesFromFirestore(essay.id);
      }
    }

    setState((prev) => {
      const old = prev.students.find((s) => s.id === id);
      return {
        ...prev,
        students: prev.students.filter((s) => s.id !== id),
        assessments: prev.assessments.filter((x) => x.studentId !== id),
        essays: prev.essays.filter((x) => x.studentId !== id),
        questions: prev.questions.filter((x) => x.studentId !== id),
        attendance: prev.attendance.filter((x) => x.studentId !== id),
        readings: prev.readings.filter((x) => x.studentId !== id),
        activities: prev.activities.filter((x) => x.studentId !== id),
        behaviors: prev.behaviors.filter((x) => x.studentId !== id),
        comments: prev.comments.filter((x) => x.studentId !== id),
        mastery: prev.mastery.filter((x) => x.studentId !== id),
        difficulties: prev.difficulties.filter((x) => x.studentId !== id),
        goals: prev.goals.filter((x) => x.studentId !== id),
        schedules: prev.schedules.filter((x) => x.studentId !== id),
        bulletins: prev.bulletins.filter((x) => x.studentId !== id),
        achievements: prev.achievements.filter((x) => x.studentId !== id),
        auditLogs: appendAudit(prev, {
          operation: 'DELETE',
          entity: 'students',
          recordId: old?.studentCode ?? id,
          previousValue: old?.fullName,
        }),
      };
    });
    return { ok: true };
  };

  const addSubject = (subject: Omit<Subject, 'id' | 'order'>) => {
    if (!isAdminSession()) return;
    const newSub: Subject = {
      ...subject,
      id: uid('sub'),
      order: state.subjects.length + 1,
    };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.disciplines, newSub.id, { ...newSub });
    }
    setState((prev) => ({
      ...prev,
      subjects: [...prev.subjects, newSub],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'disciplines',
        recordId: newSub.id,
        currentValue: newSub.name,
      }),
    }));
  };

  const updateSubject = (id: string, patch: Partial<Subject>) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextSubjects = prev.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s));
      const updated = nextSubjects.find((s) => s.id === id);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.disciplines, id, { ...updated });
      }
      return {
        ...prev,
        subjects: nextSubjects,
        auditLogs: appendAudit(prev, {
          operation: 'UPDATE',
          entity: 'disciplines',
          recordId: id,
          currentValue: patch.name ?? 'Disciplina atualizada',
        }),
      };
    });
  };

  const deleteSubject = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.disciplines, id);
    }
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((s) => s.id !== id),
      auditLogs: appendAudit(prev, {
        operation: 'DELETE',
        entity: 'disciplines',
        recordId: id,
      }),
    }));
  };

  const addTopicToSubject = (subjectId: string, title: string, tier: 'general' | 'deep') => {
    if (!isAdminSession() || !title.trim()) return;
    setState((prev) => {
      const nextSubjects = prev.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              topics: [
                ...s.topics,
                {
                  id: uid(`${subjectId}-t`),
                  subjectId,
                  title: title.trim(),
                  tier,
                  subtopics: [],
                  order: s.topics.length + 1,
                },
              ],
            }
          : s
      );
      const updated = nextSubjects.find((s) => s.id === subjectId);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.disciplines, subjectId, { ...updated });
      }
      return {
        ...prev,
        subjects: nextSubjects,
        auditLogs: appendAudit(prev, {
          operation: 'INSERT',
          entity: 'subject_topics',
          recordId: subjectId,
          currentValue: title.trim(),
        }),
      };
    });
  };

  const renameTopicInSubject = (subjectId: string, topicId: string, newTitle: string) => {
    if (!isAdminSession() || !newTitle.trim()) return;
    setState((prev) => {
      const nextSubjects = prev.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              topics: s.topics.map((t) =>
                t.id === topicId ? { ...t, title: newTitle.trim() } : t
              ),
            }
          : s
      );
      const updated = nextSubjects.find((s) => s.id === subjectId);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.disciplines, subjectId, { ...updated });
      }
      return {
        ...prev,
        subjects: nextSubjects,
        auditLogs: appendAudit(prev, {
          operation: 'UPDATE',
          entity: 'topics',
          recordId: topicId,
          currentValue: newTitle.trim(),
        }),
      };
    });
  };

  const removeTopicFromSubject = (subjectId: string, topicId: string) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextSubjects = prev.subjects.map((s) =>
        s.id === subjectId ? { ...s, topics: s.topics.filter((t) => t.id !== topicId) } : s
      );
      const updated = nextSubjects.find((s) => s.id === subjectId);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.disciplines, subjectId, { ...updated });
      }
      return {
        ...prev,
        subjects: nextSubjects,
        auditLogs: appendAudit(prev, {
          operation: 'DELETE',
          entity: 'subject_topics',
          recordId: topicId,
        }),
      };
    });
  };

  const reorderSubjectTopics = (
    subjectId: string,
    topicId: string,
    direction: 'up' | 'down'
  ) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextSubjects = prev.subjects.map((s) => {
        if (s.id !== subjectId) return s;
        const idx = s.topics.findIndex((t) => t.id === topicId);
        if (idx === -1) return s;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= s.topics.length) return s;
        const copy = [...s.topics];
        [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
        return { ...s, topics: copy.map((t, i) => ({ ...t, order: i + 1 })) };
      });
      const updated = nextSubjects.find((s) => s.id === subjectId);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.disciplines, subjectId, { ...updated });
      }
      return { ...prev, subjects: nextSubjects };
    });
  };

  const addAssessment = (item: Omit<Assessment, 'id'>) => {
    if (!isAdminSession()) return;
    const record: Assessment = { ...item, id: uid('as') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.assessments, record.id, {
        ...record,
        published: Boolean(record.isPublished),
      });
    }
    setState((prev) => ({
      ...prev,
      assessments: [record, ...prev.assessments],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'assessments',
        recordId: record.id,
        currentValue: `${record.title}: ${record.score}/${record.maxScore}`,
      }),
    }));
  };

  const toggleAssessmentPublish = (id: string) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const target = prev.assessments.find((a) => a.id === id);
      if (target && !isDemoMode) {
        const nextPub = !target.isPublished;
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.assessments, id, {
          ...target,
          isPublished: nextPub,
          published: nextPub,
        });
      }
      return {
        ...prev,
        assessments: prev.assessments.map((a) =>
          a.id === id ? { ...a, isPublished: !a.isPublished } : a
        ),
        auditLogs: appendAudit(prev, {
          operation: 'PUBLISH',
          entity: 'assessments',
          recordId: id,
          currentValue: 'Alteração de visibilidade da avaliação',
        }),
      };
    });
  };

  const deleteAssessment = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.assessments, id);
    }
    setState((prev) => ({
      ...prev,
      assessments: prev.assessments.filter((a) => a.id !== id),
      auditLogs: appendAudit(prev, { operation: 'DELETE', entity: 'assessments', recordId: id }),
    }));
  };

  const addOrUpdateEssay: PortalContextValue['addOrUpdateEssay'] = async (item) => {
    if (!isAdminSession()) return { ok: false, error: 'Acesso restrito ao professor administrador.' };
    const totalScore = calculateEssayTotalScore(item);
    const essayId = item.id ?? uid('es');
    const record: Essay = { ...item, id: essayId, totalScore };

    if (!isDemoMode) {
      const saveRes = await saveEssayWithImagesToFirestore(record);
      if (!saveRes.ok) {
        return saveRes;
      }
    }

    setState((prev) => {
      if (item.id) {
        const old = prev.essays.find((e) => e.id === item.id);
        return {
          ...prev,
          essays: prev.essays.map((e) => (e.id === item.id ? record : e)),
          auditLogs: appendAudit(prev, {
            operation: 'UPDATE',
            entity: 'essays',
            recordId: item.id,
            previousValue: old ? `${old.theme} (${old.totalScore} pts)` : undefined,
            currentValue: `${item.theme} (${totalScore} pts)`,
          }),
        };
      }
      return {
        ...prev,
        essays: [record, ...prev.essays],
        auditLogs: appendAudit(prev, {
          operation: 'INSERT',
          entity: 'essays',
          recordId: record.id,
          currentValue: `${record.theme} (${record.totalScore} pts)`,
        }),
      };
    });

    return { ok: true };
  };

  const toggleEssayPublish = (id: string) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const target = prev.essays.find((e) => e.id === id);
      if (target && !isDemoMode) {
        const nextPub = !target.isPublished;
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.essays, id, {
          isPublished: nextPub,
          published: nextPub,
        });
        void syncEssayImagesPublishState(id, nextPub);
      }
      return {
        ...prev,
        essays: prev.essays.map((e) => (e.id === id ? { ...e, isPublished: !e.isPublished } : e)),
        auditLogs: appendAudit(prev, {
          operation: 'PUBLISH',
          entity: 'essays',
          recordId: id,
          currentValue: 'Status de publicação da redação alterado',
        }),
      };
    });
  };

  const deleteEssay = (id: string) => {
    if (!isAdminSession()) return;
    const target = state.essays.find((e) => e.id === id);
    if (target) {
      for (const img of target.essayImages) {
        if (img.storagePath) void deleteEssayAsset(img.storagePath);
      }
      if (target.correctionStoragePath) void deleteEssayAsset(target.correctionStoragePath);
    }
    if (!isDemoMode) {
      void deleteEssayWithImagesFromFirestore(id);
    }
    setState((prev) => ({
      ...prev,
      essays: prev.essays.filter((e) => e.id !== id),
      auditLogs: appendAudit(prev, { operation: 'DELETE', entity: 'essays', recordId: id }),
    }));
  };

  const addQuestionLog = (item: Omit<QuestionLog, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: QuestionLog = { ...item, id: uid('q') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.questions, rec.id, {
        ...rec,
        published: Boolean(rec.isPublished),
      });
    }
    setState((prev) => {
      let nextMastery = prev.mastery;
      if (rec.topicId) {
        const existingIdx = prev.mastery.findIndex(
          (m) => m.studentId === rec.studentId && m.topicId === rec.topicId
        );
        if (existingIdx >= 0) {
          const ex = prev.mastery[existingIdx];
          const newDone = ex.questionsDone + rec.totalQuestions;
          const newCorrect = ex.questionsCorrect + rec.correctAnswers;
          const suggested = suggestMasteryLevel(newDone, newCorrect);
          const updated: TopicMasteryRecord = {
            ...ex,
            questionsDone: newDone,
            questionsCorrect: newCorrect,
            masteryLevel: ex.manualOverride ? ex.masteryLevel : suggested,
            updatedAt: rec.logDate,
          };
          if (!isDemoMode) {
            void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.mastery, updated.id, {
              ...updated,
              published: Boolean(updated.isPublished),
            });
          }
          nextMastery = prev.mastery.map((m, i) => (i === existingIdx ? updated : m));
        } else {
          const suggested = suggestMasteryLevel(rec.totalQuestions, rec.correctAnswers);
          const createdMastery: TopicMasteryRecord = {
            id: uid('m'),
            studentId: rec.studentId,
            subjectId: rec.subjectId,
            topicId: rec.topicId,
            studyDate: rec.logDate,
            lessonsCount: 1,
            questionsDone: rec.totalQuestions,
            questionsCorrect: rec.correctAnswers,
            masteryLevel: suggested,
            manualOverride: false,
            difficultyRating: suggested <= 2 ? 'Alta' : 'Média',
            needsReview: suggested <= 3,
            pedagogicalComment: rec.observations,
            recommendations: '',
            isPublished: rec.isPublished,
            updatedAt: rec.logDate,
            history: [
              {
                date: rec.logDate,
                previousLevel: null,
                newLevel: suggested,
                note: 'Sugerido automaticamente pelo registro de questões.',
              },
            ],
          };
          if (!isDemoMode) {
            void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.mastery, createdMastery.id, {
              ...createdMastery,
              published: Boolean(createdMastery.isPublished),
            });
          }
          nextMastery = [...prev.mastery, createdMastery];
        }
      }
      return {
        ...prev,
        questions: [rec, ...prev.questions],
        mastery: nextMastery,
        auditLogs: appendAudit(prev, {
          operation: 'INSERT',
          entity: 'questions',
          recordId: rec.id,
          currentValue: `${rec.correctAnswers}/${rec.totalQuestions} questões (${rec.sourceBoard})`,
        }),
      };
    });
  };

  const deleteQuestionLog = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.questions, id);
    }
    setState((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => q.id !== id),
      auditLogs: appendAudit(prev, { operation: 'DELETE', entity: 'questions', recordId: id }),
    }));
  };

  const addAttendance = (item: Omit<AttendanceRecord, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: AttendanceRecord = { ...item, id: uid('att') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.attendance, rec.id, {
        ...rec,
        published: Boolean(rec.isPublished),
      });
    }
    setState((prev) => ({
      ...prev,
      attendance: [rec, ...prev.attendance],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'attendance',
        recordId: rec.id,
        currentValue: `${rec.status} em ${rec.classDate} — ${rec.contentTaught}`,
      }),
    }));
  };

  const updateAttendance: PortalContextValue['updateAttendance'] = async (id, patch) => {
    if (!isAdminSession()) {
      return { ok: false, error: 'Apenas o professor pode alterar registros de frequência.' };
    }
    const existing = state.attendance.find((a) => a.id === id);
    if (!existing) {
      return { ok: false, error: 'Registro de frequência não encontrado.' };
    }
    const updated: AttendanceRecord = {
      ...existing,
      status: patch.status,
      observations: patch.observations.trim(),
      justification: patch.justification?.trim() || undefined,
    };
    if (!isDemoMode) {
      try {
        await upsertFirestoreDocStrict(FIRESTORE_COLLECTIONS.attendance, updated.id, {
          ...updated,
          published: Boolean(updated.isPublished),
        });
      } catch (err) {
        return {
          ok: false,
          error: translateFirebaseError(err, 'Não foi possível salvar a alteração de frequência.'),
        };
      }
    }
    setState((prev) => ({
      ...prev,
      attendance: prev.attendance.map((a) => (a.id === id ? updated : a)),
      auditLogs: appendAudit(prev, {
        operation: 'UPDATE',
        entity: 'attendance',
        recordId: id,
        previousValue: existing.status,
        currentValue: updated.justification
          ? `${updated.status} (${updated.justification})`
          : updated.status,
      }),
    }));
    return { ok: true };
  };

  const deleteAttendance = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.attendance, id);
    }
    setState((prev) => ({
      ...prev,
      attendance: prev.attendance.filter((a) => a.id !== id),
      auditLogs: appendAudit(prev, { operation: 'DELETE', entity: 'attendance', recordId: id }),
    }));
  };

  const addReading = (item: Omit<ReadingLog, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: ReadingLog = { ...item, id: uid('rd') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.readings, rec.id, {
        ...rec,
        published: Boolean(rec.isPublished),
      });
    }
    setState((prev) => ({
      ...prev,
      readings: [rec, ...prev.readings],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'readings',
        recordId: rec.id,
        currentValue: `${rec.bookTitle} (${rec.pagesRead} págs.)`,
      }),
    }));
  };

  const deleteReading = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.readings, id);
    }
    setState((prev) => ({
      ...prev,
      readings: prev.readings.filter((r) => r.id !== id),
      auditLogs: appendAudit(prev, { operation: 'DELETE', entity: 'readings', recordId: id }),
    }));
  };

  const addActivity = (item: Omit<ExtracurricularActivity, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: ExtracurricularActivity = { ...item, id: uid('act') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.activities, rec.id, {
        ...rec,
        published: Boolean(rec.isPublished),
      });
    }
    setState((prev) => ({
      ...prev,
      activities: [rec, ...prev.activities],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'activities',
        recordId: rec.id,
        currentValue: `${rec.title} [${rec.category}]`,
      }),
    }));
  };

  const updateActivityStatus = (
    id: string,
    status: ExtracurricularActivity['status'],
    score?: number
  ) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextActivities = prev.activities.map((a) =>
        a.id === id
          ? {
              ...a,
              status,
              score: score !== undefined ? score : a.score,
              submittedDate:
                status === 'Entregue' || status === 'Avaliada'
                  ? a.submittedDate ?? new Date().toISOString().slice(0, 10)
                  : a.submittedDate,
            }
          : a
      );
      const updated = nextActivities.find((a) => a.id === id);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.activities, id, {
          ...updated,
          published: Boolean(updated.isPublished),
        });
      }
      return {
        ...prev,
        activities: nextActivities,
        auditLogs: appendAudit(prev, {
          operation: 'UPDATE',
          entity: 'activities',
          recordId: id,
          currentValue: `Situação: ${status}`,
        }),
      };
    });
  };

  const deleteActivity = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.activities, id);
    }
    setState((prev) => ({
      ...prev,
      activities: prev.activities.filter((a) => a.id !== id),
      auditLogs: appendAudit(prev, { operation: 'DELETE', entity: 'activities', recordId: id }),
    }));
  };

  const addBehavior = (item: Omit<BehaviorRecord, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: BehaviorRecord = { ...item, id: uid('bh') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.behavior, rec.id, {
        ...rec,
        published: Boolean(rec.isPublished),
      });
    }
    setState((prev) => ({
      ...prev,
      behaviors: [rec, ...prev.behaviors],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'behavior',
        recordId: rec.id,
        currentValue: `${rec.recordType} (${rec.severity})`,
      }),
    }));
  };

  const toggleBehaviorAck = (id: string) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextBehaviors = prev.behaviors.map((b) =>
        b.id === id ? { ...b, studentAcknowledged: !b.studentAcknowledged } : b
      );
      const updated = nextBehaviors.find((b) => b.id === id);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.behavior, id, {
          ...updated,
          published: Boolean(updated.isPublished),
        });
      }
      return { ...prev, behaviors: nextBehaviors };
    });
  };

  const deleteBehavior = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.behavior, id);
    }
    setState((prev) => ({
      ...prev,
      behaviors: prev.behaviors.filter((b) => b.id !== id),
      auditLogs: appendAudit(prev, { operation: 'DELETE', entity: 'behavior', recordId: id }),
    }));
  };

  const addComment = (item: Omit<PedagogicalComment, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: PedagogicalComment = { ...item, id: uid('cm') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.comments, rec.id, {
        ...rec,
        published: rec.visibility === 'public_student' && !rec.isDiaryEntry,
      });
    }
    setState((prev) => ({
      ...prev,
      comments: [rec, ...prev.comments],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'comments',
        recordId: rec.id,
        currentValue: `${rec.title} (${rec.visibility})`,
      }),
    }));
  };

  const deleteComment = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.comments, id);
    }
    setState((prev) => ({
      ...prev,
      comments: prev.comments.filter((c) => c.id !== id),
      auditLogs: appendAudit(prev, { operation: 'DELETE', entity: 'comments', recordId: id }),
    }));
  };

  const upsertMastery: PortalContextValue['upsertMastery'] = (item) => {
    if (!isAdminSession()) return;
    const today = new Date().toISOString().slice(0, 10);
    setState((prev) => {
      const existing = prev.mastery.find(
        (m) => m.studentId === item.studentId && m.topicId === item.topicId
      );
      if (existing) {
        const history =
          existing.masteryLevel !== item.masteryLevel
            ? [
                ...existing.history,
                {
                  date: today,
                  previousLevel: existing.masteryLevel,
                  newLevel: item.masteryLevel,
                  note: item.manualOverride
                    ? 'Diagnóstico manual do Prof. Felipe Henry.'
                    : 'Atualização pedagógica.',
                },
              ]
            : existing.history;
        const updatedRecord: TopicMasteryRecord = {
          ...item,
          id: existing.id,
          updatedAt: today,
          history,
        };
        if (!isDemoMode) {
          void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.mastery, existing.id, {
            ...updatedRecord,
            published: Boolean(updatedRecord.isPublished),
          });
        }
        return {
          ...prev,
          mastery: prev.mastery.map((m) => (m.id === existing.id ? updatedRecord : m)),
          auditLogs: appendAudit(prev, {
            operation: 'UPDATE',
            entity: 'mastery',
            recordId: existing.id,
            previousValue: `Nível ${existing.masteryLevel}`,
            currentValue: `Nível ${item.masteryLevel}`,
          }),
        };
      }
      const created: TopicMasteryRecord = {
        ...item,
        id: uid('m'),
        updatedAt: today,
        history: [
          {
            date: today,
            previousLevel: null,
            newLevel: item.masteryLevel,
            note: 'Registro inicial de domínio.',
          },
        ],
      };
      if (!isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.mastery, created.id, {
          ...created,
          published: Boolean(created.isPublished),
        });
      }
      return {
        ...prev,
        mastery: [created, ...prev.mastery],
        auditLogs: appendAudit(prev, {
          operation: 'INSERT',
          entity: 'mastery',
          recordId: created.id,
          currentValue: `Nível ${created.masteryLevel}`,
        }),
      };
    });
  };

  const addDifficulty = (item: Omit<DifficultyPlan, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: DifficultyPlan = { ...item, id: uid('df') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.difficulties, rec.id, {
        ...rec,
        published: Boolean(rec.isPublished),
      });
    }
    setState((prev) => ({
      ...prev,
      difficulties: [rec, ...prev.difficulties],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'difficulties',
        recordId: rec.id,
        currentValue: `${rec.priority}: ${rec.problemDescription.slice(0, 60)}`,
      }),
    }));
  };

  const updateDifficulty = (id: string, patch: Partial<DifficultyPlan>) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextDiffs = prev.difficulties.map((d) => (d.id === id ? { ...d, ...patch } : d));
      const updated = nextDiffs.find((d) => d.id === id);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.difficulties, id, {
          ...updated,
          published: Boolean(updated.isPublished),
        });
      }
      return {
        ...prev,
        difficulties: nextDiffs,
        auditLogs: appendAudit(prev, {
          operation: 'UPDATE',
          entity: 'difficulties',
          recordId: id,
          currentValue: patch.status ?? 'Plano atualizado',
        }),
      };
    });
  };

  const deleteDifficulty = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.difficulties, id);
    }
    setState((prev) => ({
      ...prev,
      difficulties: prev.difficulties.filter((d) => d.id !== id),
      auditLogs: appendAudit(prev, { operation: 'DELETE', entity: 'difficulties', recordId: id }),
    }));
  };

  const addGoal = (item: Omit<StudentGoal, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: StudentGoal = { ...item, id: uid('gl') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.goals, rec.id, {
        ...rec,
        published: Boolean(rec.isPublished),
      });
    }
    setState((prev) => ({
      ...prev,
      goals: [rec, ...prev.goals],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'goals',
        recordId: rec.id,
        currentValue: rec.title,
      }),
    }));
  };

  const updateGoalProgress = (
    id: string,
    currentValue: number,
    status?: StudentGoal['status']
  ) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextGoals = prev.goals.map((g) => {
        if (g.id !== id) return g;
        const autoStatus = status ?? (currentValue >= g.targetValue ? 'Concluída' : g.status);
        return { ...g, currentValue, status: autoStatus };
      });
      const updated = nextGoals.find((g) => g.id === id);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.goals, id, {
          ...updated,
          published: Boolean(updated.isPublished),
        });
      }
      return { ...prev, goals: nextGoals };
    });
  };

  const deleteGoal = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.goals, id);
    }
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== id),
    }));
  };

  const addSchedule = (item: Omit<StudyScheduleItem, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: StudyScheduleItem = { ...item, id: uid('sc') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.schedules, rec.id, {
        ...rec,
        published: Boolean(rec.isPublished),
      });
    }
    setState((prev) => ({
      ...prev,
      schedules: [rec, ...prev.schedules],
    }));
  };

  const updateScheduleStatus = (id: string, status: StudyScheduleItem['status']) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextSchedules = prev.schedules.map((s) => (s.id === id ? { ...s, status } : s));
      const updated = nextSchedules.find((s) => s.id === id);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.schedules, id, {
          ...updated,
          published: Boolean(updated.isPublished),
        });
      }
      return { ...prev, schedules: nextSchedules };
    });
  };

  const deleteSchedule = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.schedules, id);
    }
    setState((prev) => ({
      ...prev,
      schedules: prev.schedules.filter((s) => s.id !== id),
    }));
  };

  const addBulletin = (item: Omit<AcademicBulletin, 'id' | 'createdAt'>) => {
    if (!isAdminSession()) return;
    const rec: AcademicBulletin = {
      ...item,
      id: uid('bl'),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.bulletins, rec.id, {
        ...rec,
        published: Boolean(rec.isAuthorized),
      });
    }
    setState((prev) => ({
      ...prev,
      bulletins: [rec, ...prev.bulletins],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'bulletins',
        recordId: rec.id,
        currentValue: `${rec.periodType} — ${rec.periodLabel}`,
      }),
    }));
  };

  const toggleBulletinAuthorization = (id: string) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextBulletins = prev.bulletins.map((b) =>
        b.id === id
          ? {
              ...b,
              isAuthorized: !b.isAuthorized,
              authorizedAt: !b.isAuthorized ? new Date().toISOString().slice(0, 10) : undefined,
            }
          : b
      );
      const updated = nextBulletins.find((b) => b.id === id);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.bulletins, id, {
          ...updated,
          published: Boolean(updated.isAuthorized),
        });
      }
      return {
        ...prev,
        bulletins: nextBulletins,
        auditLogs: appendAudit(prev, {
          operation: 'PUBLISH',
          entity: 'bulletins',
          recordId: id,
          currentValue: 'Autorização de boletim alternada',
        }),
      };
    });
  };

  const deleteBulletin = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.bulletins, id);
    }
    setState((prev) => ({
      ...prev,
      bulletins: prev.bulletins.filter((b) => b.id !== id),
    }));
  };

  const addAchievement = (item: Omit<Achievement, 'id'>) => {
    if (!isAdminSession()) return;
    const rec: Achievement = { ...item, id: uid('ach') };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.achievements, rec.id, {
        ...rec,
        published: Boolean(rec.isAuthorized),
      });
    }
    setState((prev) => ({
      ...prev,
      achievements: [rec, ...prev.achievements],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'achievements',
        recordId: rec.id,
        currentValue: rec.title,
      }),
    }));
  };

  const toggleAchievementAuthorization = (id: string) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextAchievements = prev.achievements.map((a) =>
        a.id === id ? { ...a, isAuthorized: !a.isAuthorized } : a
      );
      const updated = nextAchievements.find((a) => a.id === id);
      if (updated && !isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.achievements, id, {
          ...updated,
          published: Boolean(updated.isAuthorized),
        });
      }
      return {
        ...prev,
        achievements: nextAchievements,
        auditLogs: appendAudit(prev, {
          operation: 'PUBLISH',
          entity: 'achievements',
          recordId: id,
          currentValue: 'Autorização de conquista alternada',
        }),
      };
    });
  };

  const deleteAchievement = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.achievements, id);
    }
    setState((prev) => ({
      ...prev,
      achievements: prev.achievements.filter((a) => a.id !== id),
    }));
  };

  const addNotice = (item: Omit<Notice, 'id' | 'createdAt' | 'readByStudentIds'>) => {
    if (!isAdminSession()) return;
    const rec: Notice = {
      ...item,
      id: uid('nt'),
      createdAt: new Date().toISOString().slice(0, 10),
      readByStudentIds: [],
    };
    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.notices, rec.id, {
        ...rec,
        published: Boolean(rec.isPublished),
      });
    }
    setState((prev) => ({
      ...prev,
      notices: [rec, ...prev.notices],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'notices',
        recordId: rec.id,
        currentValue: `${rec.noticeType}: ${rec.title}`,
      }),
    }));
  };

  const deleteNotice = (id: string) => {
    if (!isAdminSession()) return;
    if (!isDemoMode) {
      void removeFirestoreDoc(FIRESTORE_COLLECTIONS.notices, id);
    }
    setState((prev) => ({
      ...prev,
      notices: prev.notices.filter((n) => n.id !== id),
    }));
  };

  const updateAlertStatus = (
    alertId: string,
    status: PedagogicalAlert['status'],
    teacherNote?: string
  ) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const target = allAlerts.find((a) => a.id === alertId);
      if (!target) return prev;
      const existsInState = prev.alerts.some((a) => a.id === alertId);
      const updatedAlert: PedagogicalAlert = {
        ...target,
        status,
        teacherNote: teacherNote !== undefined ? teacherNote : target.teacherNote,
      };
      if (!isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.alerts, alertId, { ...updatedAlert });
      }
      return {
        ...prev,
        alerts: existsInState
          ? prev.alerts.map((a) => (a.id === alertId ? updatedAlert : a))
          : [updatedAlert, ...prev.alerts],
        auditLogs: appendAudit(prev, {
          operation: 'UPDATE',
          entity: 'alerts',
          recordId: alertId,
          previousValue: target.status,
          currentValue: status,
        }),
      };
    });
  };

  const updateSettings = (patch: Partial<PlatformSettings>) => {
    if (!isAdminSession()) return;
    setState((prev) => {
      const nextSettings = { ...prev.settings, ...patch };
      if (!isDemoMode) {
        void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.settings, 'global', { ...nextSettings });
      }
      return {
        ...prev,
        settings: nextSettings,
        auditLogs: appendAudit(prev, {
          operation: 'UPDATE',
          entity: 'settings',
          recordId: 'global',
          currentValue: JSON.stringify(patch),
        }),
      };
    });
  };

  const restoreBackupState = (newState: PortalState) => {
    if (!isAdminSession()) return;
    setState({
      ...newState,
      auditLogs: [
        {
          id: uid('aud'),
          actorName: session?.displayName ?? 'Prof. Felipe Henry',
          operation: 'UPDATE',
          entity: 'system_backup',
          recordId: 'restore',
          currentValue: 'Restauração completa via JSON concluída',
          occurredAt: new Date().toISOString(),
        },
        ...(newState.auditLogs ?? []),
      ],
    });
  };

  const resetDemoData = () => {
    if (!isAdminSession()) return;
    const fresh = createDemoSeedState();
    setState(fresh);
  };

  const recordAuditExport = (label: string) => {
    setState((prev) => ({
      ...prev,
      auditLogs: appendAudit(prev, {
        operation: 'EXPORT',
        entity: 'reports',
        recordId: uid('exp'),
        currentValue: label,
      }),
    }));
  };

  // =========================================================================
  // MÓDULO DE AULAS AO VIVO (GOOGLE MEET) + PRESENÇA AUTOMÁTICA
  // =========================================================================
  const startLiveClass: PortalContextValue['startLiveClass'] = async ({
    title,
    meetUrl,
    countdownMinutes,
    notifyByEmail,
  }) => {
    if (!isAdminSession()) {
      return { ok: false, error: 'Ação disponível apenas para o Prof. Felipe Henry.' };
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      return { ok: false, error: 'Informe o título ou assunto da aula.' };
    }
    const safeUrl = normalizeMeetUrl(meetUrl);
    if (!safeUrl) {
      return {
        ok: false,
        error: 'Informe um link válido do Google Meet começando com https://.',
      };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const startsIso = new Date(nowMs + countdownMinutes * 60 * 1000).toISOString();
    const initialStatus = countdownMinutes === 0 ? 'live' : 'countdown';

    const newSession: LiveClassSession = {
      id: uid('lc'),
      title: cleanTitle,
      meetUrl: safeUrl,
      status: initialStatus,
      countdownMinutes,
      createdAt: nowIso,
      startsAt: startsIso,
      startedAt: initialStatus === 'live' ? nowIso : null,
      endedAt: null,
      durationMinutes: null,
      cancelledAt: null,
      cancelReason: '',
      createdBy: session?.displayName || 'Prof. Felipe Henry',
    };

    if (!isDemoMode) {
      const writeRes = await upsertFirestoreDocStrict(
        FIRESTORE_COLLECTIONS.liveClasses,
        newSession.id,
        { ...newSession }
      );
      if (writeRes.ok === false) {
        return {
          ok: false,
          error: 'Não foi possível iniciar a aula agora. Verifique sua conexão e tente novamente.',
        };
      }
    }

    setState((prev) => ({
      ...prev,
      liveClasses: [newSession, ...(prev.liveClasses ?? []).filter((c) => c.id !== newSession.id)],
      auditLogs: appendAudit(prev, {
        operation: 'INSERT',
        entity: 'live_classes',
        recordId: newSession.id,
        currentValue: `${newSession.title} (${countdownMinutes === 0 ? 'Agora' : `${countdownMinutes} min`})`,
      }),
    }));

    if (notifyByEmail) {
      const activeEmails = state.students
        .filter((s) => s.status === 'active' && Boolean(s.loginEmail))
        .map((s) => s.loginEmail);
      if (activeEmails.length > 0 && !isDemoMode) {
        void sendLiveClassEmailNotification({
          type: 'start',
          title: cleanTitle,
          countdownMinutes,
          recipients: activeEmails,
        }).then((res) => {
          if (res.ok) {
            notify(
              `Aviso enviado por e-mail para ${res.sentCount ?? activeEmails.length} aluno(s) ativo(s).`,
              'success'
            );
          } else {
            notify('Aula iniciada no portal. Não foi possível enviar os avisos por e-mail.', 'warning');
          }
        });
      } else if (isDemoMode) {
        notify(
          countdownMinutes === 0
            ? 'Aula ao vivo iniciada no portal para a turma!'
            : `Contagem de ${countdownMinutes} min iniciada e aviso exibido para a turma.`,
          'success'
        );
      } else {
        notify('Aula iniciada no portal.', 'success');
      }
    } else {
      notify(
        countdownMinutes === 0
          ? 'Aula ao vivo iniciada no portal!'
          : `Contagem regressiva de ${countdownMinutes} min iniciada.`,
        'success'
      );
    }

    return { ok: true, session: newSession };
  };

  const activateLiveClassNow: PortalContextValue['activateLiveClassNow'] = async (sessionId) => {
    const target = (state.liveClasses ?? []).find((c) => c.id === sessionId);
    if (!target || target.status !== 'countdown') return;

    const startedAt = target.startsAt || new Date().toISOString();
    const updated: LiveClassSession = {
      ...target,
      status: 'live',
      startedAt,
    };

    setState((prev) => ({
      ...prev,
      liveClasses: (prev.liveClasses ?? []).map((c) => (c.id === sessionId ? updated : c)),
    }));

    if (isAdminSession() && !isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.liveClasses, sessionId, { ...updated });
    }
  };

  const endLiveClass: PortalContextValue['endLiveClass'] = async (sessionId) => {
    if (!isAdminSession()) {
      return { ok: false, error: 'Apenas o Prof. Felipe Henry pode encerrar a aula.' };
    }
    const target = (state.liveClasses ?? []).find((c) => c.id === sessionId);
    if (!target) {
      return { ok: false, error: 'Aula não encontrada.' };
    }

    const endedAt = new Date().toISOString();
    const effectiveStart = target.startedAt || target.startsAt || target.createdAt;
    const durationMinutes = calculateDurationMinutes(effectiveStart, endedAt) ?? 1;

    const updated: LiveClassSession = {
      ...target,
      status: 'ended',
      startedAt: effectiveStart,
      endedAt,
      durationMinutes,
    };

    if (!isDemoMode) {
      const writeRes = await upsertFirestoreDocStrict(
        FIRESTORE_COLLECTIONS.liveClasses,
        sessionId,
        { ...updated }
      );
      if (writeRes.ok === false) {
        return { ok: false, error: 'Não foi possível encerrar a aula agora. Tente novamente.' };
      }
    }

    setState((prev) => ({
      ...prev,
      liveClasses: (prev.liveClasses ?? []).map((c) => (c.id === sessionId ? updated : c)),
      auditLogs: appendAudit(prev, {
        operation: 'UPDATE',
        entity: 'live_classes',
        recordId: sessionId,
        previousValue: target.status,
        currentValue: `Encerrada (${durationMinutes} min)`,
      }),
    }));

    notify('Aula encerrada e registrada no histórico com presença atualizada.', 'success');
    return { ok: true };
  };

  const cancelLiveClass: PortalContextValue['cancelLiveClass'] = async (
    sessionId,
    cancelReason = ''
  ) => {
    if (!isAdminSession()) {
      return { ok: false, error: 'Apenas o Prof. Felipe Henry pode cancelar a aula.' };
    }
    const target = (state.liveClasses ?? []).find((c) => c.id === sessionId);
    if (!target) {
      return { ok: false, error: 'Aula não encontrada.' };
    }

    const cleanReason = cancelReason.trim().slice(0, 280);
    const cancelledAt = new Date().toISOString();
    const updated: LiveClassSession = {
      ...target,
      status: 'cancelled',
      cancelledAt,
      cancelReason: cleanReason,
    };

    if (!isDemoMode) {
      const writeRes = await upsertFirestoreDocStrict(
        FIRESTORE_COLLECTIONS.liveClasses,
        sessionId,
        { ...updated }
      );
      if (writeRes.ok === false) {
        return { ok: false, error: 'Não foi possível cancelar a aula agora. Tente novamente.' };
      }
    }

    setState((prev) => ({
      ...prev,
      liveClasses: (prev.liveClasses ?? []).map((c) => (c.id === sessionId ? updated : c)),
      auditLogs: appendAudit(prev, {
        operation: 'UPDATE',
        entity: 'live_classes',
        recordId: sessionId,
        previousValue: target.status,
        currentValue: cleanReason ? `Cancelada: ${cleanReason}` : 'Cancelada pelo professor',
      }),
    }));

    const activeEmails = state.students
      .filter((s) => s.status === 'active' && Boolean(s.loginEmail))
      .map((s) => s.loginEmail);

    if (activeEmails.length > 0 && !isDemoMode) {
      void sendLiveClassEmailNotification({
        type: 'cancel',
        title: target.title,
        cancelReason: cleanReason,
        recipients: activeEmails,
      }).then((res) => {
        if (res.ok) {
          notify(
            `Aula cancelada. E-mail enviado para ${res.sentCount ?? activeEmails.length} aluno(s) ativo(s).`,
            'info'
          );
        } else {
          notify(
            'Aula cancelada no portal. Não foi possível enviar os avisos por e-mail.',
            'warning'
          );
        }
      });
    } else {
      notify('Aula cancelada e registrada na aba Aulas sem contabilizar falta.', 'info');
    }

    return { ok: true };
  };

  const joinLiveClass: PortalContextValue['joinLiveClass'] = async (liveSession, student) => {
    const resolvedStudentUid =
      (!isDemoMode && auth?.currentUser?.uid) || student.authUid || student.id;
    const attendanceId = buildLiveAttendanceId(liveSession.id, resolvedStudentUid);

    const existing = (state.liveClassAttendances ?? []).find(
      (a) =>
        a.id === attendanceId ||
        (a.sessionId === liveSession.id &&
          (a.studentDocId === student.id ||
            a.studentId === resolvedStudentUid ||
            a.studentId === student.id))
    );

    if (existing && existing.status === 'presente') {
      return { ok: true, attendance: existing, alreadyRegistered: true };
    }

    const record: LiveClassAttendance = {
      id: attendanceId,
      sessionId: liveSession.id,
      sessionTitle: liveSession.title,
      studentId: resolvedStudentUid,
      studentDocId: student.id,
      studentName: student.fullName.replace(' (Demo)', ''),
      joinedAt: new Date().toISOString(),
      status: 'presente',
      updatedBy: 'sistema',
      updatedAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      liveClassAttendances: [
        record,
        ...(prev.liveClassAttendances ?? []).filter((a) => a.id !== record.id),
      ],
    }));

    if (!isDemoMode) {
      void upsertFirestoreDoc(FIRESTORE_COLLECTIONS.liveClassAttendances, record.id, {
        ...record,
      });
    }

    notify('Presença confirmada automaticamente na aula ao vivo!', 'success');
    return { ok: true, attendance: record, alreadyRegistered: false };
  };

  const overrideLiveClassAttendance: PortalContextValue['overrideLiveClassAttendance'] = async ({
    sessionId,
    sessionTitle,
    student,
    status,
    justification,
    observations,
  }) => {
    if (!isAdminSession()) {
      return { ok: false, error: 'Apenas o professor pode ajustar presenças de aulas ao vivo.' };
    }

    const existing = (state.liveClassAttendances ?? []).find(
      (a) =>
        a.sessionId === sessionId &&
        (a.studentDocId === student.id ||
          a.studentId === student.id ||
          (Boolean(student.authUid) && a.studentId === student.authUid))
    );

    const resolvedStudentUid = existing?.studentId || student.authUid || student.id;
    const attendanceId = existing?.id || buildLiveAttendanceId(sessionId, resolvedStudentUid);
    const nowIso = new Date().toISOString();

    const record: LiveClassAttendance = {
      id: attendanceId,
      sessionId,
      sessionTitle: sessionTitle || existing?.sessionTitle || 'Aula ao Vivo',
      studentId: resolvedStudentUid,
      studentDocId: student.id,
      studentName: student.fullName.replace(' (Demo)', ''),
      joinedAt: existing?.joinedAt || nowIso,
      status,
      ...(justification?.trim() ? { justification: justification.trim() } : {}),
      ...(observations?.trim() ? { observations: observations.trim() } : {}),
      updatedBy: 'professor',
      updatedAt: nowIso,
    };

    if (!isDemoMode) {
      try {
        await upsertFirestoreDocStrict(FIRESTORE_COLLECTIONS.liveClassAttendances, record.id, {
          ...record,
        });
      } catch (err) {
        return {
          ok: false,
          error: translateFirebaseError(err, 'Não foi possível salvar o ajuste de presença.'),
        };
      }
    }

    setState((prev) => ({
      ...prev,
      liveClassAttendances: [
        record,
        ...(prev.liveClassAttendances ?? []).filter(
          (a) =>
            a.id !== record.id &&
            !(
              a.sessionId === sessionId &&
              (a.studentDocId === student.id || a.studentId === resolvedStudentUid)
            )
        ),
      ],
      auditLogs: appendAudit(prev, {
        operation: status === 'removida' ? 'DELETE' : 'UPDATE',
        entity: 'live_class_attendances',
        recordId: record.id,
        previousValue: existing?.status ?? 'falta_automatica',
        currentValue: record.justification
          ? `${record.status} (${record.justification})`
          : record.status,
      }),
    }));

    return { ok: true };
  };

  return (
    <PortalContext.Provider
      value={{
        state,
        studentQuestionRecords,
        allAlerts,
        session,
        authChecked,
        isLoadingData,
        isDemoMode,
        toast,
        notify,
        dismissToast,
        loginUnified,
        loginAsAdmin,
        loginAsStudent,
        logout,
        setPreviewAsStudent,
        changeOwnStudentPassword,
        markNoticeReadByStudent,
        addStudent,
        updateStudent,
        deleteStudent,
        addSubject,
        updateSubject,
        deleteSubject,
        addTopicToSubject,
        renameTopicInSubject,
        removeTopicFromSubject,
        reorderSubjectTopics,
        addAssessment,
        toggleAssessmentPublish,
        deleteAssessment,
        addOrUpdateEssay,
        toggleEssayPublish,
        deleteEssay,
        addQuestionLog,
        deleteQuestionLog,
        addAttendance,
        updateAttendance,
        deleteAttendance,
        addReading,
        deleteReading,
        addActivity,
        updateActivityStatus,
        deleteActivity,
        addBehavior,
        toggleBehaviorAck,
        deleteBehavior,
        addComment,
        deleteComment,
        upsertMastery,
        addDifficulty,
        updateDifficulty,
        deleteDifficulty,
        addGoal,
        updateGoalProgress,
        deleteGoal,
        addSchedule,
        updateScheduleStatus,
        deleteSchedule,
        addBulletin,
        toggleBulletinAuthorization,
        deleteBulletin,
        addAchievement,
        toggleAchievementAuthorization,
        deleteAchievement,
        addNotice,
        deleteNotice,
        updateAlertStatus,
        updateSettings,
        restoreBackupState,
        resetDemoData,
        recordAuditExport,
        startLiveClass,
        activateLiveClassNow,
        endLiveClass,
        cancelLiveClass,
        joinLiveClass,
        overrideLiveClassAttendance,
      }}
    >
      {children}
    </PortalContext.Provider>
  );
}

export function usePortal(): PortalContextValue {
  const ctx = useContext(PortalContext);
  if (!ctx) {
    throw new Error('usePortal deve ser utilizado dentro de PortalProvider');
  }
  return ctx;
}
