/**
 * Canonical `YYYY-MM-DD` calendar-date validation.
 *
 * A leaf with no imports, and deliberately so: `types/schemas` needs it for a
 * Zod refinement while `core/answers` needs `types/models`. Left in `answers`
 * those two formed a package cycle.
 */

/** True when `s` is a real `YYYY-MM-DD` date. Rejects impossible ones like February 31. */
export function isValidIsoCalendarDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return false;
  }
  const [y, m, d] = s.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}
