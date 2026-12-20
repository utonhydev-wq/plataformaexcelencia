import { createSign } from 'node:crypto';
import nodemailer from 'nodemailer';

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

export type EmailNotificationType =
  | 'welcome'
  | 'report_published'
  | 'essay_graded'
  | 'notice';

export interface EmailRecipient {
  email: string;
  name?: string;
}

export interface SendEmailPayload {
  type: EmailNotificationType;
  to?: string;
  recipients?: Array<string | EmailRecipient>;
  studentName?: string;
  studentCode?: string;
  loginEmail?: string;
  initialPassword?: string;
  periodLabel?: string;
  essayTheme?: string;
  essayScore?: number | null;
  essayMaxScore?: number | null;
  essayCompetencies?: {
    c1?: number;
    c2?: number;
    c3?: number;
    c4?: number;
    c5?: number;
  };
  noticeTitle?: string;
  noticeMessage?: string;
  noticeType?: string;
  noticePriority?: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const OAUTH_SCOPES = 'https://www.googleapis.com/auth/identitytoolkit';
const DEFAULT_ADMIN_EMAIL = 'feliphenry41@gmail.com';
const SAFE_PROJECT_ID_REGEX = /^[a-z0-9-]{4,64}$/;
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_RECIPIENTS = 100;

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

export function isValidEmail(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const clean = value.trim().toLowerCase();
  return clean.length >= 5 && clean.length <= 254 && BASIC_EMAIL_REGEX.test(clean);
}

export function stripHeaderControlChars(value: string, maxLength = 200): string {
  return value.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, maxLength);
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizePortalUrl(rawUrl?: string, fallbackOrigin?: string): string {
  const candidates = [rawUrl, fallbackOrigin, 'https://plataformaexcelencia.vercel.app'];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'string') continue;
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      // ignora URL inválida e tenta próximo fallback
    }
  }
  return 'https://plataformaexcelencia.vercel.app';
}

export function normalizeRecipients(payload: SendEmailPayload): string[] {
  const rawList: string[] = [];
  if (typeof payload.to === 'string' && payload.to.trim()) {
    rawList.push(payload.to.trim().toLowerCase());
  }
  if (Array.isArray(payload.recipients)) {
    for (const item of payload.recipients) {
      if (typeof item === 'string' && item.trim()) {
        rawList.push(item.trim().toLowerCase());
      } else if (item && typeof item === 'object' && typeof item.email === 'string') {
        rawList.push(item.email.trim().toLowerCase());
      }
    }
  }
  const uniqueValid = Array.from(new Set(rawList)).filter((email) => isValidEmail(email));
  return uniqueValid.slice(0, MAX_RECIPIENTS);
}

export function normalizeSmtpPassword(raw?: string): string {
  return (raw || '').replace(/\s+/g, '');
}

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

async function verifyAdminBearerToken(
  callerIdToken: string
): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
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
        'Configuração do Firebase ausente no servidor para validar autenticação (verifique VITE_FIREBASE_API_KEY ou credenciais de conta de serviço).',
    };
  }

  if (!lookupRes.ok) {
    return {
      ok: false,
      status: 401,
      error: 'Token de autenticação inválido ou expirado. Faça login novamente.',
    };
  }

  const lookupJson = (await lookupRes.json()) as { users?: IdentityToolkitUser[] };
  const caller = lookupJson.users?.[0];
  if (!caller?.localId || caller.disabled) {
    return {
      ok: false,
      status: 401,
      error: 'Usuário autenticado não localizado ou desativado.',
    };
  }

  if (!isAuthorizedAdminEmail(caller.email)) {
    return {
      ok: false,
      status: 403,
      error: 'Apenas o professor administrador (Prof. Felipe Henry) pode disparar notificações por e-mail.',
    };
  }

  return { ok: true, email: (caller.email || '').trim().toLowerCase() };
}

