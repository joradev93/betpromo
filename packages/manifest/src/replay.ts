/**
 * Replaying a manifest: fetch a list (following its pagination rule, D6), run the item rule, and
 * plan one fetch per promotion's own page. The fetch itself is injected, so the extension, the
 * worker and the tests share this one implementation.
 *
 * A list that did not load completely has no count (em-dash, never zero: CLAUDE.md rule 6).
 */
import type { ExtractedItem, Unrendered } from './items.ts';
import { extractItemsReport } from './items.ts';
import type {
  ItemContent,
  ListResource,
  Paging,
  RequestSpec,
  SiteManifest,
  Tier,
  Vertical,
} from './schema.ts';
import { valueAt } from './template.ts';
import { canonicalUrl } from './urls.ts';

/**
 * One request. `url` is the final URL after redirects; absent when the fetcher cannot tell (the
 * extension's page fetch). The worker uses it to see an item page that was sent elsewhere.
 */
export type Fetcher = (req: RequestSpec) => Promise<{ status: number; body: string; url?: string }>;
export type Wait = (ms: number) => Promise<void>;

/** Spacing between two requests to one site (S02 practice; S08 owns the real schedule). */
export const REQUEST_GAP_MS = 1000;

export type ListResult =
  | {
      readonly list_id: string;
      readonly complete: true;
      readonly count: number;
      readonly items: ExtractedItem[];
      readonly unrendered: Unrendered[];
      readonly pages: number;
    }
  | {
      readonly list_id: string;
      readonly complete: false;
      readonly items: ExtractedItem[];
      readonly unrendered: Unrendered[];
      readonly pages: number;
      readonly reason: string;
      /**
       * `rule`: the manifest's own rule stopped the read (the page limit, a paging rule that does
       * not fit the request); reading the same list another way cannot help. `response`: what came
       * back was missing or unusable.
       */
      readonly cause: 'response' | 'rule';
    };

export interface ItemFetch {
  readonly list_id: string;
  readonly key: string;
  readonly name?: string;
  readonly page_url: string;
  readonly tier: Tier;
  readonly request: RequestSpec;
  readonly content: ItemContent;
}

const realWait: Wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The request for page `page` of a paginated list. */
export function pageRequest(base: RequestSpec, paging: Paging, page: number): RequestSpec {
  switch (paging.in) {
    case 'query': {
      const url = new URL(base.url);
      url.searchParams.set(paging.param, String(page));
      return { ...base, url: url.href };
    }
    case 'form_body': {
      const params = new URLSearchParams(base.body ?? '');
      params.set(paging.param, String(page));
      return { ...base, body: params.toString() };
    }
    case 'json_body': {
      const body = JSON.parse(base.body ?? '{}') as Record<string, unknown>;
      body[paging.param] = page;
      return { ...base, body: JSON.stringify(body) };
    }
  }
}

function hasNext(paging: Paging, body: string, found: number, page: number): boolean {
  if ('empty_list' in paging.end) return found > 0;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return false;
  }
  if ('has_next_at' in paging.end) return Boolean(valueAt(parsed, paging.end.has_next_at));
  const last = Number(valueAt(parsed, paging.end.last_page_at));
  return Number.isFinite(last) && page < last;
}

