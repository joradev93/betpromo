/**
 * Pagination as a rule (D6): two requests to one endpoint that differ in exactly one integer
 * value. The end is the response's own "has next" flag, else its last-page number, else an
 * empty list.
 */
import type { Paging } from '@betpromo/manifest';
import { MAX_PAGES } from '@betpromo/manifest';
import { replayedJson } from './endpoint.ts';
import type { NetworkEntry } from './observation.ts';

type Where = Paging['in'];

function paramsOf(entry: NetworkEntry): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of new URL(entry.request.url).searchParams) out.set(`query:${k}`, v);
  const body = entry.request.body;
  if (body !== undefined && body.trim() !== '') {
    if (body.trim().startsWith('{')) {
      try {
        for (const [k, v] of Object.entries(JSON.parse(body) as Record<string, unknown>)) {
          if (typeof v === 'string' || typeof v === 'number') out.set(`json_body:${k}`, String(v));
        }
      } catch {
        /* not JSON: no body parameters */
      }
    } else {
      for (const [k, v] of new URLSearchParams(body)) out.set(`form_body:${k}`, v);
    }
  }
  return out;
}

const endpointKey = (e: NetworkEntry): string => {
  const u = new URL(e.request.url);
  return `${e.request.method} ${u.origin}${u.pathname}`;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function findField(json: unknown, test: RegExp, kind: 'boolean' | 'number'): string | undefined {
  return findFieldAt(json, test, kind, '', 0);
}

function findFieldAt(
  json: unknown,
  test: RegExp,
  kind: 'boolean' | 'number',
  path: string,
  depth: number,
): string | undefined {
  if (!isRecord(json) || depth > 2) return undefined;
  for (const [k, v] of Object.entries(json)) {
    const p = path === '' ? k : `${path}.${k}`;
    if (typeof v === kind && test.test(k)) return p;
  }
  for (const [k, v] of Object.entries(json)) {
    const found = findFieldAt(v, test, kind, path === '' ? k : `${path}.${k}`, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** A parameter that counts pages. A category, a type or a size is never paging (G4 run 2). */
const PAGE_PARAM =
  /^(page|pageno|pagenumber|pageindex|page_?num|p|offset|skip|start|from|current_?page)$/i;

function jsonOf(entry: NetworkEntry): unknown {
  return (
    replayedJson(entry) ??
    (() => {
      try {
        return JSON.parse(entry.body) as unknown;
      } catch {
        return undefined;
      }
    })()
  );
}

function endOf(json: unknown): Paging['end'] {
  const hasNext = findField(json, /^has_?next/i, 'boolean');
  const lastPage = findField(json, /^(last_?page|total_?pages|pages?_?count)$/i, 'number');
  return hasNext !== undefined
    ? { has_next_at: hasNext }
    : lastPage !== undefined
      ? { last_page_at: lastPage }
      : { empty_list: true };
}

const pageLike = (key: string): boolean => PAGE_PARAM.test(key.split(':').slice(1).join(':'));

export function detectPaging(entries: readonly NetworkEntry[]): Paging | undefined {
  // Two requests to one endpoint that differ only in a page parameter.
  for (const [i, a] of entries.entries()) {
    for (const b of entries.slice(i + 1)) {
      if (endpointKey(a) !== endpointKey(b)) continue;
      const pa = paramsOf(a);
      const pb = paramsOf(b);
      const keys = new Set([...pa.keys(), ...pb.keys()]);
      const differ = [...keys].filter((k) => pa.get(k) !== pb.get(k));
      if (differ.length !== 1) continue;
      const key = differ[0] ?? '';
      if (!pageLike(key)) continue;
      const va = Number(pa.get(key));
      const vb = Number(pb.get(key));
      if (!Number.isInteger(va) || !Number.isInteger(vb)) continue;
      // Page numbers are small and close; a cache-busting timestamp is neither (G4 run 2).
      if (Math.max(va, vb) > 1000 || Math.abs(va - vb) > MAX_PAGES) continue;
      const [where, ...rest] = key.split(':');
      return {
        in: where as Where,
        param: rest.join(':'),
        first: Math.min(va, vb),
        end: endOf(jsonOf(va <= vb ? a : b)),
        max_pages: MAX_PAGES,
      };
    }
  }
  // One request whose answer says a next page exists: the rule follows it (else a replay would
  // read page one only and call it complete).
  for (const e of entries) {
    const json = jsonOf(e);
    const end = endOf(json);
    const more =
      'has_next_at' in end
        ? findField(json, /^has_?next/i, 'boolean') !== undefined &&
          Boolean(
            end.has_next_at
              .split('.')
              .reduce<unknown>((c, k) => (isRecord(c) ? c[k] : undefined), json),
          )
        : false;
    if (!more) continue;
    for (const [key, value] of paramsOf(e)) {
      const v = Number(value);
      if (!pageLike(key) || !Number.isInteger(v) || v > 1000) continue;
      const [where, ...rest] = key.split(':');
      return { in: where as Where, param: rest.join(':'), first: v, end, max_pages: MAX_PAGES };
    }
  }
  return undefined;
}

/** Entries that hit the same endpoint as `entry` (same method, origin and path). */
export function sameEndpoint(
  entries: readonly NetworkEntry[],
  entry: NetworkEntry,
): NetworkEntry[] {
  return entries.filter((e) => endpointKey(e) === endpointKey(entry));
}
