export const PWA_DISMISS_STORAGE_KEY = 'plataforma_excelencia_pwa_dismissed_at';
export const PWA_DISMISS_COOLDOWN_DAYS = 7;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Detects iPhone, iPad, iPod, and modern iPadOS (which reports Macintosh UA + multi-touch).
 */
export function detectIsIOS(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return true;
  return false;
}

/**
 * Checks whether a stored dismissal timestamp is still within the cooldown window (default: 7 days).
 */
export function isDismissalActive(
  dismissedAtRaw: string | null | undefined,
  nowMs: number = Date.now(),
  cooldownDays: number = PWA_DISMISS_COOLDOWN_DAYS
): boolean {
  if (!dismissedAtRaw) return false;
  const parsed = Number(dismissedAtRaw);
  const timestamp = Number.isFinite(parsed) ? parsed : Date.parse(dismissedAtRaw);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return false;
  const elapsed = nowMs - timestamp;
  return elapsed >= 0 && elapsed < cooldownDays * MS_PER_DAY;
}

export function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const matchStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(matchStandalone || iosStandalone);
}

export function readPwaDismissedAt(): string | null {
  try {
    return window.localStorage.getItem(PWA_DISMISS_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function savePwaDismissedNow(nowMs: number = Date.now()): void {
  try {
    window.localStorage.setItem(PWA_DISMISS_STORAGE_KEY, String(nowMs));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}
