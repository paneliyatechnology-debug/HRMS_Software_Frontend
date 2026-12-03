/**
 * Formats a YYYY-MM-DD or ISO date string into DD-MM-YYYY for UI display.
 */
export function formatDisplayDate(value?: string | null, fallback = '—'): string {
  if (!value) return fallback;
  const raw = String(value).trim();
  if (!raw || raw === '—' || raw === '--') return fallback;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`;
  }
  return raw;
}
