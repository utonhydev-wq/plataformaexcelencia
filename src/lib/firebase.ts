import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from 'firebase/storage';
import type { Essay, PortalState } from '../types/academic';
import {
  DEFAULT_ADMIN_EMAIL,
  isOfficialAdminEmail,
  isValidEmailAddress,
  normalizeEmail,
  resolveStudentAuthEmail,
  translateFirebaseError,
} from '../utils/authHelpers';
import { shouldUseSubcollectionForEssayImages } from '../utils/imageCompressor';

export {
  isOfficialAdminEmail,
  isValidEmailAddress,
  normalizeEmail,
  resolveStudentAuthEmail,
  translateFirebaseError,
};

const firebaseConfig: FirebaseOptions = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim() ?? '',
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim() ?? '',
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim() ?? '',
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined)?.trim() ?? '',
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined)?.trim() ?? '',
  appId: (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim() ?? '',
};

export const ADMIN_INSTITUTIONAL_EMAIL =
  (import.meta.env.VITE_ADMIN_EMAIL as string | undefined)?.trim() || DEFAULT_ADMIN_EMAIL;

/**
 * Indica se as variáveis de ambiente VITE_FIREBASE_* foram configuradas.
 * Quando falso, o portal opera automaticamente em memória/localStorage para testes locais.
 */
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.storageBucket &&
    firebaseConfig.messagingSenderId &&
    firebaseConfig.appId
);

const SECONDARY_APP_NAME = 'AdminStudentCreator';

let primaryApp: FirebaseApp | null = null;
let secondaryApp: FirebaseApp | null = null;
let primaryAuth: Auth | null = null;
let secondaryAuth: Auth | null = null;
let firestoreDb: Firestore | null = null;
let firebaseStorage: FirebaseStorage | null = null;

if (isFirebaseConfigured) {
  const existingApps = getApps();
  primaryApp =
    existingApps.find((app) => app.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
  secondaryApp =
    existingApps.find((app) => app.name === SECONDARY_APP_NAME) ??
    initializeApp(firebaseConfig, SECONDARY_APP_NAME);

  primaryAuth = getAuth(primaryApp);
  secondaryAuth = getAuth(secondaryApp);
  // Garante persistência apenas em memória na instância secundária para nunca interferir na sessão do professor
  void setPersistence(secondaryAuth, inMemoryPersistence);

  firestoreDb = getFirestore(primaryApp);
  firebaseStorage = getStorage(primaryApp);
}

export const firebaseApp = primaryApp;
export const adminStudentCreatorApp = secondaryApp;
export const auth = primaryAuth;
export const studentCreatorAuth = secondaryAuth;
export const db = firestoreDb;
export const storage = firebaseStorage;

/**
 * Nomes canônicos das coleções no Cloud Firestore.
 */
export const FIRESTORE_COLLECTIONS = {
  users: 'users',
  students: 'students',
  disciplines: 'disciplines',
  assessments: 'assessments',
  essays: 'essays',
  questions: 'questions',
  attendance: 'attendance',
  readings: 'readings',
  activities: 'activities',
  behavior: 'behavior',
  comments: 'comments',
  mastery: 'mastery',
  difficulties: 'difficulties',
  goals: 'goals',
  schedules: 'schedules',
  bulletins: 'bulletins',
  achievements: 'achievements',
  notices: 'notices',
  alerts: 'alerts',
  auditLogs: 'audit_logs',
  settings: 'settings',
  questionBank: 'question_bank',
  studentQuestions: 'student_questions',
  professorQuestionAttempts: 'professor_question_attempts',
  liveClasses: 'live_classes',
  liveClassAttendances: 'live_class_attendances',
} as const;

export type FirestoreCollectionName =
  (typeof FIRESTORE_COLLECTIONS)[keyof typeof FIRESTORE_COLLECTIONS];

/**
 * Cria conta de aluno (e-mail e senha) no Firebase Authentication usando a instância
 * isolada `AdminStudentCreator`, preservando integralmente a sessão ativa do Prof. Felipe Henry.
 */
export async function createStudentAuthAccount(
  emailOrAccessCode: string,
  password: string
): Promise<{ uid: string | null; authEmail?: string; error?: string }> {
  if (!isFirebaseConfigured || !secondaryAuth) {
    return { uid: null, error: 'Firebase Authentication não está configurado neste ambiente.' };
  }
  const cleanEmail = resolveStudentAuthEmail(emailOrAccessCode);
  if (!cleanEmail || !isValidEmailAddress(cleanEmail)) {
    return { uid: null, error: 'Informe um e-mail válido para criar o acesso do estudante.' };
  }
  if (!password || password.length < 6) {
    return { uid: null, error: 'A senha do aluno deve conter no mínimo 6 caracteres.' };
  }
  try {
    await setPersistence(secondaryAuth, inMemoryPersistence);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, password);
    const createdUid = cred.user.uid;
    return { uid: createdUid, authEmail: cleanEmail };
  } catch (err: unknown) {
    return {
      uid: null,
      error: translateFirebaseError(
        err,
        'Não foi possível criar o acesso do estudante no Firebase Authentication.'
      ),
    };
  } finally {
    try {
      await signOut(secondaryAuth);
    } catch {
      // ignora erro ao limpar instância isolada
    }
  }
}

