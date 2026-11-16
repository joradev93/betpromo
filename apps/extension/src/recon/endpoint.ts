/**
 * The list endpoint (D3): a JSON response that replays with no cookies and holds an array whose
 * entries identify the promotion pages seen in the browser (links or opened cards).
 */
import type { NetworkEntry } from './observation.ts';
import { identifies } from './identify.ts';

export interface ListEndpoint {
  readonly entry: NetworkEntry;
  readonly list_at: string;
  readonly key_at: string;
  /** Each identified page with the entry that identifies it. */
  readonly matches: readonly { readonly url: string; readonly values: Record<string, unknown> }[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The body of a response that replayed with no cookies, parsed; undefined otherwise. */
export function replayedJson(entry: NetworkEntry): unknown {
  if (entry.replay === undefined || entry.replay.status >= 400) return undefined;
  try {
    return JSON.parse(entry.replay.body);
  } catch {
    return undefined;
  }
}

/** Every array of objects in a JSON document, with its dot path (depth ≤ 4). */
export function arraysIn(json: unknown): { path: string; items: Record<string, unknown>[] }[] {
  return arraysAt(json, '', 0);
}

function arraysAt(
  json: unknown,
  path: string,
  depth: number,
): { path: string; items: Record<string, unknown>[] }[] {
  if (depth > 4) return [];
  if (Array.isArray(json)) {
    const items = json.filter(isRecord);
    return items.length > 0 && path !== '' ? [{ path, items }] : [];
  }
  if (!isRecord(json)) return [];
  return Object.entries(json).flatMap(([k, v]) =>
    arraysAt(v, path === '' ? k : `${path}.${k}`, depth + 1),
  );
}

/** Scalar fields of an object, as dot paths (depth ≤ 2). */
export function scalarPaths(obj: Record<string, unknown>): string[] {
  return scalarPathsAt(obj, '', 0);
}

function scalarPathsAt(obj: Record<string, unknown>, prefix: string, depth: number): string[] {
  return Object.entries(obj).flatMap(([k, v]) => {
    const path = prefix === '' ? k : `${prefix}.${k}`;
    if (typeof v === 'string' || typeof v === 'number') return [path];
    return isRecord(v) && depth < 1 ? scalarPathsAt(v, path, depth + 1) : [];
  });
}

const valueAtPath = (obj: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((cur, k) => (isRecord(cur) ? cur[k] : undefined), obj);

const endpointOf = (e: NetworkEntry): string => {
  const u = new URL(e.request.url);
  return `${e.request.method} ${u.origin}${u.pathname}`;
};

const parsedBody = (e: NetworkEntry): unknown => {
  try {
    return JSON.parse(e.body);
  } catch {
    return undefined;
  }
};

/**
 * The recorded JSON responses worth repeating without cookies (I1): those whose own body already
 * identifies at least one card. Configuration and translation calls are never replayed.
 */
export function replayCandidates(
  entries: readonly NetworkEntry[],
  identifiers: readonly string[],
): NetworkEntry[] {
  return entries.filter((e) => {
    if (e.status >= 400) return false;
    const json = parsedBody(e);
    if (json === undefined) return false;
    // Worth a replay: one field whose values identify at least two different cards (a key).
    return arraysIn(json).some(({ items }) => {
      const fields = new Set(items.flatMap((i) => scalarPaths(i)));
      return [...fields].some((p) => {
        const keys = new Set<string>();
        for (const url of identifiers) {
          const hit = items.find((i) => identifies(valueAtPath(i, p), url));
          if (hit !== undefined) keys.add(String(valueAtPath(hit, p)));
        }
        return keys.size >= 2;
      });
    });
  });
}

/**
 * The list endpoint whose entries identify the cards. All pages of one endpoint are scored
 * together (C1): after scrolling, the page shows every card while each response holds one page.
 */
export function findListEndpoint(
  network: readonly NetworkEntry[],
  identifiers: readonly string[],
): ListEndpoint | undefined {
  const need = Math.max(2, Math.ceil(identifiers.length * 0.8));
  const groups = new Map<
    string,
    { entry: NetworkEntry; path: string; items: Record<string, unknown>[] }
  >();
  for (const entry of network) {
    const json = replayedJson(entry);
    if (json === undefined) continue;
    for (const { path, items } of arraysIn(json)) {
      const key = `${endpointOf(entry)}|${path}`;
      const group = groups.get(key);
      if (group === undefined) groups.set(key, { entry, path, items: [...items] });
      else group.items.push(...items);
    }
  }
  let best: (ListEndpoint & { score: number; size: number }) | undefined;
  for (const { entry, path, items } of groups.values()) {
    const fields = new Set(items.flatMap((i) => scalarPaths(i)));
    for (const field of fields) {
      const matches: { url: string; values: Record<string, unknown> }[] = [];
      const keys = new Set<string>();
      for (const url of identifiers) {
        const hit = items.find((i) => identifies(valueAtPath(i, field), url));
        if (hit === undefined) continue;
        matches.push({ url, values: hit });
        keys.add(String(valueAtPath(hit, field)));
      }
      // A key tells promotions apart: one value matching every page (a settings entry whose text
      // is "promotions", a segment of every address) is not a key (G4 run 2 on vbet.am).
      if (matches.length < need || keys.size < need) continue;
      const better =
        best === undefined ||
        matches.length > best.score ||
        (matches.length === best.score && items.length < best.size);
      if (better)
        best = {
          entry,
          list_at: path,
          key_at: field,
          matches,
          score: matches.length,
          size: items.length,
        };
    }
  }
  if (best === undefined) return undefined;
  return { entry: best.entry, list_at: best.list_at, key_at: best.key_at, matches: best.matches };
}