function buildEmailLayout(params: {
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl: string;
  footerNote?: string;
}): string {
  const safeCtaLabel = escapeHtml(params.ctaLabel || 'Acessar Portal');
  const safeCtaUrl = escapeHtml(params.ctaUrl);
  const safeFooterNote = params.footerNote ? escapeHtml(params.footerNote) : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#FFFFFF;color:#1F2937;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;">
  <div style="max-width:560px;margin:0 auto;padding:24px 20px;">
    ${params.bodyHtml}

    <p style="margin:24px 0 12px 0;">
      <a href="${safeCtaUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 22px;background-color:#241EA8;color:#FFFFFF;font-size:14px;font-weight:600;text-decoration:none;border-radius:6px;">
        ${safeCtaLabel}
      </a>
    </p>

    <p style="margin:0 0 24px 0;font-size:13px;line-height:1.5;color:#4B5563;word-break:break-all;">
      Se preferir, acesse diretamente por: <a href="${safeCtaUrl}" style="color:#241EA8;text-decoration:underline;">${safeCtaUrl}</a>
    </p>

    <p style="margin:0;color:#1F2937;">
      Atenciosamente,<br />
      Prof. Felipe Henry &mdash; Plataforma Excel&#234;ncia
    </p>
    ${
      safeFooterNote
        ? `<p style="margin:24px 0 0 0;padding-top:14px;border-top:1px solid #E5E7EB;font-size:12px;line-height:1.5;color:#6B7280;">
      ${safeFooterNote}
    </p>`
        : ''
    }
  </div>
</body>
</html>`;
}

export function renderEmailTemplate(
  payload: SendEmailPayload,
  portalUrl: string
): RenderedEmail {
  const safeUrl = sanitizePortalUrl(portalUrl);
  const rawStudentName = payload.studentName
    ? stripHeaderControlChars(payload.studentName.replace(' (Demo)', ''), 120)
    : '';
  const studentFirstName = rawStudentName ? rawStudentName.split(/\s+/)[0] : '';
  const greetingText = studentFirstName ? `Olá, ${studentFirstName},` : 'Olá,';
  const greetingHtml = studentFirstName ? `Ol&#225;, ${escapeHtml(studentFirstName)},` : 'Ol&#225;,';
  const signatureText = 'Atenciosamente,\nProf. Felipe Henry — Plataforma Excelência';

  switch (payload.type) {
    case 'welcome': {
      const loginEmail = stripHeaderControlChars(payload.loginEmail || payload.to || '', 254);
      const studentCode = payload.studentCode
        ? stripHeaderControlChars(payload.studentCode, 64)
        : '';
      const initialPassword = payload.initialPassword
        ? stripHeaderControlChars(payload.initialPassword, 128)
        : '';
      const deliverabilityTip =
        "Dica: responda este e-mail com um 'Ok' ou salve este contato para garantir que os próximos relatórios cheguem sempre na sua Caixa de Entrada.";

      const subject = 'Acesso liberado — Plataforma Excelência';

      const detailItemsHtml = [
        `<li style="margin:0 0 6px 0;"><strong>E-mail de acesso:</strong> ${escapeHtml(loginEmail)}</li>`,
        studentCode
          ? `<li style="margin:0 0 6px 0;"><strong>C&#243;digo individual:</strong> ${escapeHtml(studentCode)}</li>`
          : '',
        initialPassword
          ? `<li style="margin:0;"><strong>Senha inicial:</strong> ${escapeHtml(initialPassword)}</li>`
          : `<li style="margin:0;"><strong>Senha de acesso:</strong> utilize a senha definida anteriormente (ou me avise se precisar redefinir).</li>`,
      ]
        .filter(Boolean)
        .join('');

      const bodyHtml = `
    <p style="margin:0 0 14px 0;">${greetingHtml}</p>
    <p style="margin:0 0 14px 0;">
      Seu acesso ao portal da Plataforma Excel&#234;ncia j&#225; est&#225; liberado. Por l&#225;, voc&#234; poder&#225; acompanhar seus relat&#243;rios mensais, reda&#231;&#245;es corrigidas (C1&#8211;C5), frequ&#234;ncia e metas do ciclo letivo 2027.
    </p>
    <p style="margin:0 0 8px 0;">Estes s&#227;o os seus dados para entrar:</p>
    <ul style="margin:0 0 16px 0;padding-left:20px;color:#111827;">
      ${detailItemsHtml}
    </ul>
    <p style="margin:0;">
      Use o bot&#227;o abaixo para acessar o portal sempre que quiser.
    </p>`;

      const textLines = [
        greetingText,
        '',
        'Seu acesso ao portal da Plataforma Excelência já está liberado. Por lá, você poderá acompanhar seus relatórios mensais, redações corrigidas (C1-C5), frequência e metas do ciclo letivo 2027.',
        '',
        'Estes são os seus dados para entrar:',
        `- E-mail de acesso: ${loginEmail}`,
        ...(studentCode ? [`- Código individual: ${studentCode}`] : []),
        ...(initialPassword
          ? [`- Senha inicial: ${initialPassword}`]
          : ['- Senha de acesso: utilize a senha definida anteriormente (ou me avise se precisar redefinir).']),
        '',
        `Acessar Portal: ${safeUrl}`,
        `Se preferir, acesse diretamente por: ${safeUrl}`,
        '',
        signatureText,
        '',
        deliverabilityTip,
      ];

      return {
        subject,
        html: buildEmailLayout({
          bodyHtml,
          ctaLabel: 'Acessar Portal',
          ctaUrl: safeUrl,
          footerNote: deliverabilityTip,
        }),
        text: textLines.join('\n'),
      };
    }

    case 'report_published': {
      const periodLabel = payload.periodLabel
        ? stripHeaderControlChars(payload.periodLabel, 140)
        : '';
      const subject = 'Novo relatório disponível — Plataforma Excelência';

      const bodyHtml = `
    <p style="margin:0 0 14px 0;">${greetingHtml}</p>
    <p style="margin:0 0 14px 0;">
      Acabei de publicar uma nova atualiza&#231;&#227;o do seu relat&#243;rio de desempenho${periodLabel ? ` referente a <strong>${escapeHtml(periodLabel)}</strong>` : ''} na Plataforma Excel&#234;ncia.
    </p>
    <p style="margin:0;">
      No portal, voc&#234; encontra suas m&#233;dias, evolu&#231;&#227;o por disciplina, frequ&#234;ncia e as pr&#243;ximas recomenda&#231;&#245;es de estudo.
    </p>`;

      const textLines = [
        greetingText,
        '',
        `Acabei de publicar uma nova atualização do seu relatório de desempenho${periodLabel ? ` referente a ${periodLabel}` : ''} na Plataforma Excelência.`,
        '',
        'No portal, você encontra suas médias, evolução por disciplina, frequência e as próximas recomendações de estudo.',
        '',
        `Acessar Portal: ${safeUrl}`,
        `Se preferir, acesse diretamente por: ${safeUrl}`,
        '',
        signatureText,
      ];

      return {
        subject,
        html: buildEmailLayout({
          bodyHtml,
          ctaLabel: 'Acessar Portal',
          ctaUrl: safeUrl,
        }),
        text: textLines.join('\n'),
      };
    }

    case 'essay_graded': {
      const theme = payload.essayTheme
        ? stripHeaderControlChars(payload.essayTheme, 240)
        : '';
      const hasScore =
        typeof payload.essayScore === 'number' && Number.isFinite(payload.essayScore);
      const maxScore =
        typeof payload.essayMaxScore === 'number' &&
        Number.isFinite(payload.essayMaxScore) &&
        payload.essayMaxScore > 0
          ? payload.essayMaxScore
          : 1000;
      const comps = payload.essayCompetencies;
      const hasComps =
        comps &&
        [comps.c1, comps.c2, comps.c3, comps.c4, comps.c5].some(
          (v) => typeof v === 'number' && Number.isFinite(v)
        );

      const subject = 'Sua redação foi corrigida — Plataforma Excelência';

      const detailItemsHtml = [
        theme ? `<li style="margin:0 0 6px 0;"><strong>Tema:</strong> ${escapeHtml(theme)}</li>` : '',
        hasScore
          ? `<li style="margin:0 0 6px 0;"><strong>Nota total:</strong> ${payload.essayScore}/${maxScore}</li>`
          : '',
        hasComps && comps
          ? `<li style="margin:0;"><strong>Compet&#234;ncias:</strong> C1: ${comps.c1 ?? '—'} &middot; C2: ${comps.c2 ?? '—'} &middot; C3: ${comps.c3 ?? '—'} &middot; C4: ${comps.c4 ?? '—'} &middot; C5: ${comps.c5 ?? '—'}</li>`
          : '',
      ]
        .filter(Boolean)
        .join('');

      const bodyHtml = `
    <p style="margin:0 0 14px 0;">${greetingHtml}</p>
    <p style="margin:0 0 14px 0;">
      Sua reda&#231;&#227;o j&#225; foi corrigida e publicada na Plataforma Excel&#234;ncia com o diagn&#243;stico completo das compet&#234;ncias C1&#8211;C5.
    </p>
    ${detailItemsHtml ? `<ul style="margin:0 0 16px 0;padding-left:20px;color:#111827;">${detailItemsHtml}</ul>` : ''}
    <p style="margin:0;">
      Entre no portal para ler os coment&#225;rios por compet&#234;ncia, os pontos de aten&#231;&#227;o e as orienta&#231;&#245;es para o pr&#243;ximo texto.
    </p>`;

      const textLines = [
        greetingText,
        '',
        'Sua redação já foi corrigida e publicada na Plataforma Excelência com o diagnóstico completo das competências C1-C5.',
        ...(theme || hasScore || hasComps ? [''] : []),
        ...(theme ? [`- Tema: ${theme}`] : []),
        ...(hasScore ? [`- Nota total: ${payload.essayScore}/${maxScore}`] : []),
        ...(hasComps && comps
          ? [
              `- Competências: C1: ${comps.c1 ?? '—'} · C2: ${comps.c2 ?? '—'} · C3: ${comps.c3 ?? '—'} · C4: ${comps.c4 ?? '—'} · C5: ${comps.c5 ?? '—'}`,
            ]
          : []),
        '',
        'Entre no portal para ler os comentários por competência, os pontos de atenção e as orientações para o próximo texto.',
        '',
        `Acessar Portal: ${safeUrl}`,
        `Se preferir, acesse diretamente por: ${safeUrl}`,
        '',
        signatureText,
      ];

      return {
        subject,
        html: buildEmailLayout({
          bodyHtml,
          ctaLabel: 'Acessar Portal',
          ctaUrl: safeUrl,
        }),
        text: textLines.join('\n'),
      };
    }

    case 'notice': {
      const noticeTitle = stripHeaderControlChars(
        payload.noticeTitle || 'Novo comunicado pedagógico',
        180
      );
      const noticeMessage = (payload.noticeMessage || '').trim().slice(0, 4000);
      const noticeType = payload.noticeType
        ? stripHeaderControlChars(payload.noticeType, 60)
        : 'Comunicado';
      const subject = 'Comunicado — Plataforma Excelência';
      const escapedMessageHtml = escapeHtml(noticeMessage).replace(/\r?\n/g, '<br />');

      const bodyHtml = `
    <p style="margin:0 0 14px 0;">${greetingHtml}</p>
    <p style="margin:0 0 14px 0;">
      Publiquei um novo ${escapeHtml(noticeType.toLowerCase())} no portal da Plataforma Excel&#234;ncia:
    </p>
    <p style="margin:0 0 8px 0;font-weight:600;color:#111827;">
      ${escapeHtml(noticeTitle)}
    </p>
    <p style="margin:0 0 16px 0;color:#1F2937;">
      ${escapedMessageHtml}
    </p>
    <p style="margin:0;">
      Quando puder, acesse o portal para confirmar a leitura e consultar os demais avisos.
    </p>`;

      const textLines = [
        greetingText,
        '',
        `Publiquei um novo ${noticeType.toLowerCase()} no portal da Plataforma Excelência:`,
        '',
        noticeTitle,
        '',
        noticeMessage,
        '',
        'Quando puder, acesse o portal para confirmar a leitura e consultar os demais avisos.',
        '',
        `Acessar Portal: ${safeUrl}`,
        `Se preferir, acesse diretamente por: ${safeUrl}`,
        '',
        signatureText,
      ];

      return {
        subject,
        html: buildEmailLayout({
          bodyHtml,
          ctaLabel: 'Acessar Portal',
          ctaUrl: safeUrl,
        }),
        text: textLines.join('\n'),
      };
    }
  }
}

