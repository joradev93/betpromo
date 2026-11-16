/**
 * Tier-1 anchors (docs/promotion-identity.md): operator-assigned identifiers that survive every
 * rename and repricing. Exact when present.
 *
 * The query is kept: two promotions can share a path and differ only in it
 * (totogaming welcome-bonus `?tab=sport` / `?tab=casino`, owner decision D3, 2026-11-16).
 * Known limit: an operator may later reuse one URL for a different promotion.
 */

const TRACKING = /^(?:utm_.*|gclid|fbclid)$/;

export function normaliseUrl(url: string): string {
  const trimmed = url.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed;
  }
  const params = [...parsed.searchParams.entries()]
    .filter(([key]) => !TRACKING.test(key))
    .sort(([ka, va], [kb, vb]) => (ka === kb ? cmp(va, vb) : cmp(ka, kb)));
  const query = new URLSearchParams(params).toString();
  let path = parsed.pathname;
  try {
    path = decodeURI(path);
  } catch {
    // A malformed escape stays as written.
  }
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return `${parsed.protocol}//${parsed.host}${path}${query === '' ? '' : `?${query}`}`;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The keyword is a whole word in any case; the code itself is upper-case (case-sensitive). */
const KEYWORD = ['promo code', 'bonus code', 'code promo', 'code']
  .map((k) => k.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`).replace(' ', String.raw`\s*`))
  .join('|');
const CODE = new RegExp(String.raw`\b(?:${KEYWORD})\s*[:-]?\s*["«“]?([A-Z0-9]{4,20})\b`, 'gu');
/** Words that follow "code" in copy without being a code ("NO PROMO CODE NEEDED"). */
const NOT_CODES = new Set(['NEEDED', 'REQUIRED', 'NECESSARY', 'NONE', 'REQUIS', 'AUCUN']);

/** Bonus codes stated in the copy: upper-case letters and digits, at least one letter. */
export function promoCodes(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(CODE)) {
    const code = match[1];
    if (code === undefined || !/[A-Z]/.test(code) || NOT_CODES.has(code)) continue;
    if (!found.includes(code)) found.push(code);
  }
  return found;
}
