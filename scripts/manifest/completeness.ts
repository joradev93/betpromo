/**
 * Acquisition completeness (gate G7, owner decision D13): the share of the owner's same-day list
 * that a replay of the manifest found. Matched by URL first, else by normalised name; each item
 * matches one entry at most. Extras are listed, never counted in.
 */
import { normaliseName } from '@betpromo/identity';
import { canonicalUrl } from '@betpromo/manifest';
import type { HumanEntry, RunItem } from './records.ts';

export interface Completeness {
  readonly matched: number;
  readonly total: number;
  readonly ratio: number;
  readonly missing: HumanEntry[];
  readonly extras: RunItem[];
}

export function completeness(
  human: readonly HumanEntry[],
  items: readonly RunItem[],
  base: string,
): Completeness {
  const free = new Set(items.map((_, i) => i));
  const missing: HumanEntry[] = [];
  const byUrl = (url: string): number | undefined =>
    [...free].find((i) => canonicalUrl(items[i]?.page_url ?? '', base) === canonicalUrl(url, base));
  const byName = (name: string): number | undefined =>
    [...free].find((i) => {
      const n = items[i]?.name;
      return n !== undefined && normaliseName(n) === normaliseName(name);
    });
  for (const entry of human) {
    const hit =
      (entry.url === undefined ? undefined : byUrl(entry.url)) ??
      (entry.name === undefined ? undefined : byName(entry.name));
    if (hit === undefined) missing.push(entry);
    else free.delete(hit);
  }
  const matched = human.length - missing.length;
  return {
    matched,
    total: human.length,
    ratio: human.length === 0 ? 1 : matched / human.length,
    missing,
    extras: items.filter((_, i) => free.has(i)),
  };
}
