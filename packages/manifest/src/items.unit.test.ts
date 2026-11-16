/**
 * Item extraction against the real corpus. Expected values come from the S02 verdicts
 * (fixtures/probe/verdicts.md) and from the fixtures' own JSON and meta.json, read here with a
 * plain JSON.parse — never from extractItems output.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ListResource } from './schema.ts';
import { extractItems, extractItemsReport } from './items.ts';
import { canonicalUrl } from './urls.ts';

const FIXTURES = fileURLToPath(new URL('../../../fixtures/', import.meta.url));
const read = (rel: string): string => readFileSync(join(FIXTURES, rel), 'utf8');
const json = (rel: string): Record<string, unknown> =>
  JSON.parse(read(rel)) as Record<string, unknown>;

type ListDef = Pick<ListResource, 'items' | 'item' | 'vertical' | 'page_url'>;

const VBET: ListDef = {
  page_url: 'https://www.vbet.am/hy/promotions/all',
  vertical: 'multi',
  items: { kind: 'json', list_at: 'data.data', key_at: 'id', name_at: 'title' },
  item: {
    page_url: 'https://www.vbet.am/hy/promotions/all/{id}',
    fetch: {
      tier: 'endpoint',
      request: {
        method: 'GET',
        url: 'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions/{id}?use_webp=1&platform=0&with_meta=1&country=AM',
      },
      content: { kind: 'json', fields: ['data.title', 'data.content'] },
    },
  },
};

const TOTO: ListDef = {
  page_url: 'https://totogaming.am/hy/promotions/all',
  vertical: 'multi',
  items: { kind: 'json', list_at: 'Data', key_at: 'Url', vertical_at: 'Categories' },
  item: {
    page_url: '{Url}',
    fetch: { tier: 'ssr', request: { method: 'GET', url: '{Url}' }, content: { kind: 'html' } },
  },
};

const ADJARA: ListDef = {
  page_url: 'https://www.adjarabet.am/en?modal=promotions&selectedCategory=7',
  vertical: 'multi',
  items: { kind: 'json', list_at: 'list', key_at: 'route', name_at: 'title' },
  item: {
    page_url: 'https://promos.www.adjarabet.am/{route|last_segment|lower}/?lang=en&device=desktop',
    fetch: {
      tier: 'ssr',
      request: {
        method: 'GET',
        url: 'https://promos.www.adjarabet.am/{route|last_segment|lower}/?lang=en&device=desktop',
      },
      content: { kind: 'html' },
    },
  },
};

const DAZN: ListDef = {
  page_url: 'https://www.daznbet.fr/promotions',
  vertical: 'multi',
  items: { kind: 'html_links', selector: '.gallery-wrapper-container a[href]' },
  item: {
    page_url: '{href}',
    fetch: { tier: 'ssr', request: { method: 'GET', url: '{href}' }, content: { kind: 'html' } },
  },
};

describe('extractItems — vbet.am list endpoint', () => {
  const body = read('vbet.am-2026-11-14/response.json');
  const entries = (json('vbet.am-2026-11-14/response.json')['data'] as { data: { id?: unknown }[] })
    .data;

  it('finds one item per entry with an id, keyed by the id', () => {
    const items = extractItems(VBET, body);
    expect(items.map((i) => i.key)).toEqual(
      entries.filter((e) => e.id !== undefined).map((e) => String(e.id)),
    );
  });

  it('builds the item endpoint request of the S02 verdict', () => {
    const first = extractItems(VBET, body)[0];
    expect(first?.fetch.request).toEqual({
      method: 'GET',
      url: 'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions/1100815?use_webp=1&platform=0&with_meta=1&country=AM',
    });
    expect(first?.fetch.tier).toBe('endpoint');
    expect(first?.name).toMatch(/^MERCEDES-BENZ GLS 450/);
  });

  it('finds a promotion appended to the list (phase test: a rule, not a stored list)', () => {
    const data = JSON.parse(body) as { data: { data: unknown[] } };
    data.data.data.push({ id: 9999999, title: 'Test' });
    const items = extractItems(VBET, JSON.stringify(data));
    expect(items).toHaveLength(extractItems(VBET, body).length + 1);
    expect(items.at(-1)?.key).toBe('9999999');
    expect(items.at(-1)?.name).toBe('Test');
  });
});

describe('extractItems — totogaming.am list endpoint', () => {
  const body = read('totogaming.am-2026-11-14/response.json');
  const data = json('totogaming.am-2026-11-14/response.json')['Data'] as {
    Url: string;
    Categories: string;
  }[];

  it('follows every Url of the response, canonical and without duplicates', () => {
    const items = extractItems(TOTO, body);
    const expected = [...new Set(data.map((d) => canonicalUrl(d.Url, TOTO.page_url)))];
    expect(items.map((i) => canonicalUrl(i.page_url, TOTO.page_url))).toEqual(expected);
  });

  it('reads the vertical from the category text', () => {
    // Category labels as the response states them (positions in Data): 0 Կազինո, 2 Live Կազինո,
    // 9 Սպորտ, 11 Վիրտուալ Սպորտ (virtual sport), 10 Բոլորը (all) with several categories.
    const items = extractItems(TOTO, body);
    const byUrl = new Map(items.map((i) => [canonicalUrl(i.page_url, TOTO.page_url), i]));
    const verticalAt = (n: number): unknown =>
      byUrl.get(canonicalUrl(data[n]?.Url ?? '', TOTO.page_url))?.vertical;
    expect(verticalAt(0)).toBe('casino');
    expect(verticalAt(2)).toBe('live_casino');
    expect(verticalAt(9)).toBe('sports');
    expect(verticalAt(11)).toBe('virtuals');
    expect(verticalAt(10)).toBe('multi');
  });
});

describe('extractItems — adjarabet.am list endpoint', () => {
  it('renders the iframe item page of each route (S02 item URL among them)', () => {
    const items = extractItems(ADJARA, read('adjarabet.am-2026-11-14/response.json'));
    expect(items).toHaveLength(4);
    expect(items.map((i) => i.page_url)).toContain(
      'https://promos.www.adjarabet.am/turbo-start/?lang=en&device=desktop',
    );
  });
});

describe('extractItems — daznbet.fr server-rendered list', () => {
  const html = read('daznbet.fr-2026-11-13/page.html');
  const itemUrls = readdirSync(FIXTURES)
    .filter((d) => /^daznbet\.fr-2026-11-1[34]-\d+$/.test(d))
    .map((d) => json(`${d}/meta.json`)['url'] as string)
    .map((u) => canonicalUrl(u, DAZN.page_url));

  it('finds exactly the 7 item fixtures of daznbet.fr from the card links', () => {
    expect(itemUrls).toHaveLength(7);
    const found = extractItems(DAZN, html).map((i) => canonicalUrl(i.page_url, DAZN.page_url));
    expect([...found].sort()).toEqual([...itemUrls].sort());
    expect(found).toContain('https://daznbet.fr/multiboost');
  });

  it('finds a card appended to the gallery', () => {
    const more = html.replace(
      '<div class="gallery-wrapper-container">',
      '<div class="gallery-wrapper-container"><a href="/nouvelle-offre"><img alt=""></a>',
    );
    const found = extractItems(DAZN, more).map((i) => canonicalUrl(i.page_url, DAZN.page_url));
    expect(found).toContain('https://daznbet.fr/nouvelle-offre');
    expect(found).toHaveLength(itemUrls.length + 1);
  });
});

describe('extractItems — link-like attributes', () => {
  it('reads data-href and data-url as links (totogaming cards are buttons with data-href)', () => {
    const html = read('totogaming.am-2026-11-14-2/page.html');
    const def: ListDef = {
      ...DAZN,
      page_url: 'https://totogaming.am/hy/promotions/all',
      items: { kind: 'html_links', selector: '.pn_card_buttons [data-href]' },
    };
    const listed = (
      json('totogaming.am-2026-11-14/response.json')['Data'] as { Url: string }[]
    ).map((d) => canonicalUrl(d.Url, def.page_url));
    const found = extractItems(def, html).map((i) => canonicalUrl(i.page_url, def.page_url));
    expect(found.filter((u) => listed.includes(u)).length).toBeGreaterThanOrEqual(
      listed.length - 1,
    );
    const urlAttr = extractItems(
      { ...def, items: { kind: 'html_links', selector: '[data-url]' } },
      '<div data-url="/p/x"></div>',
    );
    expect(urlAttr.map((i) => i.page_url)).toEqual(['https://totogaming.am/p/x']);
  });
});

describe('extractItems — edge cases', () => {
  const list = (entries: unknown[]): string => JSON.stringify({ Data: entries });

  it('counts one promotion reached by several spellings once (Review Focus 2)', () => {
    const items = extractItems(
      TOTO,
      list([
        { Url: '//www.totogaming.am/promotion/x/', Categories: '' },
        { Url: 'https://totogaming.am/promotion/x', Categories: '' },
        { Url: '/promotion/x#terms', Categories: '' },
      ]),
    );
    expect(items).toHaveLength(1);
  });

  it('keeps two promotions that differ only by their query (S04 D3)', () => {
    const items = extractItems(
      TOTO,
      list([
        { Url: 'https://totogaming.am/hy/sections/promotion/welcome-bonus?tab=sport' },
        { Url: 'https://totogaming.am/hy/sections/promotion/welcome-bonus?tab=casino' },
      ]),
    );
    expect(items).toHaveLength(2);
  });

  it('reports an entry whose page does not render instead of dropping it silently', () => {
    const report = extractItemsReport(
      TOTO,
      list([{ Url: '' }, { Url: 'https://totogaming.am/a' }]),
    );
    expect(report.items).toHaveLength(1);
    expect(report.unrendered).toEqual([{ key: '', reason: 'no page URL' }]);
  });

  it('refuses an item page on another site (Review Focus 5)', () => {
    const report = extractItemsReport(TOTO, list([{ Url: 'https://evil.example/x' }]));
    expect(report.items).toEqual([]);
    expect(report.unrendered).toEqual([
      { key: 'https://evil.example/x', reason: 'outside domain' },
    ]);
  });

  it('matches Armenian and French text verbatim in a regex rule (Review Focus 4)', () => {
    const rule: ListDef = {
      page_url: 'https://site.am/promotions',
      vertical: 'multi',
      items: { kind: 'text_regex', regex: 'ԱԿՑԻԱ (?<slug>[a-z-]+)', key_group: 'slug' },
      item: {
        page_url: 'https://site.am/p/{slug}',
        fetch: {
          tier: 'ssr',
          request: { method: 'GET', url: 'https://site.am/p/{slug}' },
          content: { kind: 'html' },
        },
      },
    };
    const items = extractItems(rule, 'x ԱԿՑԻԱ alpha y ԱԿՑԻԱ beta');
    expect(items.map((i) => i.page_url)).toEqual([
      'https://site.am/p/alpha',
      'https://site.am/p/beta',
    ]);
  });

  it('matches a decomposed French name against its precomposed form', () => {
    const rule: ListDef = {
      page_url: 'https://site.fr/promotions',
      vertical: 'multi',
      items: { kind: 'text_regex', regex: 'offre-(?<slug>été)', key_group: 'slug' },
      item: {
        page_url: 'https://site.fr/{slug|encode}',
        fetch: {
          tier: 'ssr',
          request: { method: 'GET', url: 'https://site.fr/{slug|encode}' },
          content: { kind: 'html' },
        },
      },
    };
    expect(extractItems(rule, 'offre-été')).toHaveLength(1);
  });

  it('throws on a body that is not JSON for a json source', () => {
    expect(() => extractItems(TOTO, '<html>Just a moment</html>')).toThrow(/not JSON/);
    expect(() => extractItems(TOTO, '{"Other":[]}')).toThrow(/no list at Data/);
  });
});
