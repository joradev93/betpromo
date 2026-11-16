/**
 * A URL template that rebuilds observed URLs from entry values (D5). Tried in order: a field that
 * is the whole URL; a field that fills one part of it; a field after which the rest of the URL is
 * a per-item slug (the template stops there).
 */
import { absoluteUrl, canonicalUrl, renderTemplate } from '@betpromo/manifest';
import { scalarPaths } from './endpoint.ts';

export interface TemplateSample {
  readonly url: string;
  readonly values: Record<string, unknown>;
}

const CHAINS = ['', '|lower', '|last_segment', '|last_segment|lower'] as const;

const same = (a: string | undefined, b: string): boolean => {
  if (a === undefined) return false;
  const abs = absoluteUrl(a, b);
  return abs !== undefined && canonicalUrl(abs, b) === canonicalUrl(b, b);
};

function placeholders(samples: readonly TemplateSample[]): string[] {
  const first = samples[0];
  if (first === undefined) return [];
  return scalarPaths(first.values).flatMap((p) => CHAINS.map((c) => `{${p}${c}}`));
}

/** Index of `part` in `url` where it fills a whole path segment or query value. */
function boundaryIndex(url: string, part: string): number {
  for (let at = url.indexOf(part); at !== -1; at = url.indexOf(part, at + 1)) {
    const before = url[at - 1];
    const after = url[at + part.length];
    if ((before === '/' || before === '=') && (after === undefined || '/?#&'.includes(after)))
      return at;
  }
  return -1;
}

export function deriveTemplate(samples: readonly TemplateSample[]): string | undefined {
  const first = samples[0];
  if (first === undefined) return undefined;
  const all = placeholders(samples);

  for (const ph of all) {
    if (samples.every((s) => same(renderTemplate(ph, s.values), s.url))) return ph;
  }
  const inner: string[] = [];
  const cut: string[] = [];
  for (const ph of all) {
    const part = renderTemplate(ph, first.values);
    if (part === undefined || part.length < 2) continue;
    const at = boundaryIndex(first.url, part);
    if (at === -1) continue;
    inner.push(`${first.url.slice(0, at)}${ph}${first.url.slice(at + part.length)}`);
    if (first.url[at + part.length] === '/') cut.push(`${first.url.slice(0, at)}${ph}`);
  }
  for (const t of inner) {
    if (samples.every((s) => renderTemplate(t, s.values) === s.url)) return t;
  }
  for (const t of cut) {
    if (samples.length < 2) continue;
    const ok = samples.every((s) => {
      const r = renderTemplate(t, s.values);
      return r !== undefined && s.url.startsWith(`${r}/`);
    });
    if (ok) return t;
  }
  return undefined;
}
