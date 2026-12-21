import { createHash, createSign } from 'node:crypto';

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
  disabled?: boolean;
}

export type QuestionBankArea = 'Linguagens' | 'Humanas' | 'Natureza' | 'Matemática';
export type QuestionBankDifficulty = 'Fácil' | 'Média' | 'Difícil';
export type QuestionOptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface NormalizedQuestionItem {
  id: string;
  source: 'enem_oficial' | 'ia_enem';
  examYear?: number;
  area: QuestionBankArea;
  subject: string;
  topic: string;
  difficulty: QuestionBankDifficulty;
  contextText: string;
  files: string[];
  statement: string;
  options: Array<{
    letter: QuestionOptionLetter;
    text: string;
    file?: string | null;
  }>;
  correctOption: QuestionOptionLetter;
  explanation: string;
  fingerprint: string;
  createdAt: string;
  createdBy: string;
}

export interface EnemDevRawQuestion {
  title?: string;
  index?: number;
  discipline?: string;
  language?: string | null;
  year?: number;
  context?: string | null;
  files?: unknown[];
  correctAlternative?: string;
  alternativesIntroduction?: string | null;
  alternatives?: Array<{
    letter?: string;
    text?: string | null;
    file?: string | null;
    isCorrect?: boolean;
  }>;
}

export interface EnemDevApiResponse {
  metadata?: {
    limit?: number;
    offset?: number;
    total?: number;
    hasMore?: boolean;
  };
  questions?: EnemDevRawQuestion[];
}

const GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const OAUTH_SCOPES = 'https://www.googleapis.com/auth/identitytoolkit';
const SAFE_PROJECT_ID_REGEX = /^[a-z0-9-]{4,64}$/;
const GEMINI_MODEL_FALLBACK_ORDER = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash',
] as const;
const GEMINI_FETCH_TIMEOUT_MS = 20_000;
const VALID_AREAS = new Set<QuestionBankArea>(['Linguagens', 'Humanas', 'Natureza', 'Matemática']);
const VALID_DIFFICULTIES = new Set<QuestionBankDifficulty>(['Fácil', 'Média', 'Difícil']);
const VALID_LETTERS: QuestionOptionLetter[] = ['A', 'B', 'C', 'D', 'E'];
const VALID_LETTER_SET = new Set<string>(VALID_LETTERS);
const MIN_ENEM_YEAR = 2009;
const MAX_ENEM_YEAR = 2023;
const MAX_EXISTING_SUMMARIES = 25;

/**
 * Normaliza o enunciado (minúsculas, sem acentos, sem pontuação e sem espaços extras)
 * para gerar assinatura SHA-256 determinística anti-duplicação.
 */
export function normalizeStatement(statement: string): string {
  return statement
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Gera hash SHA-256 (primeiros 24 caracteres hexadecimais) do enunciado normalizado.
 */
export function computeStatementFingerprint(statement: string): string {
  const normalized = normalizeStatement(statement);
  return createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 24);
}

/**
 * Remove padrões que possam parecer PII (e-mail, CPF, telefone) de resumos enviados ao Gemini.
 */
export function sanitizeSummaryForAi(raw: string): string {
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 160);
}

export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function mapEnemDevDisciplineToArea(discipline?: string): QuestionBankArea {
  const d = (discipline || '').toLowerCase().trim();
  if (d.includes('mat')) return 'Matemática';
  if (d.includes('nat')) return 'Natureza';
  if (d.includes('hum')) return 'Humanas';
  return 'Linguagens';
}

function inferSubjectFromEnemDev(discipline?: string, language?: string | null): string {
  const area = mapEnemDevDisciplineToArea(discipline);
  if (area === 'Linguagens') {
    const lang = (language || '').toLowerCase().trim();
    if (lang === 'ingles') return 'Inglês';
    if (lang === 'espanhol') return 'Espanhol';
    return 'Língua Portuguesa';
  }
  if (area === 'Humanas') return 'Ciências Humanas';
  if (area === 'Natureza') return 'Ciências da Natureza';
  return 'Matemática';
}

