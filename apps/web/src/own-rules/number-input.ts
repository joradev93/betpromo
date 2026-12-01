/**
 * A numbers-only input (design 2026-12-01 backlog, item 3): the operator types or pastes a number,
 * and the unit ("x") is shown next to the input, never typed. Pure and client-safe.
 */

/** A number as the input may hold it while it is typed: "35", "35.", ".5", "35.5" or empty. */
const PARTIAL_NUMBER = /^\d*\.?\d*$/;

/**
 * What a numbers-only input keeps of a change. A decimal comma is read as a point. A value that
 * is one number, with spaces around it or a trailing "x", is kept as that number. Anything else
 * is refused and `previous` stays: a letter typed is ignored, and a pasted "40x–50x" or "1e3" is
 * never joined into another number. Without `previous`, the digits and the first point are kept.
 */
export function keepNumber(next: string, previous?: string): string {
  const value = next.replace(/,/g, '.').trim().replace(/\s*x$/i, '');
  if (PARTIAL_NUMBER.test(value)) return value;
  if (previous !== undefined) return previous;
  const digitsAndPoints = value.replace(/[^\d.]/g, '');
  const point = digitsAndPoints.indexOf('.');
  if (point === -1) return digitsAndPoints;
  return digitsAndPoints.slice(0, point + 1) + digitsAndPoints.slice(point + 1).replace(/\./g, '');
}

/**
 * "35", "35x", "35 X", "12.5", "35.", ".5" → the number; anything else, or not above 0, →
 * undefined. The "x" is still read, so a form stored before the input became numbers-only loads
 * as it was; a half-typed decimal reads as its value, so the default text does not blink empty.
 */
export function parseMax(raw: string): number | undefined {
  const match = /^(\d+\.?\d*|\.\d+)\s*x?$/i.exec(raw.trim());
  const n = match?.[1] === undefined ? Number.NaN : Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
