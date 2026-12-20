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
    throw new Error('Falha ao obter token OAuth2 da conta de serviço Firebase.');
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Resposta OAuth2 sem access_token.');
  }
  return data.access_token;
}

async function verifyCallerIsAdmin(params: {
  projectId: string;
  serviceAccessToken: string;
  callerIdToken: string;
}): Promise<{ ok: true; callerUid: string } | { ok: false; status: number; error: string }> {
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
    return { ok: false, status: 401, error: 'Token de autenticação inválido ou expirado.' };
  }

  const lookupJson = (await lookupRes.json()) as {
    users?: Array<{ localId?: string; email?: string; disabled?: boolean }>;
  };
  const caller = lookupJson.users?.[0];
  if (!caller?.localId || caller.disabled || !isValidDocumentId(caller.localId)) {
    return { ok: false, status: 401, error: 'Usuário autenticado não localizado.' };
  }

  // Validação primária no servidor: o token Bearer deve pertencer ao e-mail oficial do professor administrador
  if (!isAuthorizedAdminEmail(caller.email)) {
    return {
      ok: false,
      status: 403,
      error: 'Apenas o administrador (Prof. Felipe Henry) pode excluir estudantes.',
    };
  }

  // Se houver registro em users/{uid}, garante também que o perfil não foi desativado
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

  return { ok: true, callerUid: caller.localId };
}

async function deleteAuthUser(
  projectId: string,
  serviceAccessToken: string,
  uid: string
): Promise<void> {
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
    const msg = errBody.error?.message ?? '';
    if (!msg.includes('USER_NOT_FOUND')) {
      throw new Error('Falha ao excluir conta do aluno no Firebase Authentication.');
    }
  }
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
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:commit`;
  const chunkSize = 400;
  for (let i = 0; i < docNames.length; i += chunkSize) {
    const chunk = docNames.slice(i, i + chunkSize);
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
        'Variáveis de servidor FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY não configuradas.',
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
  const studentId = body?.studentId;
  if (!isValidDocumentId(studentId)) {
    res.status(400).json({ error: 'Identificador do estudante (studentId) inválido.' });
    return;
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

    if (adminCheck.callerUid === studentId) {
      res.status(400).json({ error: 'Não é permitido excluir a própria conta administrativa.' });
      return;
    }

    // 1. Remove conta no Firebase Authentication (Identity Toolkit REST API)
    await deleteAuthUser(projectId, serviceAccessToken, studentId);

    // 2. Coleta e remove todos os documentos do estudante no Cloud Firestore
    const docBase = `projects/${projectId}/databases/(default)/documents`;
    const directDocs = [
      `${docBase}/students/${studentId}`,
      `${docBase}/users/${studentId}`,
      `${docBase}/student_private_notes/${studentId}`,
    ];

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
      deletedDocumentsCount: allDocNames.length,
    });
  } catch (err) {
    console.error('[api/delete-student] Erro na exclusão:', err);
    res.status(500).json({
      error: 'Não foi possível concluir a exclusão do estudante no Firebase.',
    });
  }
}
