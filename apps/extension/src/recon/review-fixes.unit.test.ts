/**
 * Final-review findings on the reconnaissance analysis, reproduced on the full captured pages of
 * the corpus before they were fixed (C1–C4, I1, I2).
 */
import { activeVerticals } from '@betpromo/domain';
import { renderTemplate } from '@betpromo/manifest';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { assembleManifest } from './assemble.ts';
import { chainOf, inFurniture } from './dom.ts';
import type { ElementLike } from './dom.ts';
import { replayCandidates } from './endpoint.ts';
import { deriveSelector } from './links.ts';
import { tabCandidates } from './scope.ts';
import { SPA_SHELL, domLinks, fixture, jsonEntry, observation } from './test-support.ts';

const ALL = activeVerticals(['sports_betting', 'casino', 'live_casino', 'poker', 'bingo']);
const NOW = '2026-11-16T10:00:00.000Z';

describe('C1: a scrolled, paginated list is matched across its pages', () => {
  const start = 'https://totogaming.am/hy/promotions/all';
  const html = fixture('totogaming.am-2026-11-13/page.html');
  const urls = parse(html)
    .querySelectorAll('.pn_card_buttons [data-href]')
    .map((b) => b.getAttribute('data-href') ?? '');
  const page = (n: number, entries: string[], hasNext: boolean) =>
    jsonEntry(
      'https://totogaming.am/NewsPromo/GetData',
      JSON.stringify({ Data: entries.map((Url) => ({ Url, Title: Url })), HasNext: hasNext }),
      {
        request: {
          method: 'POST',
          url: 'https://totogaming.am/NewsPromo/GetData',
          body: `CategoryId=0&Page=${n}&TakeCount=12&Type=1`,
          content_type: 'application/x-www-form-urlencoded',
        },
      },
    );

  it('learns the endpoint and its paging from the 22-card capture', () => {
    expect(urls).toHaveLength(22);
    const result = assembleManifest({
      domain: 'totogaming.am',
      now: NOW,
      active: ALL,
      start: observation({
        start_url: start,
        raw: { status: 200, body: '<html><body>menu</body></html>' },
        dom_links: domLinks(html, start),
        network: [page(1, urls.slice(0, 12), true), page(2, urls.slice(12), false)],
      }),
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.manifest.lists[0]).toMatchObject({
      tier: 'endpoint',
      paging: { in: 'form_body', param: 'Page', end: { has_next_at: 'HasNext' } },
    });
    expect(result.manifest.lists[0]?.observed_count).toBe(
      new Set(urls.map((u) => u.replace('://www.', '://'))).size,
    );
  });
});

describe('C2: clicked cards are not drowned by other link groups', () => {
  it('vbet.am: the full captured page plus three opened cards gives the 28-entry list', () => {
    const start = 'https://www.vbet.am/hy/promotions/all';
    const body = fixture('vbet.am-2026-11-14/response.json');
    const ids = (JSON.parse(body) as { data: { data: { id: number }[] } }).data.data.map(
      (e) => e.id,
    );
    const result = assembleManifest({
      domain: 'vbet.am',
      now: NOW,
      active: ALL,
      start: observation({
        start_url: start,
        raw: { status: 200, body: SPA_SHELL },
        dom_links: domLinks(fixture('vbet.am-2026-11-14-2/page.html'), start),
        opened: ids.slice(0, 3).map((id, n) => ({
          from_card: n,
          url: `https://www.vbet.am/hy/promotions/all/${id}/slug-${n}`,
        })),
        network: [
          jsonEntry(
            'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions?paginate=1&limit=30',
            body,
          ),
        ],
      }),
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.manifest.lists[0]?.observed_count).toBe(ids.length);
  });

  it('adjarabet.am: the full captured home page plus four opened iframes gives the 4 promotions', () => {
    const start = 'https://www.adjarabet.am/en?modal=promotions&selectedCategory=7';
    const body = fixture('adjarabet.am-2026-11-14/response.json');
    const routes = (JSON.parse(body) as { list: { route: string }[] }).list.map((e) => e.route);
    const pageOf = (route: string): string =>
      `https://promos.www.adjarabet.am/${route.split('/').filter(Boolean).at(-1)?.toLowerCase()}/?lang=en&device=desktop`;
    const result = assembleManifest({
      domain: 'adjarabet.am',
      now: NOW,
      active: ALL,
      start: observation({
        start_url: start,
        raw: { status: 200, body: '<html><body>shell</body></html>' },
        dom_links: domLinks(fixture('adjarabet.am-2026-11-13/page.html'), start),
        opened: routes.map((r, n) => ({ from_card: n, url: pageOf(r) })),
        network: [
          jsonEntry('https://api-gw.adjarabet.am/k8s/promotion', body, {
            request: {
              method: 'POST',
              url: 'https://api-gw.adjarabet.am/k8s/promotion',
              body: '{"categoryId":7,"language":"en"}',
            },
          }),
        ],
      }),
    });
    if (!result.ok) throw new Error(result.reason);
    const list = result.manifest.lists[0];
    expect(list?.observed_count).toBe(4);
    for (const [n, route] of routes.entries()) {
      const entry = (JSON.parse(body) as { list: Record<string, unknown>[] }).list[n];
      expect(renderTemplate(list?.item.page_url ?? '', entry)).toBe(pageOf(route));
    }
  });

  it('knows camelCase menus and aside areas as site furniture', () => {
    expect(inFurniture(['div.asideMenu-wrapper'])).toBe(true);
    expect(inFurniture(['div.headerNav'])).toBe(true);
    expect(inFurniture(['aside.panel'])).toBe(true);
    expect(inFurniture(['div.promoMenuless'])).toBe(false);
    expect(inFurniture(['div.pn_card_buttons'])).toBe(false);
  });
});

describe('C3: Tailwind class names never crash the reconnaissance', () => {
  it('drops class tokens a CSS selector cannot hold', () => {
    const links = [
      {
        href: 'https://x.am/p/a',
        attr: 'href' as const,
        text: 'A',
        chain: ['div.lg:mb-4.max-w-[328px].!px-4', 'div.cards'],
      },
      {
        href: 'https://x.am/p/b',
        attr: 'href' as const,
        text: 'B',
        chain: ['div.lg:mb-4.max-w-[328px].!px-4', 'div.cards'],
      },
    ];
    const html =
      '<div class="cards"><div class="lg:mb-4"><a href="/p/a">A</a></div><div class="lg:mb-4"><a href="/p/b">B</a></div></div>';
    expect(() =>
      deriveSelector({ key: 'k', links }, html, 'https://x.am/promotions'),
    ).not.toThrow();
    expect(deriveSelector({ key: 'k', links }, html, 'https://x.am/promotions')).toBe(
      '.cards a[href]',
    );
  });
});

describe('C4: tabs are never site navigation', () => {
  function adapt(el: ReturnType<typeof parse> | null): ElementLike | undefined {
    if (el === null || !el.tagName) return undefined;
    const tag = el.tagName.toLowerCase();
    if (tag === 'html') return undefined;
    return {
      tag,
      classes: (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean),
      parent: adapt(el.parentNode as ReturnType<typeof parse>),
    };
  }

  it('keeps no header link of totogaming.am as a tab', () => {
    const root = parse(fixture('totogaming.am-2026-11-13/page.html'));
    const elements = root.querySelectorAll('button, a, li, [role="tab"]').map((el) => {
      const self = adapt(el as unknown as ReturnType<typeof parse>);
      const href = el.getAttribute('href');
      return {
        label: el.textContent.replace(/\s+/g, ' ').trim(),
        ...(href === undefined
          ? {}
          : { href: new URL(href, 'https://totogaming.am/hy/promotions/all').href }),
        chain: self === undefined ? [] : chainOf(self),
        role_tab: el.getAttribute('role') === 'tab',
        visible: true,
      };
    });
    const tabs = tabCandidates(elements, 'https://totogaming.am/hy/promotions/all');
    for (const t of tabs) {
      expect(t.href ?? '').not.toMatch(/sport\.totogaming\.am|playin\.totogaming\.am/);
    }
  });

  it('prefers role=tab, drops invisible elements and links that leave the list page', () => {
    const base = 'https://x.am/promotions';
    const tabs = tabCandidates(
      [
        { label: 'Casino', chain: ['div.filters'], role_tab: true, visible: true },
        { label: 'Sport', chain: ['div.filters'], role_tab: true, visible: true },
        { label: 'Poker', chain: ['div.filters'], role_tab: true, visible: false },
        {
          label: 'Casino',
          href: 'https://x.am/casino',
          chain: ['main'],
          role_tab: false,
          visible: true,
        },
      ],
      base,
    );
    expect(tabs.map((t) => t.label)).toEqual(['Casino', 'Sport']);
    const fallback = tabCandidates(
      [
        {
          label: 'Casino',
          href: 'https://x.am/casino',
          chain: ['div.filters'],
          role_tab: false,
          visible: true,
        },
        {
          label: 'Sport',
          href: 'https://x.am/promotions?tab=sport',
          chain: ['div.filters'],
          role_tab: false,
          visible: true,
        },
        { label: 'Live Casino', chain: ['div.filters'], role_tab: false, visible: true },
      ],
      base,
    );
    expect(fallback.map((t) => t.label)).toEqual(['Sport', 'Live Casino']);
  });
});

describe('I1: only requests that carry the cards are repeated without cookies', () => {
  it('picks the list pages, not configuration or translation calls', () => {
    const toto = fixture('totogaming.am-2026-11-14/response.json');
    const urls = (JSON.parse(toto) as { Data: { Url: string }[] }).Data.map((d) => d.Url);
    const config = jsonEntry(
      'https://totogaming.am/api/config',
      '{"features":[{"id":1},{"id":2}]}',
    );
    const strings = jsonEntry('https://totogaming.am/api/i18n', '{"hy":{"more":"Ավելին"}}');
    const list = jsonEntry('https://totogaming.am/NewsPromo/GetData', toto);
    const picked = replayCandidates([config, strings, list], urls.slice(0, 3));
    expect(picked.map((e) => e.request.url)).toEqual(['https://totogaming.am/NewsPromo/GetData']);
  });
});

describe('I2 and C4: a tab that cannot be read is named, and the start page is used instead', () => {
  it('records the failed tab and falls back to the start observation', () => {
    const start = 'https://www.daznbet.fr/promotions';
    const html = fixture('daznbet.fr-2026-11-13/page.html');
    const startObs = observation({
      start_url: start,
      raw: { status: 200, body: html },
      dom_links: domLinks(html, start),
      tabs: [{ label: 'Casino' }],
    });
    const result = assembleManifest({
      domain: 'daznbet.fr',
      now: NOW,
      active: ALL,
      start: startObs,
      tabs: [{ label: 'Casino', observation: observation({ start_url: start }) }],
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.manifest.skipped).toEqual([
      { label: 'Casino', vertical: 'casino', reason: 'unreadable' },
    ]);
    expect(result.manifest.log).toContain(
      'Could not read the Casino tab — found no promotions on it',
    );
    expect(result.manifest.lists[0]).toMatchObject({ id: 'all', observed_count: 7 });
  });
});

describe('I9: only a promotion with no page URL is recorded as having no own page', () => {
  it('does not record an outside-domain item as "no own page"', () => {
    const start = 'https://totogaming.am/hy/promotions/all';
    const body = JSON.stringify({
      Data: [
        { Url: 'https://totogaming.am/promotion/a' },
        { Url: 'https://totogaming.am/promotion/b' },
        { Url: '' },
        { Url: 'https://other.example/promotion/c' },
      ],
      HasNext: false,
    });
    const result = assembleManifest({
      domain: 'totogaming.am',
      now: NOW,
      active: ALL,
      start: observation({
        start_url: start,
        opened: [
          { from_card: 0, url: 'https://totogaming.am/promotion/a' },
          { from_card: 1, url: 'https://totogaming.am/promotion/b' },
        ],
        network: [jsonEntry('https://totogaming.am/NewsPromo/GetData', body)],
      }),
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.manifest.no_own_page).toEqual([{ key: '(no key)', reason: 'no page URL' }]);
  });
});