const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function sanitizeSegment(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'item';
}

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'arquivo';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = typeof reader.result === 'string' ? reader.result : '';
      if (!value.startsWith('data:image/') && !value.startsWith('data:application/pdf')) {
        reject(new Error('Conteúdo de arquivo inválido.'));
        return;
      }
      resolve(value);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Faz upload de foto de redação manuscrita ou arquivo de correção para o Firebase Storage
 * em `essays/{studentId}/{essayId}/...`. Quando Firebase não está configurado no ambiente local,
 * gera Data URL localmente para manter o preview 100% funcional.
 */
export async function uploadEssayAsset(
  studentId: string,
  essayId: string,
  file: File,
  kind: 'sheet' | 'correction'
): Promise<{ url: string; storagePath?: string; error?: string }> {
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type)) {
    return { url: '', error: 'Formato não suportado. Envie PNG, JPG, WEBP ou PDF.' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { url: '', error: 'Arquivo excede o limite de 5 MB.' };
  }

  if (!isFirebaseConfigured || !storage) {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      return { url: dataUrl };
    } catch {
      return { url: '', error: 'Não foi possível processar o arquivo localmente.' };
    }
  }

  try {
    const safeStudent = sanitizeSegment(studentId);
    const safeEssay = sanitizeSegment(essayId);
    const safeFile = sanitizeFileName(file.name);
    const storagePath = `essays/${safeStudent}/${safeEssay}/${kind}_${Date.now()}_${safeFile}`;
    const fileRef = ref(storage, storagePath);
    await uploadBytes(fileRef, file, { contentType: file.type });
    const downloadUrl = await getDownloadURL(fileRef);
    return { url: downloadUrl, storagePath };
  } catch {
    return {
      url: '',
      error: 'Falha ao enviar arquivo ao Firebase Storage. Verifique as permissões e tente novamente.',
    };
  }
}

/**
 * Remove um arquivo salvo no Firebase Storage, se aplicável.
 */
export async function deleteEssayAsset(storagePath?: string): Promise<void> {
  if (!isFirebaseConfigured || !storage || !storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Arquivo já removido ou inexistente
  }
}

/**
 * Remove chaves undefined antes de gravar no Firestore (Firestore rejeita valores undefined).
 */
function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Salva/atualiza um documento no Cloud Firestore espelhando o campo `published`
 * quando aplicável para conformidade estrita com `firestore.rules`.
 */
export async function upsertFirestoreDoc(
  collectionName: FirestoreCollectionName,
  docId: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (!isFirebaseConfigured || !db || !docId) return;
  try {
    const clean = stripUndefined(payload);
    await setDoc(doc(db, collectionName, docId), clean, { merge: true });
  } catch (err) {
    console.error(`[Firestore] Falha ao gravar em ${collectionName}/${docId}:`, err);
  }
}

/**
 * Grava documento no Cloud Firestore propagando o erro real traduzido
 * (usado em operações críticas como cadastro/edição de alunos para nunca mascarar falhas).
 */
export async function upsertFirestoreDocStrict(
  collectionName: FirestoreCollectionName | 'student_private_notes',
  docId: string,
  payload: Record<string, unknown>
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isFirebaseConfigured || !db || !docId) {
    return { ok: false, error: 'Cloud Firestore não inicializado.' };
  }
  try {
    const clean = stripUndefined(payload);
    await setDoc(doc(db, collectionName, docId), clean, { merge: true });
    return { ok: true };
  } catch (err) {
    console.error(`[Firestore] Falha crítica ao gravar em ${collectionName}/${docId}:`, err);
    return {
      ok: false,
      error: translateFirebaseError(
        err,
        `Falha ao salvar dados em ${collectionName} no Cloud Firestore.`
      ),
    };
  }
}

