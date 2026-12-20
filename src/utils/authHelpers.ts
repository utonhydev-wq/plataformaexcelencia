export const DEFAULT_ADMIN_EMAIL = 'feliphenry41@gmail.com';
export const STUDENT_CODE_EMAIL_DOMAIN = 'alunos.plataformaexcelencia.app';

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Normaliza um e-mail removendo espaços e convertendo para minúsculas.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Valida se a string possui formato básico de e-mail válido.
 */
export function isValidEmailAddress(email: string): boolean {
  const clean = normalizeEmail(email);
  return clean.length >= 5 && clean.length <= 254 && BASIC_EMAIL_REGEX.test(clean);
}

/**
 * Converte um e-mail ou código individual do aluno (ex.: PE-2027-0001 ou códigos anteriores como PE-2026-0001)
 * em um e-mail normalizado compatível com o Firebase Authentication.
 */
export function resolveStudentAuthEmail(identifierOrEmail: string): string {
  const trimmed = normalizeEmail(identifierOrEmail);
  if (!trimmed) return '';
  if (trimmed.includes('@')) {
    return trimmed;
  }
  const normalizedCode = trimmed.replace(/[^a-z0-9._-]/g, '');
  if (!normalizedCode) return '';
  return `${normalizedCode}@${STUDENT_CODE_EMAIL_DOMAIN}`;
}

/**
 * Verifica se o e-mail autenticado corresponde ao administrador oficial do portal.
 */
export function isOfficialAdminEmail(
  email: string | null | undefined,
  configuredAdminEmail: string = DEFAULT_ADMIN_EMAIL
): boolean {
  if (!email) return false;
  const normalizedEmail = normalizeEmail(email);
  const normalizedExpected = normalizeEmail(configuredAdminEmail || DEFAULT_ADMIN_EMAIL);
  return normalizedEmail.length > 0 && normalizedEmail === normalizedExpected;
}

/**
 * Traduz códigos de erro do Firebase Auth e Cloud Firestore para mensagens claras em português.
 */
export function translateFirebaseError(err: unknown, fallback = 'Operação falhou no Firebase.'): string {
  const rawCode =
    typeof err === 'string'
      ? err
      : ((err as { code?: string; message?: string } | null)?.code ??
        (err as { message?: string } | null)?.message ??
        '');
  const code = rawCode.toLowerCase();

  if (code.includes('email-already-in-use') || code.includes('email_exists')) {
    return 'Este e-mail já está cadastrado no Firebase Authentication.';
  }
  if (code.includes('invalid-email') || code.includes('invalid_email')) {
    return 'Formato de e-mail inválido. Verifique o endereço informado.';
  }
  if (code.includes('weak-password') || code.includes('weak_password')) {
    return 'Senha muito fraca. Utilize no mínimo 6 caracteres.';
  }
  if (
    code.includes('wrong-password') ||
    code.includes('invalid-credential') ||
    code.includes('invalid_login_credentials') ||
    code.includes('user-not-found')
  ) {
    return 'E-mail, código ou senha incorretos. Verifique seus dados de acesso.';
  }
  if (code.includes('user-disabled') || code.includes('user_disabled')) {
    return 'Esta conta está desativada no Firebase Authentication. Contate o Prof. Felipe Henry.';
  }
  if (code.includes('too-many-requests') || code.includes('too_many_attempts')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  if (code.includes('permission-denied') || code.includes('permission_denied')) {
    return 'Permissão negada no Cloud Firestore (permission-denied). Verifique as regras de segurança e se o professor está autenticado.';
  }
  if (code.includes('unauthenticated')) {
    return 'Sessão expirada ou não autenticada. Faça login novamente.';
  }
  if (code.includes('operation-not-allowed') || code.includes('operation_not_allowed')) {
    return 'Login por E-mail/Senha não está habilitado no Firebase Authentication.';
  }
  if (code.includes('network-request-failed') || code.includes('unavailable')) {
    return 'Falha de conexão com o Firebase. Verifique sua internet e tente novamente.';
  }

  return fallback;
}