function extractMarkdownImageUrls(text: string): { cleanText: string; imageUrls: string[] } {
  const imageUrls: string[] = [];
  const cleanText = text
    .replace(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/g, (_match, url: string) => {
      const safe = sanitizeHttpUrl(url);
      if (safe) imageUrls.push(safe);
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { cleanText, imageUrls };
}

/**
 * Normaliza uma questão retornada por `https://api.enem.dev/v1/exams/{year}/questions`
 * para o formato canônico do `question_bank`.
 */
export function normalizeEnemDevQuestion(
  raw: EnemDevRawQuestion,
  fallbackYear: number,
  nowIso: string = new Date().toISOString()
): NormalizedQuestionItem | null {
  const year = typeof raw.year === 'number' && Number.isInteger(raw.year) ? raw.year : fallbackYear;
  const index = typeof raw.index === 'number' && Number.isInteger(raw.index) ? raw.index : null;
  if (!index || index < 1) return null;

  const language = typeof raw.language === 'string' ? raw.language.toLowerCase().trim() : '';
  // Q1–Q5 do ENEM possuem versão Inglês e Espanhol com mesmo número; o sufixo `-es` mantém determinismo sem sobrescrever.
  const docId =
    language === 'espanhol' ? `enem-${year}-${index}-es` : `enem-${year}-${index}`;

  const rawContext = typeof raw.context === 'string' ? raw.context : '';
  const { cleanText: contextText, imageUrls: markdownImages } = extractMarkdownImageUrls(rawContext);

  const filesSet = new Set<string>();
  if (Array.isArray(raw.files)) {
    for (const f of raw.files) {
      const safe = sanitizeHttpUrl(f);
      if (safe) filesSet.add(safe);
    }
  }
  for (const img of markdownImages) {
    filesSet.add(img);
  }

  const rawOptions = Array.isArray(raw.alternatives) ? raw.alternatives : [];
  const optionsByLetter = new Map<
    QuestionOptionLetter,
    { letter: QuestionOptionLetter; text: string; file?: string | null }
  >();
  let inferredCorrect: QuestionOptionLetter | null = null;

  for (const alt of rawOptions) {
    const letter = typeof alt.letter === 'string' ? alt.letter.trim().toUpperCase() : '';
    if (!VALID_LETTER_SET.has(letter)) continue;
    const typedLetter = letter as QuestionOptionLetter;
    const altFile = sanitizeHttpUrl(alt.file);
    const altText = typeof alt.text === 'string' ? alt.text.trim() : '';
    optionsByLetter.set(typedLetter, {
      letter: typedLetter,
      text: altText || (altFile ? 'Alternativa com imagem ilustrativa' : `Alternativa ${typedLetter}`),
      ...(altFile ? { file: altFile } : {}),
    });
    if (alt.isCorrect) inferredCorrect = typedLetter;
  }

  const options = VALID_LETTERS.map((letter) => {
    const existing = optionsByLetter.get(letter);
    return existing ?? { letter, text: `Alternativa ${letter}` };
  });

  const rawCorrect =
    typeof raw.correctAlternative === 'string'
      ? raw.correctAlternative.trim().toUpperCase()
      : '';
  const correctOption: QuestionOptionLetter = VALID_LETTER_SET.has(rawCorrect)
    ? (rawCorrect as QuestionOptionLetter)
    : inferredCorrect ?? 'A';

  const intro =
    typeof raw.alternativesIntroduction === 'string'
      ? raw.alternativesIntroduction.trim()
      : '';
  const fallbackStatement =
    intro ||
    (contextText ? 'Com base no texto e nas informações apresentadas, assinale a alternativa correta:' : `Questão ${index} — ENEM ${year}`);

  const area = mapEnemDevDisciplineToArea(raw.discipline);
  const subject = inferSubjectFromEnemDev(raw.discipline, raw.language);
  const topic =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, 140)
      : `ENEM ${year} — Questão ${index}`;

  return {
    id: docId,
    source: 'enem_oficial',
    examYear: year,
    area,
    subject,
    topic,
    difficulty: 'Média',
    contextText: contextText.slice(0, 8000),
    files: Array.from(filesSet).slice(0, 10),
    statement: fallbackStatement.slice(0, 4000),
    options,
    correctOption,
    explanation: `Gabarito oficial INEP / ENEM ${year}: alternativa ${correctOption}.`,
    fingerprint: docId,
    createdAt: nowIso,
    createdBy: 'enem_oficial',
  };
}

/**
 * Monta o prompt de geração ENEM para o Gemini enviando APENAS parâmetros pedagógicos
 * (área, disciplina, assunto, dificuldade, quantidade e até 25 resumos existentes).
 * NUNCA inclui nome, e-mail ou qualquer dado pessoal de alunos.
 */
export function buildGeminiEnemPrompt(params: {
  area: QuestionBankArea;
  subject: string;
  topic: string;
  difficulty: QuestionBankDifficulty;
  quantity: number;
  existingSummaries: string[];
}): string {
  const summaries = params.existingSummaries
    .map((s) => sanitizeSummaryForAi(s))
    .filter(Boolean)
    .slice(0, MAX_EXISTING_SUMMARIES);

  const exclusionBlock =
    summaries.length > 0
      ? `\n\nQUESTÕES JÁ EXISTENTES NO BANCO (PROIBIDO repetir, copiar ou parafrasear qualquer contexto, situação-problema ou enunciado abaixo):\n${summaries
          .map((s, idx) => `${idx + 1}. ${s}`)
          .join('\n')}`
      : '';

  return `Você é um elaborador especialista em itens no padrão oficial do ENEM (INEP/TRI) para ensino médio pré-vestibular.

Crie exatamente ${params.quantity} questão(ões) 100% INÉDITAS em português do Brasil com os seguintes parâmetros pedagógicos:
- Área de Conhecimento: ${params.area}
- Disciplina: ${params.subject}
- Assunto específico: ${params.topic}
- Nível de dificuldade: ${params.difficulty}

REGRAS OBRIGATÓRIAS DE QUALIDADE ENEM:
1. Cada questão deve ter:
   - "contextText": texto-base rico, autêntico e contextualizado (situação-problema realista, recorte jornalístico/científico/histórico/literário ou dados coerentes, sem inventar imagens ausentes).
   - "statement": comando claro e objetivo que conecta o texto-base às alternativas.
   - "options": exatamente 5 alternativas distintas com letras "A", "B", "C", "D" e "E", com distratores plausíveis e apenas 1 alternativa inequivocamente correta.
   - "correctOption": letra da alternativa correta ("A", "B", "C", "D" ou "E").
   - "explanation": resolução comentada passo a passo explicando por que a alternativa correta resolve o problema e por que os principais distratores estão incorretos.
   - "topic": subtema específico trabalhado na questão.
2. As ${params.quantity} questões devem abordar cenários, abordagens e dados completamente diferentes entre si.
3. Retorne SOMENTE JSON válido seguindo exatamente o schema solicitado.${exclusionBlock}`;
}

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          topic: { type: 'STRING' },
          contextText: { type: 'STRING' },
          statement: { type: 'STRING' },
          options: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                letter: { type: 'STRING', enum: ['A', 'B', 'C', 'D', 'E'] },
                text: { type: 'STRING' },
              },
              required: ['letter', 'text'],
            },
          },
          correctOption: { type: 'STRING', enum: ['A', 'B', 'C', 'D', 'E'] },
          explanation: { type: 'STRING' },
        },
        required: ['topic', 'contextText', 'statement', 'options', 'correctOption', 'explanation'],
      },
    },
  },
  required: ['questions'],
};

