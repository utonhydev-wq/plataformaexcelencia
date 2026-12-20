import { createSign } from 'node:crypto';

interface VercelLikeRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  json: (body: unknown) => void;
  setHeader?: (name: string, value: string) => void;
}

interface IdentityToolkitUser {
  localId?: string;
  email?: string;
  displayName?: string;
  disabled?: boolean;
}

const GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/datastore',
  'https://www.googleapis.com/auth/identitytoolkit',
].join(' ');

const STUDENT_SCOPED_COLLECTIONS = [
  'assessments',
  'essays',
  'questions',
  'attendance',
  'readings',
  'activities',
  'behavior',
  'comments',
  'mastery',
  'difficulties',
  'goals',
  'schedules',
  'bulletins',
  'achievements',
  'alerts',
] as const;

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_PROJECT_ID_REGEX = /^[a-z0-9-]{4,64}$/;
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DEFAULT_ADMIN_EMAIL = 'feliphenry41@gmail.com';

export function getExpectedAdminEmail(): string {
  return (
    process.env.FIREBASE_ADMIN_EMAIL ||
    process.env.VITE_ADMIN_EMAIL ||
    DEFAULT_ADMIN_EMAIL
  )
    .trim()
    .toLowerCase();
}

export function isAuthorizedAdminEmail(
  email: unknown,
  expectedAdminEmail: string = getExpectedAdminEmail()
): boolean {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  const expected = expectedAdminEmail.trim().toLowerCase();
  return normalized.length > 0 && expected.length > 0 && normalized === expected;
}

export function isValidDocumentId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID_REGEX.test(value);
}

export function isValidEmail(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const clean = value.trim().toLowerCase();
  return clean.length >= 5 && clean.length <= 254 && BASIC_EMAIL_REGEX.test(clean);
}

export function normalizePrivateKey(raw: string): string {
  let key = raw.trim();
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n');
}

export function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function translateIdentityToolkitError(
  rawMessage: string,
  fallback: string
): { status: number; message: string } {
  const upper = rawMessage.toUpperCase();
  if (upper.includes('EMAIL_EXISTS')) {
    return {
      status: 409,
      message: 'Este e-mail já está em uso por outra conta no Firebase Authentication.',
    };
  }
  if (upper.includes('INVALID_EMAIL')) {
    return { status: 400, message: 'Formato de e-mail inválido no Firebase Authentication.' };
  }
  if (upper.includes('WEAK_PASSWORD')) {
    return { status: 400, message: 'A senha deve conter no mínimo 6 caracteres.' };
  }
  if (upper.includes('OPERATION_NOT_ALLOWED')) {
    return {
      status: 400,
      message: 'Autenticação por E-mail/Senha não está ativada no projeto Firebase.',
    };
  }
  if (upper.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message:
        'A conta de serviço do Firebase não possui permissão suficiente (verifique o papel Firebase Authentication Admin / Cloud Datastore User).',
    };
  }
  return { status: 500, message: fallback };
}

/**
 * Assina um JWT RS256 para Service Account do Google usando exclusivamente `node:crypto`.
 */
export function createGoogleServiceAccountJwt(params: {
  clientEmail: string;
  privateKey: string;
  scope?: string;
  nowSeconds?: number;
}): string {
  const iat = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const exp = iat + 3600;
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: params.clientEmail,
      sub: params.clientEmail,
      aud: GOOGLE_TOKEN_URI,
      iat,
      exp,
      scope: params.scope ?? OAUTH_SCOPES,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(normalizePrivateKey(params.privateKey)));
  return `${signingInput}.${signature}`;
}

async function fetchGoogleAccessToken(clientEmail: string, privateKey: string): Promise<string> {
  const assertion = createGoogleServiceAccountJwt({ clientEmail, privateKey });
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetch(GOOGLE_TOKEN_URI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error('Falha ao autenticar conta de serviço do Firebase (verifique FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY).');
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Resposta OAuth2 do Google sem access_token.');
  }
  return data.access_token;
}

