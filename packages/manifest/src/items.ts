/**
 * The item rule run on a list body (owner decisions D4, D5): every promotion the list holds today,
 * with the link to its own page and the request that fetches it. The rule is stored, never the
 * URLs, so a promotion added tomorrow is found tomorrow.
 */
import type { Vertical } from '@betpromo/domain';
import { parse } from 'node-html-parser';
import type { ItemContent, ListResource, RequestSpec, Tier } from './schema.ts';
import { renderTemplate, valueAt } from './template.ts';
import { labelText } from './text.ts';
import { absoluteUrl, bareHost, canonicalUrl, inDomain } from './urls.ts';
import { verticalOf } from './verticals.ts';

export interface ExtractedItem {
  readonly key: string;
  readonly name?: string;
  readonly vertical: Vertical;
  /** Absolute; compare with canonicalUrl. */
  readonly page_url: string;
  readonly fetch: {
    readonly tier: Tier;
    readonly request: RequestSpec;
    readonly content: ItemContent;
  };
}

export interface Unrendered {
  readonly key: string;
  readonly name?: string;
  readonly reason: 'no page URL' | 'no fetch URL' | 'outside domain';
}

export interface ItemsReport {
  readonly items: ExtractedItem[];
  readonly unrendered: Unrendered[];
}

type ListDef = Pick<ListResource, 'items' | 'item' | 'vertical' | 'page_url'>;

interface Candidate {
  readonly key: string;
  readonly name?: string;
  readonly label?: string;
  readonly values: unknown;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const scalarText = (v: unknown): string | undefined =>
  typeof v === 'string' || typeof v === 'number' ? labelText(String(v)) : undefined;

function jsonCandidates(
  source: Extract<ListDef['items'], { kind: 'json' }>,
  body: string,
): Candidate[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new Error('list body is not JSON');
  }
  const list = valueAt(parsed, source.list_at);
  if (!Array.isArray(list)) throw new Error(`no list at ${source.list_at}`);
  return list.filter(isRecord).map((entry) => {
    const name =
      source.name_at === undefined ? undefined : scalarText(valueAt(entry, source.name_at));
    const label =
      source.vertical_at === undefined ? undefined : scalarText(valueAt(entry, source.vertical_at));
    return {
      key: scalarText(valueAt(entry, source.key_at)) ?? '',
      ...(name ? { name } : {}),
      ...(label ? { label } : {}),
      values: entry,
    };
  });
}

/** The elements' `href`, else `data-href`, else `data-url` (cards are often buttons). */
function linkCandidates(selector: string, body: string, base: string): Candidate[] {
  const out: Candidate[] = [];
  for (const a of parse(body).querySelectorAll(selector)) {
    const raw =
      a.getAttribute('href') ?? a.getAttribute('data-href') ?? a.getAttribute('data-url') ?? '';
    const href = absoluteUrl(raw, base);
    if (href === undefined) continue;
    const name = labelText(a.textContent);
    out.push({ key: href, ...(name ? { name } : {}), values: { href } });
  }
  return out;
}

function regexCandidates(
  source: Extract<ListDef['items'], { kind: 'text_regex' }>,
  body: string,
): Candidate[] {
  const re = new RegExp(source.regex.normalize('NFC'), 'gu');
  const out: Candidate[] = [];
  for (const m of body.normalize('NFC').matchAll(re)) {
    const groups = m.groups ?? {};
    out.push({ key: groups[source.key_group] ?? '', values: groups });
  }
  return out;
}

export function extractItemsReport(list: ListDef, body: string): ItemsReport {
  const source = list.items;
  const candidates =
    source.kind === 'json'
      ? jsonCandidates(source, body)
      : source.kind === 'html_links'
        ? linkCandidates(source.selector, body, list.page_url)
        : regexCandidates(source, body);

  const domain = bareHost(new URL(list.page_url).hostname);
  const items: ExtractedItem[] = [];
  const unrendered: Unrendered[] = [];
  const seen = new Set<string>();
  const target = list.item;

  for (const c of candidates) {
    const who = { key: c.key, ...(c.name === undefined ? {} : { name: c.name }) };
    const rendered = renderTemplate(target.page_url, c.values);
    const page = rendered === undefined ? undefined : absoluteUrl(rendered, list.page_url);
    if (page === undefined) {
      unrendered.push({ ...who, reason: 'no page URL' });
      continue;
    }
    const fetchRendered = renderTemplate(target.fetch.request.url, c.values);
    const fetchUrl =
      fetchRendered === undefined ? undefined : absoluteUrl(fetchRendered, list.page_url);
    if (fetchUrl === undefined) {
      unrendered.push({ ...who, reason: 'no fetch URL' });
      continue;
    }
    if (!inDomain(page, domain) || !inDomain(fetchUrl, domain)) {
      unrendered.push({ ...who, reason: 'outside domain' });
      continue;
    }
    const canonical = canonicalUrl(page, list.page_url);
    if (seen.has(canonical)) continue;
    seen.add(canonical);

    const body =
      target.fetch.request.body === undefined
        ? undefined
        : renderTemplate(target.fetch.request.body, c.values);
    const request: RequestSpec = {
      method: target.fetch.request.method,
      url: fetchUrl,
      ...(body === undefined ? {} : { body }),
      ...(target.fetch.request.content_type === undefined
        ? {}
        : { content_type: target.fetch.request.content_type }),
    };
    items.push({
      ...who,
      vertical: (c.label === undefined ? undefined : verticalOf(c.label)) ?? list.vertical,
      page_url: page,
      fetch: { tier: target.fetch.tier, request, content: target.fetch.content },
    });
  }
  return { items, unrendered };
}

export function extractItems(list: ListDef, body: string): ExtractedItem[] {
  return extractItemsReport(list, body).items;
}