export function buildMailOptions(params: {
  smtpEmail: string;
  recipients: string[];
  rendered: RenderedEmail;
}): {
  from: string;
  replyTo: string;
  to: string;
  bcc?: string[];
  subject: string;
  text: string;
  html: string;
} {
  const isMultiRecipient = params.recipients.length > 1;
  return {
    from: `Plataforma Excelência <${params.smtpEmail}>`,
    replyTo: params.smtpEmail,
    to: isMultiRecipient ? params.smtpEmail : params.recipients[0],
    ...(isMultiRecipient ? { bcc: params.recipients } : {}),
    subject: params.rendered.subject,
    text: params.rendered.text,
    html: params.rendered.html,
  };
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

const VALID_TYPES = new Set<EmailNotificationType>([
  'welcome',
  'report_published',
  'essay_graded',
  'notice',
]);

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

  const rawType = typeof body.type === 'string' ? body.type.trim() : '';
  if (!VALID_TYPES.has(rawType as EmailNotificationType)) {
    res.status(400).json({
      error:
        'Tipo de e-mail inválido. Utilize "welcome", "report_published", "essay_graded" ou "notice".',
    });
    return;
  }

  const payload = body as unknown as SendEmailPayload;
  const recipients = normalizeRecipients(payload);
  if (recipients.length === 0) {
    res.status(400).json({ error: 'Informe ao menos um e-mail de destinatário válido.' });
    return;
  }

  if (payload.type === 'notice' && (!payload.noticeTitle?.trim() || !payload.noticeMessage?.trim())) {
    res.status(400).json({ error: 'Título e mensagem do aviso são obrigatórios para envio por e-mail.' });
    return;
  }

  const smtpEmail = (process.env.SMTP_EMAIL || '').trim();
  const smtpPassword = normalizeSmtpPassword(process.env.SMTP_APP_PASSWORD);
  if (!isValidEmail(smtpEmail) || !smtpPassword) {
    res.status(500).json({
      error:
        'Variáveis de servidor SMTP_EMAIL e SMTP_APP_PASSWORD não configuradas na Vercel.',
    });
    return;
  }

  try {
    const adminCheck = await verifyAdminBearerToken(bearerMatch[1].trim());
    if (adminCheck.ok === false) {
      res.status(adminCheck.status).json({ error: adminCheck.error });
      return;
    }

    const vercelFallback = process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL.trim()}`
        : undefined;
    const rawOrigin = req.headers.origin;
    const originHeader = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    const portalUrl = sanitizePortalUrl(process.env.APP_URL || vercelFallback, originHeader);
    const rendered = renderEmailTemplate(payload, portalUrl);

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: smtpEmail,
        pass: smtpPassword,
      },
    });

    await transporter.sendMail(
      buildMailOptions({
        smtpEmail,
        recipients,
        rendered,
      })
    );

    res.status(200).json({
      ok: true,
      type: payload.type,
      sentCount: recipients.length,
    });
  } catch (err: unknown) {
    console.error('[api/send-email] Erro ao enviar notificação por e-mail:', err);
    const errCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (errCode === 'EAUTH') {
      res.status(502).json({
        error:
          'Falha na autenticação SMTP do Gmail. Verifique SMTP_EMAIL e a Senha de App (SMTP_APP_PASSWORD) na Vercel.',
      });
      return;
    }
    res.status(502).json({
      error: 'Não foi possível enviar o e-mail pelo servidor SMTP. Tente novamente em instantes.',
    });
  }
}
