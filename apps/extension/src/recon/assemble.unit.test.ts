/**
 * From one recorded visit to a manifest. Outcomes follow the S02 verdicts
 * (fixtures/probe/verdicts.md): vbet.am list endpoint / item endpoint, totogaming.am list endpoint
 * / item ssr, daznbet.fr list ssr / item ssr.
 */
import { activeVerticals } from '@betpromo/domain';
import type { SiteManifest } from '@betpromo/manifest';
import { canonicalUrl, extractItems, parseManifest } from '@betpromo/manifest';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import type { AssembleInput } from './assemble.ts';
import { assembleManifest } from './assemble.ts';
import type { ItemVisit } from './observation.ts';
import { SPA_SHELL, domLinks, fixture, jsonEntry, observation } from './test-support.ts';

const ALL = activeVerticals(['sports_betting', 'casino', 'live_casino', 'poker', 'bingo']);
const NOW = '2026-11-16T10:00:00.000Z';

/** The longest text lines of a page, as the content script reads them. */
function textLines(html: string): string[] {
  return (
    parse(html)
      .querySelector('body')
      ?.structuredText.split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length >= 12)
      .sort((a, b) => b.length - a.length)
      .slice(0, 3) ?? []
  );
}

function ok(input: AssembleInput): SiteManifest {
  const result = assembleManifest(input);
  if (!result.ok) throw new Error(`expected a manifest, got ${result.reason}`);
  return parseManifest(result.manifest);
}

describe('assembleManifest — totogaming.am (list endpoint, item ssr)', () => {
  const start = 'https://totogaming.am/hy/promotions/all';
  const listBody = fixture('totogaming.am-2026-11-14/response.json');
  const itemHtml = fixture('totogaming.am-2026-11-13-3/page.html');
  const visit: ItemVisit = {
    url: 'https://totogaming.am/hy/sections/promotion/deposit-bonus',
    raw: { status: 200, body: itemHtml },
    text_lines: textLines(itemHtml),
    network: [],
  };
  const obs = observation({
    start_url: start,
    raw: { status: 200, body: '<html><body><nav>menu</nav></body></html>' },
    dom_links: domLinks(fixture('totogaming.am-2026-11-14-2/page.html'), start),
    network: [
      jsonEntry('https://totogaming.am/NewsPromo/GetData', listBody, {
        request: {
          method: 'POST',
          url: 'https://totogaming.am/NewsPromo/GetData',
          body: 'CategoryId=0&Page=1&TakeCount=12&Type=1',
          content_type: 'application/x-www-form-urlencoded',
        },
      }),
    ],
    item_visits: [visit],
  });

  it('reads the list from the endpoint and each promotion from its own page', () => {
    const m = ok({ domain: 'totogaming.am', now: NOW, active: ALL, start: obs });
    expect(m.domain).toBe('totogaming.am');
    const list = m.lists[0];
    expect(list).toMatchObject({
      tier: 'endpoint',
      request: { method: 'POST', url: 'https://totogaming.am/NewsPromo/GetData' },
      items: { kind: 'json', list_at: 'Data', key_at: 'Url' },
      item: { page_url: '{Url}', fetch: { tier: 'ssr', content: { kind: 'html' } } },
    });
    const entries = (JSON.parse(listBody) as { Data: unknown[] }).Data.length;
    expect(list?.observed_count).toBe(entries);
    expect(m.log).toContain('Opened totogaming.am/hy/promotions/all');
  });

  it('records the vertical field when the entries carry category labels', () => {
    const m = ok({ domain: 'totogaming.am', now: NOW, active: ALL, start: obs });
    expect(m.lists[0]?.items).toMatchObject({ vertical_at: 'Categories' });
  });
});

describe('assembleManifest — daznbet.fr (list ssr, item ssr)', () => {
  const start = 'https://www.daznbet.fr/promotions';
  const html = fixture('daznbet.fr-2026-11-13/page.html');
  const itemHtml = fixture('daznbet.fr-2026-11-13-4/page.html');

  it('reads the cards from the raw HTML and counts the 7 item pages', () => {
    const m = ok({
      domain: 'daznbet.fr',
      now: NOW,
      active: ALL,
      start: observation({
        start_url: start,
        raw: { status: 200, body: html },
        dom_links: domLinks(html, start),
        item_visits: [
          {
            url: 'https://www.daznbet.fr/multiboost',
            raw: { status: 200, body: itemHtml },
            text_lines: textLines(itemHtml),
            network: [],
          },
        ],
      }),
    });
    const list = m.lists[0];
    expect(list).toMatchObject({
      tier: 'ssr',
      items: { kind: 'html_links' },
      item: { page_url: '{href}', fetch: { tier: 'ssr' } },
    });
    expect(list?.observed_count).toBe(7);
    expect(list?.patterns).toContain('static_grid');
  });
});

