/** Does a value from a JSON entry identify a promotion page URL? (id, slug, route or the URL itself.) */
import { absoluteUrl, canonicalUrl } from '@betpromo/manifest';

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function segmentsOf(url: string): Set<string> {
  const u = new URL(url);
  return new Set(
    u.pathname
      .split('/')
      .filter((s) => s !== '')
      .map((s) => decode(s).normalize('NFC').toLowerCase()),
  );
}

const lastSegment = (s: string): string =>
  s
    .split(/[/?#]/)
    .filter((x) => x !== '')
    .at(-1) ?? '';

export function identifies(value: unknown, url: string): boolean {
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  const text = String(value).trim();
  if (text === '') return false;
  if (/^(https?:)?\/\//.test(text) || text.startsWith('/')) {
    const abs = absoluteUrl(text, url);
    if (abs !== undefined && canonicalUrl(abs, url) === canonicalUrl(url, url)) return true;
  }
  const segments = segmentsOf(url);
  const lower = text.normalize('NFC').toLowerCase();
  if (segments.has(lower)) return true;
  if (text.includes('/')) {
    const last = lastSegment(lower);
    return last.length >= 3 && segments.has(last);
  }
  return false;
}
