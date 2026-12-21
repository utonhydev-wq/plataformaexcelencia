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

const GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const OAUTH_SCOPES = 'https://www.googleapis.com/auth/identitytoolkit';
const DEFAULT_ADMIN_EMAIL = 'feliphenry41@gmail.com';
const DEFAULT_APP_URL = 'https://plataformaexcelencia.vercel.app';
const SAFE_PROJECT_ID_REGEX = /^[a-z0-9-]{4,64}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_COUNTDOWN = new Set([0, 1, 3, 5, 10]);
const MAX_RECIPIENTS = 100;

type LiveClassEmailType = 'start' | 'cancel';

export interface NotifyLiveClassBody {
  type?: LiveClassEmailType;
  title?: string;
  countdownMinutes?: number;
  cancelReason?: string;
  recipients?: string[];
}

function getExpectedAdminEmail(): string {
  return (
    process.env.FIREBASE_ADMIN_EMAIL ||
    process.env.ADMIN_EMAIL ||
    process.env.VITE_ADMIN_EMAIL ||
    DEFAULT_ADMIN_EMAIL
  )
    .trim()
    .toLowerCase();
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeaderText(value: unknown, maxLen = 140): string {
  return String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeEmail(email: unknown): string {
  return String(email ?? '').trim().toLowerCase();
}

function normalizeSmtpPassword(raw?: string): string {
  return (raw || '').replace(/\s+/g, '');
}

function resolveAppUrl(): string {
  const raw = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (!raw || !/^https?:\/\//i.test(raw)) {
    return DEFAULT_APP_URL;
  }
  return raw;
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
    throw new Error('Falha ao autenticar conta de serviço para validar o token.');
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Resposta OAuth2 sem access_token.');
  }
  return data.access_token;
}

async function verifyAdminBearerToken(
  callerIdToken: string
): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').trim();
  const webApiKey = (
    process.env.FIREBASE_WEB_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    ''
  ).trim();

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
      error: 'Configuração de autenticação ausente no servidor.',
    };
  }

  if (!lookupRes.ok) {
    return {
      ok: false,
      status: 401,
      error: 'Sessão administrativa inválida ou expirada.',
    };
  }

  const lookupJson = (await lookupRes.json()) as { users?: IdentityToolkitUser[] };
  const caller = lookupJson.users?.[0];
  const callerEmail = (caller?.email || '').trim().toLowerCase();

  if (!caller || caller.disabled || callerEmail !== getExpectedAdminEmail()) {
    return {
      ok: false,
      status: 403,
      error: 'Acesso negado. Apenas o Prof. Felipe Henry pode enviar avisos de aula.',
    };
  }

  return { ok: true, email: callerEmail };
}

