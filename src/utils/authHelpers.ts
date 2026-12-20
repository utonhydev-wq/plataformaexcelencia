export const DEFAULT_ADMIN_EMAIL = 'feliphenry41@gmail.com';
export const STUDENT_CODE_EMAIL_DOMAIN = 'alunos.plataformaexcelencia.app';

/**
 * Converte um e-mail ou código individual do aluno (ex.: PE-2026-0001)
 * em um e-mail normalizado compatível com o Firebase Authentication.
 */
export function resolveStudentAuthEmail(identifierOrEmail: string): string {
  const trimmed = identifierOrEmail.trim().toLowerCase();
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
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedExpected = (configuredAdminEmail || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  return normalizedEmail.length > 0 && normalizedEmail === normalizedExpected;
}
