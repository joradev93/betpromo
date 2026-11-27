/**
 * A local competitor site for S08 integration tests, served on 127.0.0.1 (no real site): a
 * sports list endpoint, a casino list endpoint and one HTML page per promotion. Tests change it
 * between scans (add a promotion, break a page) and read what was requested.
 *
 * The parser is S03's job and S03 is blocked, so `recordedParser` stands in: it answers with the
 * promotions written for each item page's URL and throws for any other page — so a test fails if
 * logic is ever read from a list.
 */
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import { makePromotion } from '@betpromo/identity/test-support';
import type { Parser } from '@betpromo/parser';
import type { FixtureRequest } from '../../../../tests/support/fixture-server.ts';
import { startFixtureServer } from '../../../../tests/support/fixture-server.ts';

export interface SitePromo {
  readonly slug: string;
  readonly title: string;
  readonly vertical: Extract<Vertical, 'sports' | 'casino'>;
  /** What the promotion's own page states, and what the stand-in parser returns for it. */
  readonly promotion: ParsedPromotion;
  /** The lists that show it; its own vertical's list when absent. */
  readonly lists?: readonly SitePromo['vertical'][];
}

export function promo(slug: string, title: string, vertical: SitePromo['vertical']): SitePromo {
  return {
    slug,
    title,
    vertical,
    promotion: makePromotion({
      name: title,
      description: `${title}: full terms on this page.`,
      components:
        vertical === 'sports'
          ? [{ vertical: 'sports', answers: { effect: 'better_odds', attaches_to: 'selection' } }]
          : [{ vertical: 'casino', answers: { effect: 'share_back' } }],
    }),
  };
}

export const LEARNED_AT = '2026-11-16T09:00:00.000Z';

export interface TestSite {
  readonly origin: string;
  readonly requests: FixtureRequest[];
  /** The site manifest as S07 would store it (raw JSON, validated by the scan). */
  manifest(over?: { learned_at?: string; listTier?: string }): Record<string, unknown>;
  setPromos(promos: readonly SitePromo[]): void;
  failItem(slug: string, failing?: boolean): void;
  /** The promotion's own page answers with a redirect to `to` (a path); undefined stops it. */
  redirectItem(slug: string, to: string | undefined): void;
  failList(vertical: SitePromo['vertical'], failing?: boolean): void;
  /** Only browsers (user-agent with "Mozilla") get the sports list. */
  browserOnlySportsList(on?: boolean): void;
  readonly parser: Parser;
  /** Item-page URLs the parser was called for, in order. */
  readonly parsed: string[];
  close(): Promise<void>;
}

/** The site manifest as S07 would store it (raw JSON; the scan validates it). */
export function siteManifest(
  origin: string,
  promos: readonly SitePromo[],
  over: { learned_at?: string; listTier?: string } = {},
): Record<string, unknown> {
  const list = (vertical: SitePromo['vertical'], tier: string): Record<string, unknown> => ({
    id: vertical,
    page_url: `${origin}/promotions/${vertical}`,
    vertical,
    tier,
    request: {
      method: 'POST',
      url: `${origin}/api/${vertical}`,
      body: '{}',
      content_type: 'application/json',
    },
    items: { kind: 'json', list_at: 'items', key_at: 'slug', name_at: 'title' },
    item: {
      page_url: `${origin}/promo/{slug}`,
      fetch: {
        tier: 'ssr',
        request: { method: 'GET', url: `${origin}/promo/{slug}` },
        content: { kind: 'html' },
      },
    },
    observed_count: promos.filter((p) => p.vertical === vertical).length,
    patterns: [],
  });
  return {
    version: 1,
    domain: '127.0.0.1',
    learned_at: over.learned_at ?? LEARNED_AT,
    lists: [list('sports', over.listTier ?? 'endpoint'), list('casino', 'endpoint')],
    scope: ['sports', 'casino'],
    skipped: [],
    no_own_page: [],
    log: [],
  };
}

export const listBody = (promos: readonly SitePromo[], vertical: string): string =>
  JSON.stringify({
    items: promos
      .filter((p) => (p.lists ?? [p.vertical]).includes(vertical as SitePromo['vertical']))
      .map((p) => ({ slug: p.slug, title: p.title })),
  });

/** The stand-in parser: the written promotions of an item page; any other page throws. */
export function siteParser(
  origin: string,
  promos: () => readonly SitePromo[],
  parsed: string[] = [],
): Parser {
  return (page) => {
    const p = promos().find((x) => page.url === `${origin}/promo/${x.slug}`);
    if (p === undefined) {
      return Promise.reject(new Error(`parser called for a non-item page ${page.url}`));
    }
    parsed.push(page.url);
    return Promise.resolve([p.promotion]);
  };
}

export const pageHtml = (p: SitePromo): string =>
  `<html><body><h1>${p.title}</h1><p>${p.title}: full terms on this page.</p></body></html>`;

export async function startTestSite(initial: readonly SitePromo[]): Promise<TestSite> {
  let promos = [...initial];
  const failingItems = new Set<string>();
  const redirects = new Map<string, string>();
  const failingLists = new Set<string>();
  let browserOnly = false;
  const parsed: string[] = [];

  const site = await startFixtureServer((req) => {
    if (req.path === '/') return { type: 'text/html', body: '<html><body>Home</body></html>' };
    for (const vertical of ['sports', 'casino'] as const) {
      if (req.method === 'POST' && req.path === `/api/${vertical}`) {
        if (failingLists.has(vertical)) return { status: 503, type: 'text/plain', body: 'down' };
        if (
          vertical === 'sports' &&
          browserOnly &&
          !String(req.headers['user-agent'] ?? '').includes('Mozilla')
        )
          return { status: 403, type: 'text/plain', body: 'Forbidden' };
        return { type: 'application/json', body: listBody(promos, vertical) };
      }
    }
    const page = /^\/promotions\/(sports|casino)$/.exec(req.path);
    if (page !== null) {
      return {
        type: 'text/html',
        body: `<html><body><h1>${page[1] ?? ''} promotions</h1></body></html>`,
      };
    }
    const m = /^\/promo\/([a-z0-9-]+)$/.exec(req.path);
    const p = m === null ? undefined : promos.find((x) => x.slug === m[1]);
    if (p === undefined) return undefined;
    if (failingItems.has(p.slug)) return { status: 500, type: 'text/plain', body: 'error' };
    const to = redirects.get(p.slug);
    if (to !== undefined) return { status: 302, location: to, type: 'text/plain', body: '' };
    return { type: 'text/html', body: pageHtml(p) };
  });

  const parser = siteParser(site.origin, () => promos, parsed);

  return {
    origin: site.origin,
    requests: site.requests,
    manifest: (over = {}) => siteManifest(site.origin, promos, over),
    setPromos: (next) => {
      promos = [...next];
    },
    failItem: (slug, failing = true) => {
      if (failing) failingItems.add(slug);
      else failingItems.delete(slug);
    },
    redirectItem: (slug, to) => {
      if (to === undefined) redirects.delete(slug);
      else redirects.set(slug, to);
    },
    failList: (vertical, failing = true) => {
      if (failing) failingLists.add(vertical);
      else failingLists.delete(vertical);
    },
    browserOnlySportsList: (on = true) => {
      browserOnly = on;
    },
    parser,
    parsed,
    close: site.close,
  };
}