export async function removeFirestoreDoc(
  collectionName: FirestoreCollectionName,
  docId: string
): Promise<void> {
  if (!isFirebaseConfigured || !db || !docId) return;
  try {
    await deleteDoc(doc(db, collectionName, docId));
  } catch (err) {
    console.error(`[Firestore] Falha ao excluir ${collectionName}/${docId}:`, err);
  }
}

interface SubcollectionEssayImageDoc {
  id: string;
  label: string;
  dataUrl: string;
  storagePath?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  mimeType?: string;
  order: number;
  studentId: string;
  published: boolean;
}

/**
 * Salva uma redação no Cloud Firestore garantindo que nenhum documento ultrapasse 1 MB:
 * - Até 2 fotos (dentro do limite seguro): salva inline no documento `essays/{essayId}`.
 * - Mais de 2 fotos (ou volume combinado acima de 820 KB): salva cada imagem em um documento
 *   próprio na subcoleção `essays/{essayId}/images/{imageId}` e mantém o documento principal leve.
 */
export async function saveEssayWithImagesToFirestore(
  essay: Essay
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isFirebaseConfigured || !db || !essay.id) {
    return { ok: true };
  }

  try {
    const published = Boolean(essay.isPublished);
    const useSubcollection = shouldUseSubcollectionForEssayImages(
      essay.essayImages,
      essay.correctionFileUrl
    );
    const imagesColRef = collection(db, FIRESTORE_COLLECTIONS.essays, essay.id, 'images');

    if (useSubcollection) {
      const existingSnap = await getDocs(imagesColRef);
      const nextIds = new Set(essay.essayImages.map((img) => img.id));

      await Promise.all([
        ...essay.essayImages.map((img, index) => {
          const imgPayload = stripUndefined({
            id: img.id,
            label: img.label,
            dataUrl: img.dataUrl,
            storagePath: img.storagePath,
            sizeBytes: img.sizeBytes,
            width: img.width,
            height: img.height,
            mimeType: img.mimeType,
            order: index,
            studentId: essay.studentId,
            published,
          });
          return setDoc(doc(imagesColRef, img.id), imgPayload);
        }),
        ...existingSnap.docs
          .filter((d) => !nextIds.has(d.id))
          .map((d) => deleteDoc(d.ref)),
      ]);

      const mainDocPayload = stripUndefined({
        ...essay,
        essayImages: [],
        imagesInSubcollection: true,
        published,
      });
      await setDoc(doc(db, FIRESTORE_COLLECTIONS.essays, essay.id), mainDocPayload, {
        merge: true,
      });
    } else {
      const sanitizedImages = essay.essayImages.map((img) =>
        stripUndefined(img as unknown as Record<string, unknown>)
      );
      const mainDocPayload = stripUndefined({
        ...essay,
        essayImages: sanitizedImages,
        imagesInSubcollection: false,
        published,
      });
      await setDoc(doc(db, FIRESTORE_COLLECTIONS.essays, essay.id), mainDocPayload, {
        merge: true,
      });

      // Remove eventuais documentos antigos na subcoleção caso a redação tenha voltado para <= 2 fotos
      try {
        const staleSnap = await getDocs(imagesColRef);
        if (!staleSnap.empty) {
          await Promise.all(staleSnap.docs.map((d) => deleteDoc(d.ref)));
        }
      } catch {
        // Sem subcoleção anterior
      }
    }
    return { ok: true };
  } catch (err) {
    console.error(`[Firestore] Falha ao salvar redação ${essay.id} com imagens:`, err);
    return {
      ok: false,
      error: translateFirebaseError(err, 'Falha ao salvar a redação no Cloud Firestore.'),
    };
  }
}

/**
 * Sincroniza o status `published` na subcoleção `essays/{essayId}/images` ao publicar/ocultar.
 */
export async function syncEssayImagesPublishState(
  essayId: string,
  published: boolean
): Promise<void> {
  if (!isFirebaseConfigured || !db || !essayId) return;
  try {
    const imagesColRef = collection(db, FIRESTORE_COLLECTIONS.essays, essayId, 'images');
    const snap = await getDocs(imagesColRef);
    if (snap.empty) return;
    await Promise.all(
      snap.docs.map((d) => setDoc(d.ref, { published }, { merge: true }))
    );
  } catch (err) {
    console.error(`[Firestore] Falha ao sincronizar publicação das fotos de ${essayId}:`, err);
  }
}

