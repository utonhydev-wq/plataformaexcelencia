/**
 * Remove caracteres não numéricos mantendo o campo livre para ficar vazio durante a digitação.
 */
export function sanitizeDigitsInput(raw: string, maxLength?: number): string {
  const digits = raw.replace(/\D/g, '');
  return typeof maxLength === 'number' && maxLength > 0 ? digits.slice(0, maxLength) : digits;
}

/**
 * Permite digitar decimais livremente (aceita vírgula ou ponto) sem travar nem forçar valor no onChange.
 */
export function sanitizeDecimalInput(raw: string, maxLength = 8): string {
  const normalized = raw.replace(',', '.').replace(/[^0-9.]/g, '');
  const parts = normalized.split('.');
  const cleaned =
    parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : normalized;
  return cleaned.slice(0, maxLength);
}

/**
 * Valida e ajusta um inteiro para o intervalo [min, max] apenas no onBlur ou envio.
 * Se o campo estiver vazio ou inválido, retorna `fallback` (já limitado a [min, max]).
 */
export function clampIntFromInput(
  raw: string,
  min: number,
  max: number,
  fallback: number = min
): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    return Math.min(max, Math.max(min, Math.round(fallback)));
  }
  const parsed = parseInt(trimmed.replace(/\D/g, ''), 10);
  if (Number.isNaN(parsed)) {
    return Math.min(max, Math.max(min, Math.round(fallback)));
  }
  return Math.min(max, Math.max(min, parsed));
}

/**
 * Valida e ajusta um número decimal para o intervalo [min, max] apenas no onBlur ou envio.
 */
export function clampDecimalFromInput(
  raw: string,
  min: number,
  max: number,
  fallback: number = min
): number {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed || trimmed === '.') {
    return Math.min(max, Math.max(min, fallback));
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return Math.min(max, Math.max(min, fallback));
  }
  return Math.min(max, Math.max(min, parsed));
}