function normalizePrivateKey(raw: string): string {
  let key = raw.trim();
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n');
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function fetchGoogleIdentityAccessToken(
  clientEmail: string,
  privateKey: string
): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + 3600;
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      sub: clientEmail,
      aud: GOOGLE_TOKEN_URI,
      iat,
      exp,
      scope: OAUTH_SCOPES,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(normalizePrivateKey(privateKey)));
  const assertion = `${signingInput}.${signature}`;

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
    throw new Error('Falha ao autenticar conta de serviço do Firebase para validar o token.');
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Resposta OAuth2 do Google sem access_token.');
  }
  return data.access_token;
}

/**
 * Valida o Bearer token via Firebase Identity Toolkit `accounts:lookup` (SEM firebase-admin),
 * permitindo apenas usuários autenticados e ativos.
 */
async function verifyAuthenticatedBearerToken(
  callerIdToken: string
): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; error: string }> {
  const projectId = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').trim();
  const webApiKey = (process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY || '').trim();

  let lookupRes: Response;

  if (projectId && clientEmail && privateKey && SAFE_PROJECT_ID_REGEX.test(projectId)) {
    const serviceToken = await fetchGoogleIdentityAccessToken(clientEmail, privateKey);
    const lookupUrl = `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`;
    lookupRes = await fetch(lookupUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ idToken: callerIdToken }),
    });
  } else if (webApiKey) {
    const lookupUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`;
    lookupRes = await fetch(lookupUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: callerIdToken }),
    });
  } else {
    return {
      ok: false,
      status: 500,
      error:
        'Configuração do Firebase ausente no servidor para validar autenticação (verifique VITE_FIREBASE_API_KEY ou conta de serviço).',
    };
  }

  if (!lookupRes.ok) {
    return {
      ok: false,
      status: 401,
      error: 'Sessão expirada ou token inválido. Faça login novamente.',
    };
  }

  const data = (await lookupRes.json()) as { users?: IdentityToolkitUser[] };
  const user = data.users?.[0];
  if (!user || !user.localId || user.disabled) {
    return {
      ok: false,
      status: 401,
      error: 'Usuário autenticado não encontrado ou desativado.',
    };
  }

  return {
    ok: true,
    uid: user.localId,
    email: (user.email || '').trim().toLowerCase(),
  };
}

function parseJsonBody(rawBody: unknown): Record<string, unknown> | null {
  if (!rawBody) return null;
  if (typeof rawBody === 'string') {
    try {
      const parsed = JSON.parse(rawBody);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : null;
}

interface RawGeminiGeneratedQuestion {
  topic?: string;
  contextText?: string;
  statement?: string;
  options?: Array<{ letter?: string; text?: string }>;
  correctOption?: string;
  explanation?: string;
}

async function requestGeminiQuestionsWithModel(
  apiKey: string,
  model: string,
  prompt: string
): Promise<{ ok: true; text: string; model: string } | { ok: false; status: number; message: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GEMINI_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'aistudio-build',
      },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: GEMINI_RESPONSE_SCHEMA,
        },
      }),
    });

    if (!res.ok) {
      const rawErr = await res.text().catch(() => '');
      let message = `Erro HTTP ${res.status} na API do Google Gemini.`;
      try {
        const parsed = JSON.parse(rawErr) as { error?: { message?: string; status?: string } };
        if (parsed?.error?.message) {
          message = parsed.error.message;
        } else if (rawErr.trim()) {
          message = rawErr.trim().slice(0, 300);
        }
      } catch {
        if (rawErr.trim()) message = rawErr.trim().slice(0, 300);
      }
      return {
        ok: false,
        status: res.status,
        message,
      };
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();

    if (!text) {
      return { ok: false, status: 502, message: 'Resposta vazia retornada pelo modelo Gemini.' };
    }

    return { ok: true, text, model };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        status: 504,
        message: 'Tempo limite de 20s excedido ao aguardar resposta do Gemini.',
      };
    }
    const detail = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      status: 502,
      message: `Falha de comunicação com o Gemini: ${detail}`,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export function parseAndNormalizeGeminiOutput(
  rawJsonText: string,
  meta: {
    area: QuestionBankArea;
    subject: string;
    topic: string;
    difficulty: QuestionBankDifficulty;
    createdBy: string;
    existingFingerprints?: Set<string>;
  }
): NormalizedQuestionItem[] {
  const cleaned = rawJsonText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('O modelo retornou JSON malformado ao gerar as questões.');
  }

  const rawList: RawGeminiGeneratedQuestion[] = Array.isArray(parsed)
    ? (parsed as RawGeminiGeneratedQuestion[])
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { questions?: unknown }).questions)
      ? ((parsed as { questions: RawGeminiGeneratedQuestion[] }).questions)
      : [];

  const nowIso = new Date().toISOString();
  const seen = new Set<string>(meta.existingFingerprints ? Array.from(meta.existingFingerprints) : []);
  const normalized: NormalizedQuestionItem[] = [];

  for (const item of rawList) {
    const statement = typeof item.statement === 'string' ? item.statement.trim() : '';
    const contextText = typeof item.contextText === 'string' ? item.contextText.trim() : '';
    const explanation = typeof item.explanation === 'string' ? item.explanation.trim() : '';
    if (!statement) continue;

    const fingerprint = computeStatementFingerprint(statement);
    if (!fingerprint || seen.has(fingerprint)) continue;

    const rawOpts = Array.isArray(item.options) ? item.options : [];
    const optMap = new Map<QuestionOptionLetter, { letter: QuestionOptionLetter; text: string }>();
    rawOpts.forEach((opt, idx) => {
      const candidateLetter =
        typeof opt.letter === 'string' ? opt.letter.trim().toUpperCase() : VALID_LETTERS[idx];
      if (!VALID_LETTER_SET.has(candidateLetter)) return;
      const typed = candidateLetter as QuestionOptionLetter;
      const txt = typeof opt.text === 'string' ? opt.text.trim() : '';
      if (txt) optMap.set(typed, { letter: typed, text: txt });
    });

    if (optMap.size < 5) continue;
    const options = VALID_LETTERS.map((l) => optMap.get(l)!);

    const rawCorrect =
      typeof item.correctOption === 'string' ? item.correctOption.trim().toUpperCase() : '';
    if (!VALID_LETTER_SET.has(rawCorrect)) continue;
    const correctOption = rawCorrect as QuestionOptionLetter;

    seen.add(fingerprint);
    normalized.push({
      id: fingerprint,
      source: 'ia_enem',
      area: meta.area,
      subject: meta.subject.slice(0, 80),
      topic: (typeof item.topic === 'string' && item.topic.trim() ? item.topic.trim() : meta.topic).slice(0, 140),
      difficulty: meta.difficulty,
      contextText: contextText.slice(0, 8000),
      files: [],
      statement: statement.slice(0, 4000),
      options,
      correctOption,
      explanation: explanation.slice(0, 5000) || `Alternativa correta: ${correctOption}.`,
      fingerprint,
      createdAt: nowIso,
      createdBy: meta.createdBy,
    });
  }

  return normalized;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse): Promise<void> {
  try {
    if (req.method !== 'POST') {
      res.setHeader?.('Allow', 'POST');
      res.status(405).json({ error: 'Método não permitido. Utilize POST.' });
      return;
    }

    const body = parseJsonBody(req.body);
    if (!body) {
      res.status(400).json({ error: 'Corpo da requisição JSON inválido.' });
      return;
    }

    const mode = typeof body.mode === 'string' ? body.mode.trim() : '';
    if (mode !== 'ia_enem' && mode !== 'enem_oficial') {
      res.status(400).json({ error: 'Modo inválido. Utilize "ia_enem" ou "enem_oficial".' });
      return;
    }

    // Verifica GEMINI_API_KEY imediatamente no início para o modo de geração IA
    const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (mode === 'ia_enem' && !geminiApiKey) {
      res.status(500).json({
        error: 'Chave GEMINI_API_KEY não configurada na Vercel.',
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

    const authCheck = await verifyAuthenticatedBearerToken(bearerMatch[1].trim());
    if (authCheck.ok === false) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    if (mode === 'enem_oficial') {
      const rawYear = Number(body.year ?? 2023);
      const year = Math.trunc(rawYear);
      if (!Number.isInteger(year) || year < MIN_ENEM_YEAR || year > MAX_ENEM_YEAR) {
        res.status(400).json({
          error: `Ano do ENEM inválido. Informe um ano entre ${MIN_ENEM_YEAR} e ${MAX_ENEM_YEAR}.`,
        });
        return;
      }

      const limit = Math.min(50, Math.max(1, Math.trunc(Number(body.limit ?? 50) || 50)));
      const offset = Math.min(250, Math.max(1, Math.trunc(Number(body.offset ?? 1) || 1)));

      const upstreamUrl = `https://api.enem.dev/v1/exams/${year}/questions?limit=${limit}&offset=${offset}`;
      const upstreamRes = await fetch(upstreamUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Plataforma-Excelencia-ENEM-Importer/1.0',
        },
      });

      if (!upstreamRes.ok) {
        res.status(upstreamRes.status === 429 ? 429 : 502).json({
          error:
            upstreamRes.status === 429
              ? 'Limite temporário da API oficial do ENEM atingido. Aguarde alguns segundos e tente novamente.'
              : `Falha ao consultar prova ENEM ${year} na API pública (HTTP ${upstreamRes.status}).`,
        });
        return;
      }

      const upstreamData = (await upstreamRes.json()) as EnemDevApiResponse;
      const rawQuestions = Array.isArray(upstreamData.questions) ? upstreamData.questions : [];
      const nowIso = new Date().toISOString();
      const deduped = new Map<string, NormalizedQuestionItem>();

      for (const rawQ of rawQuestions) {
        const normalized = normalizeEnemDevQuestion(rawQ, year, nowIso);
        if (normalized && !deduped.has(normalized.id)) {
          deduped.set(normalized.id, normalized);
        }
      }

      const questions = Array.from(deduped.values());
      const total =
        typeof upstreamData.metadata?.total === 'number'
          ? upstreamData.metadata.total
          : Math.max(offset + rawQuestions.length - 1, questions.length);
      const hasMore =
        typeof upstreamData.metadata?.hasMore === 'boolean'
          ? upstreamData.metadata.hasMore
          : rawQuestions.length >= limit && offset + rawQuestions.length <= total;
      const nextOffset = offset + limit;

      res.status(200).json({
        ok: true,
        mode: 'enem_oficial',
        year,
        questions,
        metadata: {
          limit,
          offset,
          total,
          hasMore,
          nextOffset,
        },
      });
      return;
    }

    // mode === 'ia_enem'
    const area = typeof body.area === 'string' ? (body.area.trim() as QuestionBankArea) : 'Natureza';
    if (!VALID_AREAS.has(area)) {
      res.status(400).json({
        error: 'Área inválida. Utilize Linguagens, Humanas, Natureza ou Matemática.',
      });
      return;
    }

    const subject =
      typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim().slice(0, 80)
        : area;
    const topic =
      typeof body.topic === 'string' && body.topic.trim()
        ? body.topic.trim().slice(0, 140)
        : `Conteúdos essenciais de ${subject}`;
    const difficulty =
      typeof body.difficulty === 'string' && VALID_DIFFICULTIES.has(body.difficulty.trim() as QuestionBankDifficulty)
        ? (body.difficulty.trim() as QuestionBankDifficulty)
        : 'Média';
    const quantity = Math.min(10, Math.max(1, Math.trunc(Number(body.quantity ?? 3) || 3)));

    const existingSummaries = Array.isArray(body.existingSummaries)
      ? body.existingSummaries
          .filter((item): item is string => typeof item === 'string')
          .slice(0, MAX_EXISTING_SUMMARIES)
      : [];

    const existingFingerprints = new Set<string>(
      Array.isArray(body.existingFingerprints)
        ? body.existingFingerprints.filter((f): f is string => typeof f === 'string')
        : []
    );

    const prompt = buildGeminiEnemPrompt({
      area,
      subject,
      topic,
      difficulty,
      quantity,
      existingSummaries,
    });

    // Tenta primeiro o modelo rápido gemini-3.5-flash-lite e faz fallback apenas em 404/429
    let geminiResult:
      | { ok: true; text: string; model: string }
      | { ok: false; status: number; message: string } = {
      ok: false,
      status: 502,
      message: 'Nenhum modelo Gemini disponível respondeu.',
    };

    for (const model of GEMINI_MODEL_FALLBACK_ORDER) {
      geminiResult = await requestGeminiQuestionsWithModel(geminiApiKey, model, prompt);
      if (geminiResult.ok === true) break;
      if (geminiResult.status !== 404 && geminiResult.status !== 429) {
        break;
      }
    }

    if (geminiResult.ok === false) {
      const responseStatus =
        geminiResult.status === 429 || geminiResult.status === 504
          ? geminiResult.status
          : 502;
      res.status(responseStatus).json({
        error:
          geminiResult.status === 504
            ? 'Tempo limite excedido, tente gerar 2 ou 3 questões por vez.'
            : `Erro na API do Google Gemini (HTTP ${geminiResult.status}): ${geminiResult.message}`,
      });
      return;
    }

    const questions = parseAndNormalizeGeminiOutput(geminiResult.text, {
      area,
      subject,
      topic,
      difficulty,
      createdBy: authCheck.uid,
      existingFingerprints,
    });

    if (questions.length === 0) {
      res.status(502).json({
        error:
          'Nenhuma questão inédita válida pôde ser extraída da resposta do Gemini. Tente novamente com um assunto mais específico.',
      });
      return;
    }

    res.status(200).json({
      ok: true,
      mode: 'ia_enem',
      modelUsed: geminiResult.model,
      questions,
    });
  } catch (err: unknown) {
    console.error('[api/generate-questions] Erro inesperado:', err);
    const detail = err instanceof Error ? err.message : String(err);
    res.status(500).json({
      error: `Erro ao processar a solicitação: ${detail}`,
    });
  }
}
