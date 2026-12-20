import { auth, isFirebaseConfigured, normalizeEmail } from '../lib/firebase';

export type EmailNotificationType =
  | 'welcome'
  | 'report_published'
  | 'essay_graded'
  | 'notice';

export interface SendEmailRequest {
  type: EmailNotificationType;
  to?: string;
  recipients?: string[];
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

export interface SendEmailResult {
  ok: boolean;
  sentCount?: number;
  error?: string;
}

/**
 * Dispara notificações automáticas por e-mail pela rota serverless `/api/send-email` na Vercel.
 * Nunca lança exceção não tratada nem bloqueia o salvamento no Firestore.
 */
export async function sendPortalEmailNotification(
  payload: SendEmailRequest
): Promise<SendEmailResult> {
  const cleanTo = payload.to ? normalizeEmail(payload.to) : undefined;
  const cleanRecipients = payload.recipients
    ? Array.from(new Set(payload.recipients.map((e) => normalizeEmail(e)).filter(Boolean)))
    : undefined;

  if (!cleanTo && (!cleanRecipients || cleanRecipients.length === 0)) {
    return { ok: false, error: 'Nenhum e-mail de destinatário válido encontrado.' };
  }

  if (!isFirebaseConfigured || !auth?.currentUser) {
    return {
      ok: false,
      error:
        'Envio de e-mail indisponível no modo demonstração local (requer login Firebase + SMTP na Vercel).',
    };
  }

  try {
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/send-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        ...payload,
        to: cleanTo,
        recipients: cleanRecipients,
        loginEmail: payload.loginEmail ? normalizeEmail(payload.loginEmail) : cleanTo,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      sentCount?: number;
      error?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        error: data.error || 'Falha ao enviar notificação por e-mail.',
      };
    }

    return {
      ok: true,
      sentCount: data.sentCount ?? (cleanRecipients?.length || 1),
    };
  } catch {
    return {
      ok: false,
      error: 'Erro de rede ao comunicar com o serviço de e-mail (/api/send-email).',
    };
  }
}
