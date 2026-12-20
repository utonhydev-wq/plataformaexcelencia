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
  preheader: string;
  eyebrow: string;
  heading: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
}): string {
  const safePreheader = escapeHtml(params.preheader);
  const safeEyebrow = escapeHtml(params.eyebrow);
  const safeHeading = escapeHtml(params.heading);
  const safeCtaLabel = escapeHtml(params.ctaLabel);
  const safeCtaUrl = escapeHtml(params.ctaUrl);

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${safePreheader}
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F8FAFC;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;box-shadow:0 2px 10px rgba(15,23,42,0.04);">
          <!-- Cabeçalho institucional azul-marinho -->
          <tr>
            <td style="background-color:#090E1A;padding:26px 28px;text-align:center;border-bottom:1px solid #1E293B;">
              <div style="font-size:19px;font-weight:800;letter-spacing:0.6px;color:#FFFFFF;line-height:1.15;">
                PLATAFORMA
              </div>
              <div style="font-size:18px;font-weight:400;letter-spacing:2.4px;color:#818CF8;line-height:1.2;margin-top:2px;">
                EXCEL&#202;NCIA
              </div>
            </td>
          </tr>

          <!-- Corpo do comunicado -->
          <tr>
            <td style="padding:30px 28px 26px 28px;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.1px;color:#3B49DF;margin-bottom:8px;">
                ${safeEyebrow}
              </div>
              <h1 style="margin:0 0 16px 0;font-size:21px;font-weight:700;line-height:1.3;color:#0F172A;">
                ${safeHeading}
              </h1>
              <div style="font-size:14px;line-height:1.65;color:#334155;">
                ${params.bodyHtml}
              </div>

              <!-- Botão CTA -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:26px 0 6px 0;">
                <tr>
                  <td align="center" style="border-radius:10px;background-color:#3B49DF;">
                    <a href="${safeCtaUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;">
                      ${safeCtaLabel}
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:18px 0 0 0;font-size:12px;line-height:1.5;color:#64748B;word-break:break-all;">
                Se preferir, copie e cole este link no navegador:<br />
                <a href="${safeCtaUrl}" style="color:#3B49DF;text-decoration:underline;">${safeCtaUrl}</a>
              </p>
            </td>
          </tr>

          <!-- Rodapé -->
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:18px 28px;text-align:center;">
              <p style="margin:0;font-size:12px;font-weight:600;color:#334155;">
                Portal de Desempenho Acad&#234;mico 2027 &mdash; Plataforma Excel&#234;ncia
              </p>
              <p style="margin:4px 0 0 0;font-size:11px;color:#64748B;">
                Administra&#231;&#227;o Pedag&#243;gica &middot; Prof. Felipe Henry &middot; Ciclo Letivo 2027
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderEmailTemplate(
  payload: SendEmailPayload,
  portalUrl: string
): RenderedEmail {
  const safeUrl = sanitizePortalUrl(portalUrl);
  const studentFirstName = payload.studentName
    ? stripHeaderControlChars(payload.studentName.replace(' (Demo)', ''), 120).split(/\s+/)[0]
    : 'Estudante';
  const greetingName = escapeHtml(studentFirstName || 'Estudante');

  switch (payload.type) {
    case 'welcome': {
      const loginEmail = stripHeaderControlChars(payload.loginEmail || payload.to || '', 254);
      const studentCode = payload.studentCode
        ? stripHeaderControlChars(payload.studentCode, 64)
        : '';
      const initialPassword = payload.initialPassword
        ? stripHeaderControlChars(payload.initialPassword, 128)
        : '';

      const subject = 'Seus dados de acesso — Portal Plataforma Excelência';
      const rowsHtml = [
        `<tr>
          <td style="padding:8px 0;font-size:12px;color:#64748B;width:140px;">E-mail de acesso</td>
          <td style="padding:8px 0;font-size:13px;font-weight:600;color:#0F172A;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(loginEmail)}</td>
        </tr>`,
        studentCode
          ? `<tr>
              <td style="padding:8px 0;font-size:12px;color:#64748B;border-top:1px solid #E2E8F0;">C&#243;digo individual</td>
              <td style="padding:8px 0;font-size:13px;font-weight:600;color:#0F172A;border-top:1px solid #E2E8F0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(studentCode)}</td>
            </tr>`
          : '',
        initialPassword
          ? `<tr>
              <td style="padding:8px 0;font-size:12px;color:#64748B;border-top:1px solid #E2E8F0;">Senha inicial</td>
              <td style="padding:8px 0;font-size:13px;font-weight:700;color:#3B49DF;border-top:1px solid #E2E8F0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(initialPassword)}</td>
            </tr>`
          : `<tr>
              <td style="padding:8px 0;font-size:12px;color:#64748B;border-top:1px solid #E2E8F0;">Senha de acesso</td>
              <td style="padding:8px 0;font-size:13px;color:#334155;border-top:1px solid #E2E8F0;">Utilize a senha cadastrada anteriormente (ou solicite redefini&#231;&#227;o ao professor).</td>
            </tr>`,
      ].join('');

      const bodyHtml = `
        <p style="margin:0 0 14px 0;">Ol&#225;, <strong>${greetingName}</strong>!</p>
        <p style="margin:0 0 18px 0;">
          Seu acesso ao <strong>Portal de Desempenho Acad&#234;mico da Plataforma Excel&#234;ncia</strong> j&#225; est&#225; liberado. Por l&#225;, voc&#234; acompanha seus relat&#243;rios mensais, reda&#231;&#245;es corrigidas (C1&#8211;C5), frequ&#234;ncia e metas de estudo.
        </p>
        <div style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 18px;margin:16px 0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${rowsHtml}
          </table>
        </div>
        <p style="margin:14px 0 0 0;font-size:13px;color:#475569;">
          Guarde suas credenciais em local seguro e clique no bot&#227;o abaixo para entrar no portal.
        </p>`;

      const textLines = [
        `Olá, ${studentFirstName}!`,
        '',
        'Seu acesso ao Portal Plataforma Excelência está liberado.',
        `E-mail de acesso: ${loginEmail}`,
        ...(studentCode ? [`Código individual: ${studentCode}`] : []),
        ...(initialPassword
          ? [`Senha inicial: ${initialPassword}`]
          : ['Senha: utilize a senha cadastrada anteriormente.']),
        '',
        `Acessar Portal: ${safeUrl}`,
        '',
        'Plataforma Excelência · Prof. Felipe Henry',
      ];

      return {
        subject,
        html: buildEmailLayout({
          preheader: 'Seu acesso ao Portal Plataforma Excelência está pronto.',
          eyebrow: 'Boas-vindas ao Portal',
          heading: 'Seus dados de acesso estão prontos',
          bodyHtml,
          ctaLabel: 'Acessar Portal',
          ctaUrl: safeUrl,
        }),
        text: textLines.join('\n'),
      };
    }

    case 'report_published': {
      const periodLabel = payload.periodLabel
        ? stripHeaderControlChars(payload.periodLabel, 140)
        : '';
      const subject = periodLabel
        ? `Novo relatório disponível (${periodLabel}) — Plataforma Excelência`
        : 'Novo relatório de desempenho publicado — Plataforma Excelência';

      const bodyHtml = `
        <p style="margin:0 0 14px 0;">Ol&#225;, <strong>${greetingName}</strong>!</p>
        <p style="margin:0 0 14px 0;">
          O <strong>Prof. Felipe Henry</strong> acabou de publicar uma nova atualiza&#231;&#227;o do seu <strong>Relat&#243;rio Mensal de Desempenho</strong> no Portal Plataforma Excel&#234;ncia.
        </p>
        ${
          periodLabel
            ? `<div style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-left:4px solid #3B49DF;border-radius:10px;padding:12px 16px;margin:16px 0;">
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#64748B;">Per&#237;odo publicado</div>
                <div style="font-size:14px;font-weight:700;color:#0F172A;margin-top:2px;">${escapeHtml(periodLabel)}</div>
              </div>`
            : ''
        }
        <p style="margin:0;">
          Acesse o portal para conferir suas m&#233;dias, evolu&#231;&#227;o por disciplina, frequ&#234;ncia e recomenda&#231;&#245;es pedag&#243;gicas do ciclo.
        </p>`;

      const textLines = [
        `Olá, ${studentFirstName}!`,
        '',
        'Um novo relatório mensal de desempenho foi publicado pelo Prof. Felipe Henry e já está disponível no portal.',
        ...(periodLabel ? [`Período: ${periodLabel}`] : []),
        '',
        `Acessar Portal: ${safeUrl}`,
        '',
        'Plataforma Excelência · Prof. Felipe Henry',
      ];

      return {
        subject,
        html: buildEmailLayout({
          preheader: 'Seu novo relatório de desempenho já está disponível no portal.',
          eyebrow: 'Relatório de Desempenho',
          heading: 'Novo relatório publicado no portal',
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

      const subject = hasScore
        ? `Redação corrigida (${payload.essayScore}/${maxScore}) — Plataforma Excelência`
        : 'Sua redação foi corrigida — Plataforma Excelência';

      const summaryCard =
        theme || hasScore
          ? `<div style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;margin:16px 0;">
              ${
                theme
                  ? `<div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#64748B;">Tema da reda&#231;&#227;o</div>
                     <div style="font-size:14px;font-weight:700;color:#0F172A;margin-top:3px;line-height:1.4;">${escapeHtml(theme)}</div>`
                  : ''
              }
              ${
                hasScore
                  ? `<div style="margin-top:${theme ? '12px' : '0'};padding-top:${theme ? '12px' : '0'};border-top:${theme ? '1px solid #E2E8F0' : 'none'};">
                      <span style="font-size:12px;color:#64748B;">Nota total ENEM: </span>
                      <span style="font-size:18px;font-weight:800;color:#3B49DF;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${payload.essayScore}/${maxScore}</span>
                    </div>`
                  : ''
              }
              ${
                hasComps && comps
                  ? `<div style="margin-top:8px;font-size:12px;color:#475569;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
                      C1: ${comps.c1 ?? '—'} &middot; C2: ${comps.c2 ?? '—'} &middot; C3: ${comps.c3 ?? '—'} &middot; C4: ${comps.c4 ?? '—'} &middot; C5: ${comps.c5 ?? '—'}
                    </div>`
                  : ''
              }
            </div>`
          : '';

      const bodyHtml = `
        <p style="margin:0 0 14px 0;">Ol&#225;, <strong>${greetingName}</strong>!</p>
        <p style="margin:0 0 14px 0;">
          A corre&#231;&#227;o da sua reda&#231;&#227;o j&#225; foi publicada pelo <strong>Prof. Felipe Henry</strong> com o diagn&#243;stico completo das compet&#234;ncias C1&#8211;C5.
        </p>
        ${summaryCard}
        <p style="margin:0;">
          Entre no portal para visualizar os coment&#225;rios por compet&#234;ncia, desvios mapeados e orienta&#231;&#245;es para a pr&#243;xima produ&#231;&#227;o.
        </p>`;

      const textLines = [
        `Olá, ${studentFirstName}!`,
        '',
        'Sua redação foi corrigida e publicada pelo Prof. Felipe Henry.',
        ...(theme ? [`Tema: ${theme}`] : []),
        ...(hasScore ? [`Nota: ${payload.essayScore}/${maxScore}`] : []),
        '',
        `Ver detalhes C1-C5 no Portal: ${safeUrl}`,
        '',
        'Plataforma Excelência · Prof. Felipe Henry',
      ];

      return {
        subject,
        html: buildEmailLayout({
          preheader: 'Sua redação foi corrigida — confira suas notas C1–C5 no portal.',
          eyebrow: 'Correção de Redação ENEM',
          heading: 'Sua redação foi corrigida',
          bodyHtml,
          ctaLabel: 'Ver Detalhes C1–C5 no Portal',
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
      const noticePriority = payload.noticePriority
        ? stripHeaderControlChars(payload.noticePriority, 30)
        : '';

      const subject =
        noticePriority.toLowerCase() === 'urgente'
          ? `[Urgente] ${noticeTitle} — Plataforma Excelência`
          : `Aviso: ${noticeTitle} — Plataforma Excelência`;

      const escapedMessageHtml = escapeHtml(noticeMessage).replace(/\r?\n/g, '<br />');
      const badgeLabel = noticePriority ? `${noticeType} · Prioridade ${noticePriority}` : noticeType;

      const bodyHtml = `
        <p style="margin:0 0 14px 0;">Ol&#225;!</p>
        <p style="margin:0 0 16px 0;">
          O <strong>Prof. Felipe Henry</strong> publicou um novo aviso no Portal Plataforma Excel&#234;ncia:
        </p>
        <div style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-left:4px solid #3B49DF;border-radius:12px;padding:16px 18px;margin:16px 0;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#3B49DF;margin-bottom:6px;">
            ${escapeHtml(badgeLabel)}
          </div>
          <div style="font-size:15px;font-weight:700;color:#0F172A;margin-bottom:8px;">
            ${escapeHtml(noticeTitle)}
          </div>
          <div style="font-size:14px;line-height:1.6;color:#334155;">
            ${escapedMessageHtml}
          </div>
        </div>
        <p style="margin:0;font-size:13px;color:#475569;">
          Acesse o portal para confirmar a leitura e consultar os demais avisos.
        </p>`;

      const textLines = [
        'Novo aviso do Prof. Felipe Henry — Plataforma Excelência',
        '',
        `[${badgeLabel}] ${noticeTitle}`,
        '',
        noticeMessage,
        '',
        `Acessar Portal: ${safeUrl}`,
      ];

      return {
        subject,
        html: buildEmailLayout({
          preheader: `${noticeTitle} — Novo comunicado da Plataforma Excelência.`,
          eyebrow: 'Aviso do Professor',
          heading: noticeTitle,
          bodyHtml,
          ctaLabel: 'Acessar Portal',
          ctaUrl: safeUrl,
        }),
        text: textLines.join('\n'),
      };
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

    const isMultiRecipient = recipients.length > 1;
    await transporter.sendMail({
      from: `Plataforma Excelência <${smtpEmail}>`,
      to: isMultiRecipient ? smtpEmail : recipients[0],
      bcc: isMultiRecipient ? recipients : undefined,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });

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
