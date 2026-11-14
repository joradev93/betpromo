/**
 * Endpoint sources with named fields (S02 verdict `endpoint`): a declarative map per domain gives
 * the promotion-level fields deterministically. The responses carry no promotion type, so the
 * model classifies components only; it never overrides a mapped field (S03 design 4.1).
 */
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import type { ParseReport } from './extract.ts';
import { extractPromotions } from './extract.ts';
import type { ModelClient } from './model-client.ts';
import { reduceHtml } from './reduce.ts';

export interface EndpointMap {
  /** Dot path to the list of promotions in the response. */
  readonly listAt: string;
  readonly name: string;
  /** Fields whose text (HTML reduced) follows the name in raw_text, in this order. */
  readonly text: readonly string[];
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly termsUrl?: string;
  /** Base for site-relative links. */
  readonly urlBase: string;
}

export const ENDPOINT_MAPS: Readonly<Record<string, EndpointMap>> = {
  'vbet.am': {
    listAt: 'data.data',
    name: 'title',
    text: [],
    endsOn: 'endDate',
    termsUrl: 'href',
    urlBase: 'https://www.vbet.am',
  },
  'totogaming.am': {
    listAt: 'Data',
    name: 'Title',
    text: ['ShortDescription', 'Categories'],
    startsOn: 'StartDate',
    endsOn: 'EndDate',
    termsUrl: 'Url',
    urlBase: 'https://totogaming.am',
  },
  'adjarabet.am': {
    listAt: 'list',
    name: 'title',
    text: ['description'],
    termsUrl: 'route',
    urlBase: 'https://www.adjarabet.am',
  },
};

export interface MappedItem {
  readonly name: string;
  readonly raw_text: string;
  readonly starts_on?: string;
  readonly ends_on?: string;
  readonly terms_url?: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function at(value: unknown, path: string): unknown {
  let current = value;
  for (const key of path.split('.')) current = isRecord(current) ? current[key] : undefined;
  return current;
}

/** Icon-font glyphs (Unicode private use area) are not text. */
const PRIVATE_USE = /[-]/g;

function textOf(value: unknown): string {
  if (typeof value !== 'string') return '';
  const text = value.includes('<') ? reduceHtml(value) : value;
  return text.replace(PRIVATE_USE, '').trim();
}

function dateOf(value: unknown): string | undefined {
  return typeof value === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(value)?.[1] : undefined;
}

function urlOf(value: unknown, base: string): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  try {
    const url = new URL(value.trim(), base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function mapEndpoint(domain: string, json: unknown): MappedItem[] {
  const map = ENDPOINT_MAPS[domain];
  if (map === undefined) throw new Error(`no endpoint map for ${domain}`);
  const list = at(json, map.listAt);
  if (!Array.isArray(list)) throw new Error(`${domain}: no list at ${map.listAt}`);

  return list.filter(isRecord).map((item) => {
    const name = textOf(item[map.name]);
    const lines = [name, ...map.text.map((f) => textOf(item[f]))].filter((l) => l !== '');
    const starts = map.startsOn === undefined ? undefined : dateOf(item[map.startsOn]);
    const ends = map.endsOn === undefined ? undefined : dateOf(item[map.endsOn]);
    const terms = map.termsUrl === undefined ? undefined : urlOf(item[map.termsUrl], map.urlBase);
    return {
      name,
      raw_text: lines.join('\n'),
      ...(starts === undefined ? {} : { starts_on: starts }),
      ...(ends === undefined ? {} : { ends_on: ends }),
      ...(terms === undefined ? {} : { terms_url: terms }),
    };
  });
}

/** The text the model reads for an endpoint: one heading block per mapped item. */
export function endpointText(items: readonly MappedItem[]): string {
  return items.map((i) => `# ${i.raw_text}`).join('\n\n');
}

const nameKey = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

export interface EndpointReport extends ParseReport {
  /** Items the model left out: by the extraction rules, not promotions (guides, features). */
  notPromotions: string[];
}

/**
 * Components from the model, everything else from the mapping. An item the model leaves out is
 * not a promotion (the rules exclude features and guides) and is dropped; a promotion the model
 * names that is not in the response is invented and dropped.
 */
export async function classifyEndpoint(
  items: readonly MappedItem[],
  deps: {
    readonly client: ModelClient;
    readonly verticals: ReadonlySet<Vertical>;
    readonly url: string;
    readonly capturedAt: string;
  },
): Promise<{ promotions: ParsedPromotion[]; report: EndpointReport }> {
  const text = endpointText(items);
  const extracted = await extractPromotions(
    { text, url: deps.url, capturedAt: deps.capturedAt },
    { client: deps.client, verticals: deps.verticals },
  );
  const report: EndpointReport = { ...extracted.report, notPromotions: [] };

  const byName = new Map(extracted.promotions.map((p) => [nameKey(p.name), p] as const));
  const known = new Set(items.map((i) => nameKey(i.name)));
  for (const p of extracted.promotions) {
    if (!known.has(nameKey(p.name))) {
      report.dropped.push({ name: p.name, reasons: ['not in the endpoint response'] });
    }
  }

  const promotions: ParsedPromotion[] = [];
  for (const item of items) {
    const model = byName.get(nameKey(item.name));
    if (model === undefined) {
      report.notPromotions.push(item.name);
      continue;
    }
    const { verticals: _derived, ...fromModel } = model;
    void _derived;
    promotions.push(parsePromotion({ ...fromModel, ...item }));
  }
  return { promotions, report };
}