function buildEmailLayout(params: {
  title: string;
  bodyHtml: string;
  appUrl: string;
}): string {
  const safeAppUrl = escapeHtml(params.appUrl);
  const logoUrl = `${safeAppUrl}/email-logo.png?v=2`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
          <tr>
            <td align="center" style="background-color:#090E1A;padding:24px 28px;border-bottom:1px solid #1e293b;">
              <a href="${safeAppUrl}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-block;">
                <img src="${logoUrl}" alt="Plataforma Excelência" width="210" style="display:block;width:210px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;margin:0 auto;" />
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 22px 28px;font-size:15px;line-height:1.65;color:#1e293b;">
              ${params.bodyHtml}
              <p style="margin:24px 0 0 0;font-size:14px;line-height:1.6;color:#334155;">
                Atenciosamente,<br />
                <strong>Prof. Felipe Henry</strong> — Plataforma Excelência
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 22px 28px;border-top:1px solid #f1f5f9;font-size:12px;line-height:1.5;color:#64748b;">
              Portal do aluno: <a href="${safeAppUrl}" style="color:#241ea8;text-decoration:underline;word-break:break-all;">${safeAppUrl}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildPortalCta(label: string, appUrl: string): string {
  const safeUrl = escapeHtml(appUrl);
  return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0 12px 0;">
      <tr>
        <td style="border-radius:10px;background-color:#241EA8;">
          <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">
            ${escapeHtml(label)}
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 8px 0;font-size:13px;line-height:1.5;color:#475569;">
      Se preferir, acesse diretamente pelo link: <a href="${safeUrl}" style="color:#241ea8;text-decoration:underline;word-break:break-all;">${safeUrl}</a>
    </p>`;
}

export function buildLiveClassEmailContent(params: {
  type: LiveClassEmailType;
  title: string;
  countdownMinutes?: number;
  cancelReason?: string;
  appUrl: string;
}): { subject: string; html: string; text: string } {
  const cleanTitle = sanitizeHeaderText(params.title, 120) || 'Aula ao Vivo';
  const safeTitleHtml = escapeHtml(cleanTitle);
  const mins =
    typeof params.countdownMinutes === 'number' && ALLOWED_COUNTDOWN.has(params.countdownMinutes)
      ? params.countdownMinutes
      : 3;

  if (params.type === 'start') {
    const isNow = mins === 0;
    const subject = isNow
      ? `Aula ao vivo agora — ${cleanTitle} | Plataforma Excelência`
      : `Aula iniciando em ${mins} ${mins === 1 ? 'minuto' : 'minutos'} — ${cleanTitle} | Plataforma Excelência`;

    const leadText = isNow
      ? `A aula ao vivo "${cleanTitle}" já começou com o Prof. Felipe Henry.`
      : `A aula ao vivo "${cleanTitle}" com o Prof. Felipe Henry começará em ${mins} ${mins === 1 ? 'minuto' : 'minutos'}.`;

    const leadHtml = isNow
      ? `A aula ao vivo <strong>${safeTitleHtml}</strong> já começou com o Prof. Felipe Henry.`
      : `A aula ao vivo <strong>${safeTitleHtml}</strong> com o Prof. Felipe Henry começará em <strong>${mins} ${mins === 1 ? 'minuto' : 'minutos'}</strong>.`;

    const bodyHtml = `
      <p style="margin:0 0 14px 0;">Olá,</p>
      <p style="margin:0 0 14px 0;">${leadHtml}</p>
      <div style="margin:16px 0;padding:16px 18px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        <p style="margin:0 0 6px 0;font-size:13px;color:#475569;">Tema da aula</p>
        <p style="margin:0;font-size:16px;font-weight:700;color:#0f172a;">${safeTitleHtml}</p>
      </div>
      <p style="margin:0 0 10px 0;">
        Acesse a Plataforma Excelência e clique no botão <strong>Entrar na Aula</strong> para abrir o Google Meet e registrar automaticamente a sua presença.
      </p>
      ${buildPortalCta('Acessar Aula no Portal', params.appUrl)}
    `;

    const text = [
      'Olá,',
      '',
      leadText,
      '',
      `Tema da aula: ${cleanTitle}`,
      '',
      'Acesse a Plataforma Excelência e clique em "Entrar na Aula" para abrir o Google Meet e registrar automaticamente a sua presença.',
      '',
      `Acessar Aula no Portal: ${params.appUrl}`,
      '',
      'Atenciosamente,',
      'Prof. Felipe Henry — Plataforma Excelência',
    ].join('\n');

    return {
      subject,
      html: buildEmailLayout({ title: subject, bodyHtml, appUrl: params.appUrl }),
      text,
    };
  }

  // type === 'cancel'
  const cleanReason = sanitizeHeaderText(params.cancelReason ?? '', 280);
  const safeReasonHtml = escapeHtml(cleanReason);
  const subject = `Aviso: Aula cancelada — ${cleanTitle} | Plataforma Excelência`;

  const reasonHtml = cleanReason
    ? `<p style="margin:10px 0 0 0;font-size:14px;color:#334155;"><strong>Motivo informado:</strong> ${safeReasonHtml}</p>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Olá,</p>
    <p style="margin:0 0 14px 0;">
      Informamos que a aula ao vivo <strong>${safeTitleHtml}</strong> foi cancelada pelo <strong>Prof. Felipe Henry</strong>.
    </p>
    <div style="margin:16px 0;padding:16px 18px;background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;">
      <p style="margin:0;font-size:14px;font-weight:600;color:#92400e;">Aula cancelada</p>
      <p style="margin:6px 0 0 0;font-size:15px;font-weight:700;color:#0f172a;">${safeTitleHtml}</p>
      ${reasonHtml}
    </div>
    <p style="margin:0 0 10px 0;">
      O cancelamento já está registrado na aba <strong>Aulas</strong> do portal e não contabiliza falta nem reduz a sua frequência.
    </p>
    ${buildPortalCta('Acessar Portal do Aluno', params.appUrl)}
  `;

  const textLines = [
    'Olá,',
    '',
    `Informamos que a aula ao vivo "${cleanTitle}" foi cancelada pelo Prof. Felipe Henry.`,
  ];
  if (cleanReason) {
    textLines.push('', `Motivo informado: ${cleanReason}`);
  }
  textLines.push(
    '',
    'O cancelamento já está registrado na aba Aulas do portal e não contabiliza falta nem reduz a sua frequência.',
    '',
    `Acessar portal: ${params.appUrl}`,
    '',
    'Atenciosamente,',
    'Prof. Felipe Henry — Plataforma Excelência'
  );

  return {
    subject,
    html: buildEmailLayout({ title: subject, bodyHtml, appUrl: params.appUrl }),
    text: textLines.join('\n'),
  };
}

function parseJsonBody(body: unknown): NotifyLiveClassBody {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    return body as NotifyLiveClassBody;
  }
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as NotifyLiveClassBody;
      }
    } catch {
      return {};
    }
  }
  return {};
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  res.setHeader?.('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido. Use POST.' });
  }

  const rawAuth = req.headers.authorization || req.headers.Authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'Sessão administrativa ausente.' });
  }

  try {
    const authRes = await verifyAdminBearerToken(match[1].trim());
    if (authRes.ok === false) {
      return res.status(authRes.status).json({ error: authRes.error });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[notify-live-class] Erro de autenticação:', msg);
    return res.status(401).json({
      error: 'Sessão administrativa inválida ou expirada.',
    });
  }

  const smtpEmail = (process.env.SMTP_EMAIL || '').trim();
  const smtpPassword = normalizeSmtpPassword(process.env.SMTP_APP_PASSWORD);
  if (!smtpEmail || !smtpPassword) {
    return res.status(503).json({
      error: 'Serviço de e-mail não configurado no ambiente.',
    });
  }

  const body = parseJsonBody(req.body);
  if (body.type !== 'start' && body.type !== 'cancel') {
    return res.status(400).json({ error: 'Tipo de notificação de aula inválido.' });
  }

  const cleanTitle = sanitizeHeaderText(body.title, 120);
  if (!cleanTitle) {
    return res.status(400).json({ error: 'Informe o título da aula.' });
  }

  const recipients = Array.isArray(body.recipients)
    ? Array.from(
        new Set(
          body.recipients
            .map((e) => normalizeEmail(e))
            .filter((e) => e && EMAIL_REGEX.test(e))
        )
      )
    : [];

  if (recipients.length === 0) {
    return res.status(400).json({ error: 'Nenhum e-mail de aluno ativo encontrado.' });
  }
  if (recipients.length > MAX_RECIPIENTS) {
    return res
      .status(400)
      .json({ error: `Limite máximo de ${MAX_RECIPIENTS} destinatários por disparo.` });
  }

  const appUrl = resolveAppUrl();
  const { subject, html, text } = buildLiveClassEmailContent({
    type: body.type,
    title: cleanTitle,
    countdownMinutes: body.countdownMinutes,
    cancelReason: body.cancelReason,
    appUrl,
  });

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: smtpEmail,
      pass: smtpPassword,
    },
  });

  const fromHeader = `Prof. Felipe Henry — Plataforma Excelência <${smtpEmail}>`;

  try {
    const batchSize = 45;
    for (let i = 0; i < recipients.length; i += batchSize) {
      const batch = recipients.slice(i, i + batchSize);
      await transporter.sendMail({
        from: fromHeader,
        replyTo: smtpEmail,
        to: smtpEmail,
        bcc: batch,
        subject,
        text,
        html,
      });
    }

    return res.status(200).json({
      ok: true,
      sentCount: recipients.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[notify-live-class] Falha no envio SMTP:', msg);
    return res.status(502).json({
      error: 'Não foi possível entregar os e-mails de aviso da aula.',
    });
  }
}