async function verifyCallerIsAdmin(params: {
  projectId: string;
  serviceAccessToken: string;
  callerIdToken: string;
}): Promise<{ ok: true; callerUid: string; callerEmail: string } | { ok: false; status: number; error: string }> {
  const lookupUrl = `https://identitytoolkit.googleapis.com/v1/projects/${params.projectId}/accounts:lookup`;
  const lookupRes = await fetch(lookupUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.serviceAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ idToken: params.callerIdToken }),
  });

  if (!lookupRes.ok) {
    return { ok: false, status: 401, error: 'Token de autenticação inválido ou expirado. Faça login novamente.' };
  }

  const lookupJson = (await lookupRes.json()) as {
    users?: IdentityToolkitUser[];
  };
  const caller = lookupJson.users?.[0];
  if (!caller?.localId || caller.disabled || !isValidDocumentId(caller.localId)) {
    return { ok: false, status: 401, error: 'Usuário autenticado não localizado ou desativado.' };
  }

  // Validação primária no servidor: apenas o e-mail oficial do professor administrador é aceito
  if (!isAuthorizedAdminEmail(caller.email)) {
    return {
      ok: false,
      status: 403,
      error: 'Apenas o administrador (Prof. Felipe Henry) pode gerenciar contas de estudantes.',
    };
  }

  // Se houver documento users/{uid}, confirma que não foi desativado
  const userDocUrl = `https://firestore.googleapis.com/v1/projects/${params.projectId}/databases/(default)/documents/users/${caller.localId}`;
  const userDocRes = await fetch(userDocUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${params.serviceAccessToken}` },
  });

  if (userDocRes.ok) {
    const userDoc = (await userDocRes.json()) as {
      fields?: {
        isActive?: { booleanValue?: boolean };
      };
    };
    if (userDoc.fields?.isActive?.booleanValue === false) {
      return {
        ok: false,
        status: 403,
        error: 'Perfil administrativo inativo.',
      };
    }
  }

  return {
    ok: true,
    callerUid: caller.localId,
    callerEmail: (caller.email ?? '').trim().toLowerCase(),
  };
}

async function lookupAuthUser(
  projectId: string,
  serviceAccessToken: string,
  criteria: { localId?: string; email?: string }
): Promise<IdentityToolkitUser | null> {
  const payload: Record<string, string[]> = {};
  if (criteria.localId && isValidDocumentId(criteria.localId)) {
    payload.localId = [criteria.localId];
  } else if (criteria.email && isValidEmail(criteria.email)) {
    payload.email = [criteria.email.trim().toLowerCase()];
  } else {
    return null;
  }

  const lookupUrl = `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`;
  const res = await fetch(lookupUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { users?: IdentityToolkitUser[] };
  return data.users?.[0] ?? null;
}

async function fetchStudentFirestoreMeta(
  projectId: string,
  serviceAccessToken: string,
  studentId: string
): Promise<{ authUid?: string; email?: string }> {
  const docUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/students/${studentId}`;
  const res = await fetch(docUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${serviceAccessToken}` },
  });
  if (!res.ok) return {};
  const data = (await res.json()) as {
    fields?: {
      authUid?: { stringValue?: string };
      email?: { stringValue?: string };
      loginEmail?: { stringValue?: string };
    };
  };
  return {
    authUid: data.fields?.authUid?.stringValue,
    email: data.fields?.email?.stringValue ?? data.fields?.loginEmail?.stringValue,
  };
}

async function updateAuthUser(
  projectId: string,
  serviceAccessToken: string,
  params: {
    localId: string;
    email?: string;
    password?: string;
    displayName?: string;
    disableUser?: boolean;
  }
): Promise<{ ok: true; uid: string; email?: string } | { ok: false; status: number; error: string }> {
  const updateUrl = `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`;
  const body: Record<string, unknown> = {
    localId: params.localId,
  };
  if (params.email) body.email = params.email;
  if (params.password) body.password = params.password;
  if (params.displayName) body.displayName = params.displayName;
  if (typeof params.disableUser === 'boolean') body.disableUser = params.disableUser;

  const res = await fetch(updateUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    const translated = translateIdentityToolkitError(
      errBody.error?.message ?? '',
      'Não foi possível atualizar as credenciais do aluno no Firebase Authentication.'
    );
    return { ok: false, status: translated.status, error: translated.message };
  }

  const updated = (await res.json()) as { localId?: string; email?: string };
  return {
    ok: true,
    uid: updated.localId ?? params.localId,
    email: updated.email ?? params.email,
  };
}

async function createAuthUser(
  projectId: string,
  serviceAccessToken: string,
  params: {
    email: string;
    password: string;
    displayName?: string;
    disabled?: boolean;
  }
): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; error: string }> {
  const signUpUrl = `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:signUp`;
  const body: Record<string, unknown> = {
    email: params.email,
    password: params.password,
  };
  if (params.displayName) body.displayName = params.displayName;

  const res = await fetch(signUpUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    const translated = translateIdentityToolkitError(
      errBody.error?.message ?? '',
      'Não foi possível criar a conta do aluno no Firebase Authentication.'
    );
    return { ok: false, status: translated.status, error: translated.message };
  }

  const created = (await res.json()) as { localId?: string; email?: string };
  if (!created.localId) {
    return {
      ok: false,
      status: 500,
      error: 'Firebase Authentication não retornou o UID da conta criada.',
    };
  }

  if (params.disabled === true) {
    await updateAuthUser(projectId, serviceAccessToken, {
      localId: created.localId,
      disableUser: true,
    });
  }

  return {
    ok: true,
    uid: created.localId,
    email: (created.email ?? params.email).toLowerCase(),
  };
}

async function deleteAuthUserIfPresent(
  projectId: string,
  serviceAccessToken: string,
  uid: string
): Promise<{ deleted: boolean }> {
  const deleteUrl = `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:delete`;
  const res = await fetch(deleteUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ localId: uid }),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    const msg = (errBody.error?.message ?? '').toUpperCase();
    if (msg.includes('USER_NOT_FOUND')) {
      return { deleted: false };
    }
    throw new Error(
      translateIdentityToolkitError(
        msg,
        'Falha ao excluir conta do aluno no Firebase Authentication.'
      ).message
    );
  }
  return { deleted: true };
}

async function queryStudentDocumentNames(
  projectId: string,
  serviceAccessToken: string,
  collectionId: string,
  studentId: string
): Promise<string[]> {
  const queryUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`;
  const res = await fetch(queryUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'studentId' },
            op: 'EQUAL',
            value: { stringValue: studentId },
          },
        },
        select: { fields: [] },
      },
    }),
  });

  if (!res.ok) return [];
  const rows = (await res.json()) as Array<{ document?: { name?: string } }>;
  return rows
    .map((r) => r.document?.name)
    .filter((name): name is string => typeof name === 'string' && name.length > 0);
}