export async function replayList(
  list: ListResource,
  fetcher: Fetcher,
  wait: Wait = realWait,
): Promise<ListResult> {
  const items: ExtractedItem[] = [];
  const unrendered: Unrendered[] = [];
  const seen = new Set<string>();
  const paging = list.paging;
  // A list without paging is one request; its page number is never sent.
  const first = paging === undefined ? 1 : paging.first;
  const last = paging === undefined ? first : first + paging.max_pages - 1;
  const incomplete = (
    reason: string,
    pages: number,
    cause: 'response' | 'rule' = 'response',
  ): ListResult => ({
    list_id: list.id,
    complete: false,
    items,
    unrendered,
    pages,
    reason,
    cause,
  });

  for (let page = first, pages = 0; page <= last; page += 1) {
    if (pages > 0) await wait(REQUEST_GAP_MS);
    let request: RequestSpec;
    try {
      request = paging === undefined ? list.request : pageRequest(list.request, paging, page);
    } catch {
      return incomplete('the paging rule does not fit the request body', pages, 'rule');
    }
    let response: { status: number; body: string };
    try {
      response = await fetcher(request);
    } catch (e) {
      return incomplete(`request failed: ${e instanceof Error ? e.message : String(e)}`, pages);
    }
    pages += 1;
    if (response.status >= 400) return incomplete(`HTTP ${response.status}`, pages);
    let found: ExtractedItem[];
    try {
      const report = extractItemsReport(list, response.body);
      found = report.items;
      unrendered.push(...report.unrendered);
    } catch (e) {
      return incomplete(e instanceof Error ? e.message : String(e), pages);
    }
    // A list that shows no promotion at all is a block page, an empty body or a moved list —
    // never a complete count of 0 (CLAUDE.md rule 6; decision 39 would remove everything).
    if (found.length === 0 && items.length === 0)
      return incomplete('no promotions found in the list', pages);
    for (const item of found) {
      const key = canonicalUrl(item.page_url, list.page_url);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
    if (paging === undefined || !hasNext(paging, response.body, found.length, page)) {
      return { list_id: list.id, complete: true, count: items.length, items, unrendered, pages };
    }
  }
  return incomplete(`page limit ${paging?.max_pages ?? 1} reached`, paging?.max_pages ?? 1, 'rule');
}

/**
 * Replays every list of a site. A `browser`-tier list is read only with `browser` (a fetcher that
 * renders the page); without one it is incomplete, never read from the raw page.
 */
export async function replaySite(
  m: SiteManifest,
  fetcher: Fetcher,
  wait: Wait = realWait,
  browser?: Fetcher,
): Promise<ListResult[]> {
  const results: ListResult[] = [];
  for (const [n, list] of m.lists.entries()) {
    if (n > 0) await wait(REQUEST_GAP_MS);
    if (list.tier === 'browser' && browser === undefined) {
      results.push({
        list_id: list.id,
        complete: false,
        items: [],
        unrendered: [],
        pages: 0,
        reason: 'the list needs a browser',
        cause: 'response',
      });
      continue;
    }
    results.push(
      await replayList(
        list,
        list.tier === 'browser' && browser !== undefined ? browser : fetcher,
        wait,
      ),
    );
  }
  return results;
}

/** Every promotion of a site once (a promotion listed by two tabs is one), in list order. */
export function siteItems(results: readonly ListResult[]): ExtractedItem[] {
  const seen = new Set<string>();
  const out: ExtractedItem[] = [];
  for (const r of results) {
    for (const i of r.items) {
      const key = canonicalUrl(i.page_url, i.page_url);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(i);
    }
  }
  return out;
}

/**
 * One fetch per promotion's own page, in list order, each once. With `active`, a promotion of a
 * vertical the operator does not run is not fetched (decision 18); `multi` is always kept.
 */
export function planItemFetches(
  results: readonly ListResult[],
  active?: ReadonlySet<Vertical>,
): ItemFetch[] {
  const listOf = new Map<string, string>();
  for (const r of results)
    for (const i of r.items) if (!listOf.has(i.page_url)) listOf.set(i.page_url, r.list_id);
  return siteItems(results)
    .filter((i) => active === undefined || i.vertical === 'multi' || active.has(i.vertical))
    .map((i) => ({
      list_id: listOf.get(i.page_url) ?? '',
      key: i.key,
      ...(i.name === undefined ? {} : { name: i.name }),
      page_url: i.page_url,
      tier: i.fetch.tier,
      request: i.fetch.request,
      content: i.fetch.content,
    }));
}