describe('assembleManifest — vbet.am (cards open pages, list endpoint, item endpoint)', () => {
  const start = 'https://www.vbet.am/hy/promotions/all';
  const listUrl =
    'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions?paginate=1&limit=30&use_webp=1&platform=0&exclude=content&with_meta=1&country=AM';
  const listBody = fixture('vbet.am-2026-11-14/response.json');
  const ids = (JSON.parse(listBody) as { data: { data: { id: number }[] } }).data.data.map(
    (e) => e.id,
  );
  const itemApi = (id: number): string =>
    `https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions/${id}?use_webp=1&platform=0&with_meta=1&country=AM`;
  const terms = 'Ակցիային կարող են մասնակցել բոլոր գրանցված օգտատերերը, ովքեր';
  const visit = (id: number): ItemVisit => ({
    url: `https://www.vbet.am/hy/promotions/all/${id}/slug`,
    raw: { status: 200, body: SPA_SHELL },
    text_lines: [terms],
    network: [
      jsonEntry(
        itemApi(id),
        JSON.stringify({ data: { id, title: 'Title', content: `<p>${terms} մասնակցել</p>` } }),
      ),
    ],
  });

  const obs = observation({
    start_url: start,
    raw: { status: 200, body: SPA_SHELL },
    opened: ids.slice(0, 3).map((id, n) => ({
      from_card: n,
      url: `https://www.vbet.am/hy/promotions/all/${id}/slug-${n}`,
    })),
    network: [jsonEntry(listUrl, listBody)],
    item_visits: [visit(ids[0] ?? 0), visit(ids[1] ?? 0)],
  });

  it('builds the list endpoint, the item page template and the item endpoint', () => {
    const m = ok({ domain: 'vbet.am', now: NOW, active: ALL, start: obs });
    const list = m.lists[0];
    expect(list).toMatchObject({
      tier: 'endpoint',
      items: { kind: 'json', list_at: 'data.data', key_at: 'id' },
      item: {
        page_url: 'https://www.vbet.am/hy/promotions/all/{id}',
        fetch: {
          tier: 'endpoint',
          request: {
            method: 'GET',
            url: 'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions/{id}?use_webp=1&platform=0&with_meta=1&country=AM',
          },
          content: { kind: 'json', fields: ['data.content'] },
        },
      },
    });
    expect(list?.patterns).toEqual(expect.arrayContaining(['client_rendered', 'modal']));
    // Item-page coverage: every listed promotion gets an item fetch.
    const items = extractItems(list ?? (undefined as never), listBody);
    expect(items.map((i) => i.key)).toEqual(ids.map(String));
    expect(canonicalUrl(items[0]?.fetch.request.url ?? '', start)).toBe(
      canonicalUrl(itemApi(ids[0] ?? 0), start),
    );
  });
});

describe('assembleManifest — vertical scoping (phase test)', () => {
  const start = 'https://totogaming.am/hy/promotions/all';
  const listBody = fixture('totogaming.am-2026-11-14/response.json');
  const tabObs = (category: number) =>
    observation({
      start_url: start,
      network: [
        jsonEntry('https://totogaming.am/NewsPromo/GetData', listBody, {
          request: {
            method: 'POST',
            url: 'https://totogaming.am/NewsPromo/GetData',
            body: `CategoryId=${category}&Page=1&TakeCount=12&Type=1`,
          },
        }),
      ],
      dom_links: domLinks(fixture('totogaming.am-2026-11-14-2/page.html'), start),
    });

  it('produces no sports resource for a casino-only operator', () => {
    const result = assembleManifest({
      domain: 'totogaming.am',
      now: NOW,
      active: activeVerticals(['casino']),
      start: observation({ start_url: start, tabs: [{ label: 'Կազինո' }, { label: 'Սպորտ' }] }),
      tabs: [
        { label: 'Կազինո', observation: tabObs(1) },
        { label: 'Սպորտ', observation: tabObs(2) },
      ],
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.manifest.lists.map((l) => l.vertical)).toEqual(['casino']);
    expect(result.manifest.lists.every((l) => l.vertical !== 'sports')).toBe(true);
    expect(result.manifest.skipped).toEqual([
      { label: 'Սպորտ', vertical: 'sports', reason: 'inactive_vertical' },
    ]);
    expect(result.manifest.log).toContain("Skipped Սպորտ — you don't run it");
  });
});

describe('assembleManifest — honest failures', () => {
  it('fails with no_promotions_found, never a manifest with a zero count', () => {
    const result = assembleManifest({
      domain: 'x.am',
      now: NOW,
      active: ALL,
      start: observation({ start_url: 'https://x.am/promotions' }),
    });
    expect(result).toMatchObject({ ok: false, reason: 'no_promotions_found' });
  });

  it('fails with login_required when the page asks to sign in and shows nothing', () => {
    const result = assembleManifest({
      domain: 'x.am',
      now: NOW,
      active: ALL,
      start: observation({
        start_url: 'https://x.am/promotions',
        signals: { login_form: true, load_more: false, modal: false, drawer: false },
      }),
    });
    expect(result).toMatchObject({ ok: false, reason: 'login_required' });
  });

  it('fails with no_item_links when cards opened pages but no source explains them', () => {
    const result = assembleManifest({
      domain: 'x.am',
      now: NOW,
      active: ALL,
      start: observation({
        start_url: 'https://x.am/promotions',
        opened: [
          { from_card: 0, url: 'https://x.am/p/a' },
          { from_card: 1, url: 'https://x.am/p/b' },
        ],
      }),
    });
    expect(result).toMatchObject({ ok: false, reason: 'no_item_links' });
  });
});