async function commitBatchDeletes(
  projectId: string,
  serviceAccessToken: string,
  docNames: string[]
): Promise<void> {
  if (docNames.length === 0) return;
  const uniqueDocNames = Array.from(new Set(docNames));
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:commit`;
  const chunkSize = 400;
  for (let i = 0; i < uniqueDocNames.length; i += chunkSize) {
    const chunk = uniqueDocNames.slice(i, i + chunkSize);
    const res = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: chunk.map((name) => ({ delete: name })),
      }),
    });
    if (!res.ok) {
      throw new Error('Falha ao excluir documentos do aluno no Cloud Firestore.');
    }
  }
}

function parseJsonBody(body: unknown): Record<string, unknown> | null {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function handleUpsertStudentCredentials(params: {
  projectId: string;
  serviceAccessToken: string;
  adminUid: string;
  body: Record<string, unknown>;
  res: VercelLikeResponse;
}): Promise<void> {
  const { projectId, serviceAccessToken, adminUid, body, res } = params;
  const studentId = body.studentId;
  const rawAuthUid = body.authUid;
  const rawEmail = body.email;
  const rawPreviousEmail = body.previousEmail;
  const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 160) : undefined;
  const disableUser = typeof body.disabled === 'boolean' ? body.disabled : undefined;

  if (!isValidDocumentId(studentId)) {
    res.status(400).json({ error: 'Identificador do estudante (studentId) inválido.' });
    return;
  }
  if (!isValidEmail(rawEmail)) {
    res.status(400).json({ error: 'Informe um e-mail válido para o acesso do aluno.' });
    return;
  }

  const cleanEmail = rawEmail.trim().toLowerCase();
  if (isAuthorizedAdminEmail(cleanEmail)) {
    res.status(400).json({
      error: 'Não é permitido atribuir o e-mail do professor administrador a um aluno.',
    });
    return;
  }

  if (rawPassword && (rawPassword.length < 6 || rawPassword.length > 128)) {
    res.status(400).json({ error: 'A senha do aluno deve conter entre 6 e 128 caracteres.' });
    return;
  }

  // Localiza usuário existente no Firebase Authentication (por authUid, studentId, e-mail anterior ou e-mail atual)
  let existingUser: IdentityToolkitUser | null = null;
  if (isValidDocumentId(rawAuthUid)) {
    existingUser = await lookupAuthUser(projectId, serviceAccessToken, { localId: rawAuthUid });
  }
  if (!existingUser) {
    existingUser = await lookupAuthUser(projectId, serviceAccessToken, { localId: studentId });
  }
  if (!existingUser && isValidEmail(rawPreviousEmail)) {
    existingUser = await lookupAuthUser(projectId, serviceAccessToken, {
      email: rawPreviousEmail.trim().toLowerCase(),
    });
  }
  if (!existingUser) {
    existingUser = await lookupAuthUser(projectId, serviceAccessToken, { email: cleanEmail });
  }

  if (existingUser?.localId) {
    if (existingUser.localId === adminUid || isAuthorizedAdminEmail(existingUser.email)) {
      res.status(403).json({ error: 'Não é permitido alterar a conta administrativa por esta rota.' });
      return;
    }

    const updated = await updateAuthUser(projectId, serviceAccessToken, {
      localId: existingUser.localId,
      email: cleanEmail,
      password: rawPassword || undefined,
      displayName,
      disableUser,
    });
    if (updated.ok === false) {
      res.status(updated.status).json({ error: updated.error });
      return;
    }

    res.status(200).json({
      ok: true,
      uid: updated.uid,
      email: cleanEmail,
      created: false,
    });
    return;
  }

  // Aluno ainda não existe no Firebase Authentication: cria conta real agora
  if (!rawPassword || rawPassword.length < 6) {
    res.status(400).json({
      error:
        'Este aluno ainda não possui conta no Firebase Authentication. Informe uma senha com no mínimo 6 caracteres para criar o acesso.',
    });
    return;
  }

  const created = await createAuthUser(projectId, serviceAccessToken, {
    email: cleanEmail,
    password: rawPassword,
    displayName,
    disabled: disableUser,
  });
  if (created.ok === false) {
    res.status(created.status).json({ error: created.error });
    return;
  }

  res.status(200).json({
    ok: true,
    uid: created.uid,
    email: created.email,
    created: true,
  });
}

async function handleDeleteStudent(params: {
  projectId: string;
  serviceAccessToken: string;
  adminUid: string;
  body: Record<string, unknown>;
  res: VercelLikeResponse;
}): Promise<void> {
  const { projectId, serviceAccessToken, adminUid, body, res } = params;
  const studentId = body.studentId;
  const rawAuthUid = body.authUid;
  const rawEmail = body.email;

  if (!isValidDocumentId(studentId)) {
    res.status(400).json({ error: 'Identificador do estudante (studentId) inválido.' });
    return;
  }
  if (adminUid === studentId) {
    res.status(400).json({ error: 'Não é permitido excluir a própria conta administrativa.' });
    return;
  }

  // Busca metadados salvos no Firestore (caso authUid/email não tenham sido enviados no payload)
  const fsMeta = await fetchStudentFirestoreMeta(projectId, serviceAccessToken, studentId);
  const candidateAuthUid = isValidDocumentId(rawAuthUid)
    ? rawAuthUid
    : isValidDocumentId(fsMeta.authUid)
      ? fsMeta.authUid
      : studentId;
  const candidateEmail = isValidEmail(rawEmail)
    ? rawEmail.trim().toLowerCase()
    : isValidEmail(fsMeta.email)
      ? fsMeta.email.trim().toLowerCase()
      : undefined;

  // 1. Localiza e exclui a conta no Firebase Authentication (se existir)
  let targetAuthUser: IdentityToolkitUser | null = null;
  if (candidateAuthUid && candidateAuthUid !== adminUid) {
    targetAuthUser = await lookupAuthUser(projectId, serviceAccessToken, {
      localId: candidateAuthUid,
    });
  }
  if (!targetAuthUser && candidateEmail && !isAuthorizedAdminEmail(candidateEmail)) {
    targetAuthUser = await lookupAuthUser(projectId, serviceAccessToken, {
      email: candidateEmail,
    });
  }

  let deletedAuthAccount = false;
  if (targetAuthUser?.localId) {
    if (
      targetAuthUser.localId === adminUid ||
      isAuthorizedAdminEmail(targetAuthUser.email)
    ) {
      res.status(400).json({ error: 'Não é permitido excluir a conta administrativa.' });
      return;
    }
    const delRes = await deleteAuthUserIfPresent(
      projectId,
      serviceAccessToken,
      targetAuthUser.localId
    );
    deletedAuthAccount = delRes.deleted;
  } else {
    // Tenta exclusão direta apenas para garantir limpeza caso lookup falhe; USER_NOT_FOUND é ignorado
    const delRes = await deleteAuthUserIfPresent(projectId, serviceAccessToken, candidateAuthUid);
    deletedAuthAccount = delRes.deleted;
  }

  // 2. Coleta e remove todos os documentos do estudante no Cloud Firestore
  const docBase = `projects/${projectId}/databases/(default)/documents`;
  const directDocs = [
    `${docBase}/students/${studentId}`,
    `${docBase}/users/${studentId}`,
    `${docBase}/student_private_notes/${studentId}`,
  ];
  if (targetAuthUser?.localId && targetAuthUser.localId !== studentId) {
    directDocs.push(
      `${docBase}/students/${targetAuthUser.localId}`,
      `${docBase}/users/${targetAuthUser.localId}`,
      `${docBase}/student_private_notes/${targetAuthUser.localId}`
    );
  }

  const relatedLists = await Promise.all(
    STUDENT_SCOPED_COLLECTIONS.map((col) =>
      queryStudentDocumentNames(projectId, serviceAccessToken, col, studentId)
    )
  );

  const allDocNames = [...directDocs, ...relatedLists.flat()];
  await commitBatchDeletes(projectId, serviceAccessToken, allDocNames);

  res.status(200).json({
    ok: true,
    deletedStudentId: studentId,
    deletedAuthAccount,
    deletedDocumentsCount: Array.from(new Set(allDocNames)).length,
  });
}

export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse
): Promise<void> {
  if (res.setHeader) {
    res.setHeader('Cache-Control', 'no-store');
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido. Utilize POST.' });
    return;
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID ?? '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL ?? '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY ?? '').trim();

  if (!projectId || !clientEmail || !privateKey || !SAFE_PROJECT_ID_REGEX.test(projectId)) {
    res.status(500).json({
      error:
        'Variáveis de servidor FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY não configuradas na Vercel.',
    });
    return;
  }

  const rawAuthHeader = req.headers.authorization ?? req.headers.Authorization;
  const authHeader = Array.isArray(rawAuthHeader) ? rawAuthHeader[0] : rawAuthHeader;
  const bearerMatch = typeof authHeader === 'string' ? /^Bearer\s+(.+)$/i.exec(authHeader) : null;
  if (!bearerMatch?.[1]) {
    res.status(401).json({ error: 'Cabeçalho Authorization Bearer obrigatório.' });
    return;
  }

  const body = parseJsonBody(req.body);
  if (!body) {
    res.status(400).json({ error: 'Corpo da requisição JSON inválido.' });
    return;
  }

  const action = typeof body.action === 'string' ? body.action.trim() : 'delete';
  if (action !== 'delete' && action !== 'upsert-credentials') {
    res.status(400).json({ error: 'Ação inválida. Utilize "delete" ou "upsert-credentials".' });
    return;
  }

  // Validação antecipada antes de chamar serviços externos
  if (!isValidDocumentId(body.studentId)) {
    res.status(400).json({ error: 'Identificador do estudante (studentId) inválido.' });
    return;
  }

  if (action === 'upsert-credentials') {
    if (!isValidEmail(body.email)) {
      res.status(400).json({ error: 'Informe um e-mail válido para o acesso do aluno.' });
      return;
    }
    const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
    if (rawPassword && (rawPassword.length < 6 || rawPassword.length > 128)) {
      res.status(400).json({ error: 'A senha do aluno deve conter entre 6 e 128 caracteres.' });
      return;
    }
  }

  try {
    const serviceAccessToken = await fetchGoogleAccessToken(clientEmail, privateKey);
    const adminCheck = await verifyCallerIsAdmin({
      projectId,
      serviceAccessToken,
      callerIdToken: bearerMatch[1].trim(),
    });

    if (adminCheck.ok === false) {
      res.status(adminCheck.status).json({ error: adminCheck.error });
      return;
    }

    if (action === 'upsert-credentials') {
      await handleUpsertStudentCredentials({
        projectId,
        serviceAccessToken,
        adminUid: adminCheck.callerUid,
        body,
        res,
      });
      return;
    }

    await handleDeleteStudent({
      projectId,
      serviceAccessToken,
      adminUid: adminCheck.callerUid,
      body,
      res,
    });
  } catch (err) {
    console.error('[api/delete-student] Erro na operação administrativa:', err);
    const detail =
      err instanceof Error && err.message
        ? err.message
        : 'Não foi possível concluir a operação no Firebase.';
    res.status(500).json({ error: detail });
  }
}