/**
 * Remove a redação e todos os documentos da subcoleção `essays/{essayId}/images`.
 */
export async function deleteEssayWithImagesFromFirestore(essayId: string): Promise<void> {
  if (!isFirebaseConfigured || !db || !essayId) return;
  try {
    const imagesColRef = collection(db, FIRESTORE_COLLECTIONS.essays, essayId, 'images');
    try {
      const snap = await getDocs(imagesColRef);
      if (!snap.empty) {
        await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
      }
    } catch {
      // Sem documentos na subcoleção
    }
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.essays, essayId));
  } catch (err) {
    console.error(`[Firestore] Falha ao excluir redação ${essayId}:`, err);
  }
}

/**
 * Reidrata transparentemente fotos armazenadas na subcoleção `essays/{essayId}/images`
 * quando uma redação possui mais de 2 fotos.
 */
async function hydrateEssayImagesFromSubcollections(
  essays: Essay[],
  role: 'admin' | 'student',
  studentUid?: string
): Promise<Essay[]> {
  if (!db || essays.length === 0) return essays;
  const firestore = db;

  return Promise.all(
    essays.map(async (essay) => {
      if (!essay.imagesInSubcollection) {
        return {
          ...essay,
          essayImages: Array.isArray(essay.essayImages) ? essay.essayImages : [],
        };
      }
      try {
        const imagesColRef = collection(firestore, FIRESTORE_COLLECTIONS.essays, essay.id, 'images');
        const q =
          role === 'student' && studentUid
            ? query(
                imagesColRef,
                where('studentId', '==', studentUid),
                where('published', '==', true)
              )
            : imagesColRef;
        const snap = await getDocs(q);
        const hydrated = snap.docs
          .map((d) => ({ ...(d.data() as SubcollectionEssayImageDoc), id: d.id }))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
          .map((docData) => ({
            id: docData.id,
            label: docData.label,
            dataUrl: docData.dataUrl,
            storagePath: docData.storagePath,
            sizeBytes: docData.sizeBytes,
            width: docData.width,
            height: docData.height,
            mimeType: docData.mimeType,
          }));

        return {
          ...essay,
          essayImages: hydrated,
        };
      } catch (err) {
        console.error(`[Firestore] Falha ao carregar subcoleção de fotos de ${essay.id}:`, err);
        return {
          ...essay,
          essayImages: Array.isArray(essay.essayImages) ? essay.essayImages : [],
        };
      }
    })
  );
}

async function fetchCollectionDocs<T>(
  collectionName: FirestoreCollectionName,
  studentScopeUid?: string,
  requirePublished?: boolean
): Promise<T[]> {
  if (!db) return [];
  const colRef = collection(db, collectionName);
  const constraints = [];
  if (studentScopeUid) {
    constraints.push(where('studentId', '==', studentScopeUid));
  }
  if (requirePublished) {
    constraints.push(where('published', '==', true));
  }
  const q = constraints.length > 0 ? query(colRef, ...constraints) : colRef;
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as T);
}

/**
 * Carrega os dados do Cloud Firestore respeitando rigorosamente o perfil autenticado:
 * - Admin (Prof. Felipe Henry): lê todas as coleções completas.
 * - Estudante: consulta apenas seus próprios documentos com `published == true`.
 */
