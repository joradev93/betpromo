/**
 * How a promotion's own page is read (D3 at item level): its text in the raw page → ssr; in a JSON
 * response that replays with no cookies → endpoint, with the fields that carry it; neither →
 * browser. With no item visited, the honest answer is browser (S08 may promote it later).
 */
import type { ItemTarget } from '@betpromo/manifest';
import { absoluteUrl, canonicalUrl, labelText, renderTemplate } from '@betpromo/manifest';
import { parse } from 'node-html-parser';
import type { TemplateSample } from './derive.ts';
import { deriveTemplate } from './derive.ts';
import { replayedJson, scalarPaths } from './endpoint.ts';
import type { ItemVisit } from './observation.ts';

type Fetch = ItemTarget['fetch'];

const norm = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ').trim();

/** The lines that prove a page's text: up to three of at least 12 characters. */
export function proofLines(visit: ItemVisit): string[] {
  return visit.text_lines
    .map(norm)
    .filter((l) => l.length >= 12)
    .slice(0, 3);
}

function rawHolds(visit: ItemVisit, lines: readonly string[]): boolean {
  if (visit.raw.status >= 400) return false;
  const text = norm(parse(visit.raw.body).structuredText);
  return lines.every((l) => text.includes(l));
}

const valueAtPath = (obj: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (cur, k) =>
        typeof cur === 'object' && cur !== null && !Array.isArray(cur)
          ? (cur as Record<string, unknown>)[k]
          : undefined,
      obj,
    );

export function classifyItem(
  visits: readonly ItemVisit[],
  pageTemplate: string,
  valuesFor: (url: string) => Record<string, unknown> | undefined,
): Fetch {
  const browser: Fetch = {
    tier: 'browser',
    request: { method: 'GET', url: pageTemplate },
    content: { kind: 'html' },
  };
  const proven = visits.map((v) => ({ v, lines: proofLines(v) })).filter((x) => x.lines.length > 0);
  if (proven.length > 0 && proven.every(({ v, lines }) => rawHolds(v, lines))) {
    // The visited page may be a frame inside the item page (G4: adjarabet's terms live in
    // promos.www.adjarabet.am/<route>/): then the fetch address is learned from the visits.
    const onItemPage = proven.every(({ v }) => {
      const values = valuesFor(v.url);
      const page = values === undefined ? undefined : renderTemplate(pageTemplate, values);
      const abs = page === undefined ? undefined : absoluteUrl(page, v.url);
      return abs !== undefined && canonicalUrl(abs, v.url) === canonicalUrl(v.url, v.url);
    });
    const url = onItemPage
      ? pageTemplate
      : deriveTemplate(
          proven.flatMap(({ v }) => {
            const values = valuesFor(v.url);
            return values === undefined ? [] : [{ url: v.url, values }];
          }),
        );
    if (url !== undefined)
      return { tier: 'ssr', request: { method: 'GET', url }, content: { kind: 'html' } };
  }

  const samples: TemplateSample[] = [];
  let fields: string[] | undefined;
  let method: 'GET' | 'POST' = 'GET';
  let contentType: string | undefined;
  for (const { v, lines } of proven) {
    const values = valuesFor(v.url);
    for (const entry of v.network) {
      const json = replayedJson(entry);
      if (json === undefined || typeof json !== 'object' || json === null) continue;
      const carrying = scalarPaths(json as Record<string, unknown>).filter((p) => {
        const value = valueAtPath(json, p);
        return typeof value === 'string' && lines.some((l) => norm(labelText(value)).includes(l));
      });
      if (carrying.length === 0) continue;
      fields ??= carrying;
      method = entry.request.method;
      contentType = entry.request.content_type;
      if (values !== undefined) samples.push({ url: entry.request.url, values });
      break;
    }
  }
  const url = deriveTemplate(samples);
  if (fields === undefined || url === undefined) return browser;
  return {
    tier: 'endpoint',
    request: { method, url, ...(contentType === undefined ? {} : { content_type: contentType }) },
    content: { kind: 'json', fields },
  };
}