export async function loadPortalStateFromFirestore(
  role: 'admin' | 'student',
  studentUid?: string,
  fallbackState?: PortalState
): Promise<Partial<PortalState> | null> {
  if (!isFirebaseConfigured || !db) return null;

  try {
    if (role === 'admin') {
      const [
        students,
        subjects,
        assessments,
        essays,
        questions,
        attendance,
        readings,
        activities,
        behaviors,
        comments,
        mastery,
        difficulties,
        goals,
        schedules,
        bulletins,
        achievements,
        notices,
        alerts,
        auditLogs,
        settingsSnap,
      ] = await Promise.all([
        fetchCollectionDocs<PortalState['students'][number]>(FIRESTORE_COLLECTIONS.students),
        fetchCollectionDocs<PortalState['subjects'][number]>(FIRESTORE_COLLECTIONS.disciplines),
        fetchCollectionDocs<PortalState['assessments'][number]>(FIRESTORE_COLLECTIONS.assessments),
        fetchCollectionDocs<PortalState['essays'][number]>(FIRESTORE_COLLECTIONS.essays),
        fetchCollectionDocs<PortalState['questions'][number]>(FIRESTORE_COLLECTIONS.questions),
        fetchCollectionDocs<PortalState['attendance'][number]>(FIRESTORE_COLLECTIONS.attendance),
        fetchCollectionDocs<PortalState['readings'][number]>(FIRESTORE_COLLECTIONS.readings),
        fetchCollectionDocs<PortalState['activities'][number]>(FIRESTORE_COLLECTIONS.activities),
        fetchCollectionDocs<PortalState['behaviors'][number]>(FIRESTORE_COLLECTIONS.behavior),
        fetchCollectionDocs<PortalState['comments'][number]>(FIRESTORE_COLLECTIONS.comments),
        fetchCollectionDocs<PortalState['mastery'][number]>(FIRESTORE_COLLECTIONS.mastery),
        fetchCollectionDocs<PortalState['difficulties'][number]>(FIRESTORE_COLLECTIONS.difficulties),
        fetchCollectionDocs<PortalState['goals'][number]>(FIRESTORE_COLLECTIONS.goals),
        fetchCollectionDocs<PortalState['schedules'][number]>(FIRESTORE_COLLECTIONS.schedules),
        fetchCollectionDocs<PortalState['bulletins'][number]>(FIRESTORE_COLLECTIONS.bulletins),
        fetchCollectionDocs<PortalState['achievements'][number]>(FIRESTORE_COLLECTIONS.achievements),
        fetchCollectionDocs<PortalState['notices'][number]>(FIRESTORE_COLLECTIONS.notices),
        fetchCollectionDocs<PortalState['alerts'][number]>(FIRESTORE_COLLECTIONS.alerts),
        fetchCollectionDocs<PortalState['auditLogs'][number]>(FIRESTORE_COLLECTIONS.auditLogs),
        getDoc(doc(db, FIRESTORE_COLLECTIONS.settings, 'global')),
      ]);

      const normalizedStudents = students.map((raw) => {
        const rec = raw as PortalState['students'][number] & { email?: string };
        return {
          ...rec,
          loginEmail: normalizeEmail(rec.loginEmail || rec.email || ''),
          authUid: rec.authUid || rec.id,
        };
      });

      const hydratedEssays = await hydrateEssayImagesFromSubcollections(essays, 'admin');

      return {
        students: normalizedStudents,
        subjects: subjects.length > 0 ? subjects : fallbackState?.subjects,
        assessments,
        essays: hydratedEssays,
        questions,
        attendance,
        readings,
        activities,
        behaviors,
        comments,
        mastery,
        difficulties,
        goals,
        schedules,
        bulletins,
        achievements,
        notices,
        alerts,
        auditLogs,
        settings: settingsSnap.exists()
          ? ({ ...(fallbackState?.settings ?? {}), ...settingsSnap.data() } as PortalState['settings'])
          : fallbackState?.settings,
      };
    }

    if (!studentUid) return null;

    const studentDocSnap = await getDoc(doc(db, FIRESTORE_COLLECTIONS.students, studentUid));
    const students = studentDocSnap.exists()
      ? [
          (() => {
            const raw = studentDocSnap.data() as PortalState['students'][number] & { email?: string };
            return {
              ...raw,
              id: studentDocSnap.id,
              loginEmail: normalizeEmail(raw.loginEmail || raw.email || ''),
              authUid: raw.authUid || studentDocSnap.id,
            };
          })(),
        ]
      : [];

    const [
      subjects,
      assessments,
      essays,
      questions,
      attendance,
      readings,
      activities,
      behaviors,
      comments,
      mastery,
      difficulties,
      goals,
      schedules,
      bulletins,
      achievements,
      studentNotices,
      globalNotices,
      settingsSnap,
    ] = await Promise.all([
      fetchCollectionDocs<PortalState['subjects'][number]>(FIRESTORE_COLLECTIONS.disciplines),
      fetchCollectionDocs<PortalState['assessments'][number]>(
        FIRESTORE_COLLECTIONS.assessments,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['essays'][number]>(
        FIRESTORE_COLLECTIONS.essays,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['questions'][number]>(
        FIRESTORE_COLLECTIONS.questions,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['attendance'][number]>(
        FIRESTORE_COLLECTIONS.attendance,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['readings'][number]>(
        FIRESTORE_COLLECTIONS.readings,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['activities'][number]>(
        FIRESTORE_COLLECTIONS.activities,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['behaviors'][number]>(
        FIRESTORE_COLLECTIONS.behavior,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['comments'][number]>(
        FIRESTORE_COLLECTIONS.comments,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['mastery'][number]>(
        FIRESTORE_COLLECTIONS.mastery,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['difficulties'][number]>(
        FIRESTORE_COLLECTIONS.difficulties,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['goals'][number]>(
        FIRESTORE_COLLECTIONS.goals,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['schedules'][number]>(
        FIRESTORE_COLLECTIONS.schedules,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['bulletins'][number]>(
        FIRESTORE_COLLECTIONS.bulletins,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['achievements'][number]>(
        FIRESTORE_COLLECTIONS.achievements,
        studentUid,
        true
      ),
      fetchCollectionDocs<PortalState['notices'][number]>(
        FIRESTORE_COLLECTIONS.notices,
        studentUid,
        true
      ),
      getDocs(
        query(
          collection(db, FIRESTORE_COLLECTIONS.notices),
          where('studentId', '==', null),
          where('published', '==', true)
        )
      ).then((snap) =>
        snap.docs.map(
          (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as PortalState['notices'][number]
        )
      ),
      getDoc(doc(db, FIRESTORE_COLLECTIONS.settings, 'global')),
    ]);

    const noticesMap = new Map<string, PortalState['notices'][number]>();
    for (const n of [...studentNotices, ...globalNotices]) {
      noticesMap.set(n.id, n);
    }

    const hydratedEssays = await hydrateEssayImagesFromSubcollections(
      essays,
      'student',
      studentUid
    );

    return {
      students,
      subjects: subjects.length > 0 ? subjects : fallbackState?.subjects,
      assessments,
      essays: hydratedEssays,
      questions,
      attendance,
      readings,
      activities,
      behaviors,
      comments,
      mastery,
      difficulties,
      goals,
      schedules,
      bulletins,
      achievements,
      notices: Array.from(noticesMap.values()),
      alerts: [],
      auditLogs: [],
      settings: settingsSnap.exists()
        ? ({ ...(fallbackState?.settings ?? {}), ...settingsSnap.data() } as PortalState['settings'])
        : fallbackState?.settings,
    };
  } catch (err) {
    console.error('[Firestore] Erro ao carregar dados do portal:', err);
    return null;
  }
}

/**
 * Chama a rota serverless unificada `/api/delete-student` na Vercel para atualizar
 * e-mail/senha do aluno no Firebase Authentication (ou criar a conta caso ainda não exista).
 */
export async function callUpsertStudentCredentialsApi(params: {
  studentId: string;
  authUid?: string;
  email: string;
  previousEmail?: string;
  password?: string;
  displayName?: string;
  disabled?: boolean;
}): Promise<{ ok: boolean; uid?: string; email?: string; created?: boolean; error?: string }> {
  if (!isFirebaseConfigured || !auth?.currentUser) {
    return {
      ok: false,
      error: 'Sessão administrativa do Firebase não autenticada. Faça login novamente.',
    };
  }
  try {
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/delete-student', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        action: 'upsert-credentials',
        studentId: params.studentId,
        authUid: params.authUid,
        email: normalizeEmail(params.email),
        previousEmail: params.previousEmail ? normalizeEmail(params.previousEmail) : undefined,
        password: params.password?.trim() || undefined,
        displayName: params.displayName?.trim() || undefined,
        disabled: params.disabled,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      uid?: string;
      email?: string;
      created?: boolean;
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        error:
          payload.error ||
          'Falha ao sincronizar credenciais do estudante no Firebase Authentication.',
      };
    }
    return {
      ok: true,
      uid: payload.uid,
      email: payload.email,
      created: payload.created,
    };
  } catch {
    return {
      ok: false,
      error: 'Erro de rede ao comunicar com /api/delete-student na Vercel.',
    };
  }
}

/**
 * Chama a rota serverless `/api/delete-student` na Vercel para excluir com segurança
 * a conta no Firebase Authentication (se existir) e todos os documentos relacionados no Firestore.
 */
export async function callDeleteStudentApi(params: {
  studentId: string;
  authUid?: string;
  email?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !auth?.currentUser) {
    return {
      ok: false,
      error: 'Sessão administrativa do Firebase não autenticada. Faça login novamente.',
    };
  }
  try {
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/delete-student', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        action: 'delete',
        studentId: params.studentId,
        authUid: params.authUid,
        email: params.email ? normalizeEmail(params.email) : undefined,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      return { ok: false, error: payload.error || 'Falha ao excluir estudante no servidor.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Erro de rede ao comunicar com /api/delete-student na Vercel.' };
  }
}
