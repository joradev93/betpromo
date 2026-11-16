/** Findings from reading the four live sites at G4 (2026-11-16), each pinned before its fix. */
import { activeVerticals } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { assembleManifest } from './assemble.ts';
import { classifyItem } from './item.ts';
import { inFurniture, pickScope } from './dom.ts';
import { findListEndpoint, replayCandidates } from './endpoint.ts';
import { detectPaging } from './paging.ts';
import { jsonEntry } from './test-support.ts';
import { isRiskyAction } from './safety.ts';
import { domLinks, fixture, observation } from './test-support.ts';

const ALL = activeVerticals(['sports_betting', 'casino', 'live_casino', 'poker', 'bingo']);

describe('daznbet.fr: cards built in the browser make a browser-tier list', () => {
  it('reads the cards from the rendered page when the raw page and the network do not have them', () => {
    const start = 'https://www.daznbet.fr/promotions';
    const rendered = fixture('daznbet.fr-2026-11-13/page.html');
    const result = assembleManifest({
      domain: 'daznbet.fr',
      now: '2026-11-16T10:00:00.000Z',
      active: ALL,
      start: observation({
        start_url: start,
        // The raw page holds only a table of every site page, referenced by number (seen at G4).
        raw: {
          status: 200,
          body: '<html><body><script>self.__next_f.push([1,"{\\"id\\":90,\\"path\\":\\"/multiboost\\"}"])</script></body></html>',
        },
        rendered,
        dom_links: domLinks(rendered, start),
      }),
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.manifest.lists[0]).toMatchObject({
      tier: 'browser',
      request: { method: 'GET', url: start },
      items: { kind: 'html_links' },
      item: { page_url: '{href}' },
      observed_count: 7,
    });
    expect(result.manifest.log).toContain('The list needs a real browser to read');
  });

  it('still fails honestly when there is no rendered page either', () => {
    const start = 'https://www.daznbet.fr/promotions';
    const rendered = fixture('daznbet.fr-2026-11-13/page.html');
    const result = assembleManifest({
      domain: 'daznbet.fr',
      now: '2026-11-16T10:00:00.000Z',
      active: ALL,
      start: observation({
        start_url: start,
        raw: { status: 200, body: '<html></html>' },
        dom_links: domLinks(rendered, start),
      }),
    });
    expect(result).toMatchObject({ ok: false, reason: 'no_item_links' });
  });
});

describe('adjarabet.am: never click an action that signs in, registers, pays or bets', () => {
  it('knows risky button texts in English, Armenian, Russian and French', () => {
    for (const t of [
      'JOIN NOW',
      'Register',
      'Sign in',
      'Log in',
      'Deposit',
      'Bet now',
      'Play',
      'Գրանցվել',
      'Մուտք',
      'Դեպոզիտ',
      'Регистрация',
      'Войти',
      'Депозит',
      "S'inscrire",
      'Connexion',
      'Parier',
    ]) {
      expect(isRiskyAction(t), t).toBe(true);
    }
  });

  it('lets reading actions through', () => {
    for (const t of [
      'See more',
      'Տեսնել Ավելին',
      'Подробнее',
      'En savoir plus',
      'Terms',
      'Turbo Start',
      '',
    ]) {
      expect(isRiskyAction(t), t).toBe(false);
    }
  });
});

describe('vbet.am: a state class on the page layout is not site furniture (G4 run 1)', () => {
  it('keeps the cards whose page layout says hasLeftMenu', () => {
    // The real ancestor chain of a vbet card, read in the owner's Chrome on 2026-11-16.
    const chain = [
      'div.promotionList__grid',
      'section.promotionList',
      'div.promotionsContent',
      'div.layout-content-holder-bc',
      'div.layout-bc.is-current-theme-dark.theme-default.betslip-Hidden.hasLeftMenu.promotion-page',
    ];
    expect(inFurniture(chain)).toBe(false);
    expect(inFurniture(['div.is-menu-open'])).toBe(false);
    expect(inFurniture(['div.with-header'])).toBe(false);
  });

  it('still knows real menus', () => {
    expect(inFurniture(['div.asideMenu-wrapper'])).toBe(true);
    expect(inFurniture(['ul.main-menu'])).toBe(true);
    expect(inFurniture(['div.headerNav'])).toBe(true);
  });
});

describe('vbet.am G4 run 2: a key must tell the promotions apart', () => {
  const body = fixture('vbet.am-2026-11-14/response.json');
  const ids = (JSON.parse(body) as { data: { data: { id: number }[] } }).data.data.map((e) => e.id);
  const opened = ids
    .slice(0, 3)
    .map((id, n) => `https://www.vbet.am/hy/promotions/all/${id}/slug-${n}`);
  // The site settings file seen at G4: one icon's text is "promotions", a segment of every page.
  const conf = jsonEntry(
    'https://www.vbet.am/conf.json?v=1794837600000',
    JSON.stringify({
      app: { header: { headerIcons: [{ text: 'promotions' }, { text: 'casino' }] } },
    }),
  );
  const list = jsonEntry(
    'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions?paginate=1&limit=30',
    body,
  );

  it('picks the promotions feed keyed by id, not a settings value shared by every page', () => {
    expect(findListEndpoint([conf, list], opened)).toMatchObject({
      list_at: 'data.data',
      key_at: 'id',
    });
    expect(findListEndpoint([conf], opened)).toBeUndefined();
  });

  it('does not spend a no-cookie replay on the settings file', () => {
    expect(replayCandidates([conf, list], opened).map((e) => e.request.url)).toEqual([
      list.request.url,
    ]);
  });

  it('does not read a cache-busting timestamp as a page number', () => {
    const at = (v: number) => jsonEntry(`https://www.vbet.am/conf.json?v=${v}`, '{"a":[{"b":1}]}');
    expect(detectPaging([at(1794837600000), at(1794837660000)])).toBeUndefined();
  });
});

describe('totogaming.am G4 run 2: paging is a page, never a category', () => {
  const req = (category: number, page: number, hasNext: boolean) =>
    jsonEntry(
      'https://totogaming.am/NewsPromo/GetData',
      JSON.stringify({ Data: [{ Url: `/p/${category}-${page}` }], HasNext: hasNext }),
      {
        request: {
          method: 'POST',
          url: 'https://totogaming.am/NewsPromo/GetData',
          body: `CategoryId=${category}&Page=${page}&TakeCount=12&Type=1`,
        },
      },
    );

  it('does not read a category filter as paging', () => {
    expect(detectPaging([req(0, 1, true), req(1, 1, false), req(2, 1, false)])).toMatchObject({
      param: 'Page',
      first: 1,
    });
  });

  it('reads Page when a second page was loaded, whatever the categories did', () => {
    expect(detectPaging([req(1, 1, false), req(0, 1, true), req(0, 2, false)])).toMatchObject({
      in: 'form_body',
      param: 'Page',
      first: 1,
      end: { has_next_at: 'HasNext' },
    });
  });

  it('learns paging from one request whose answer says there is a next page', () => {
    expect(detectPaging([req(0, 1, true)])).toMatchObject({
      param: 'Page',
      first: 1,
      end: { has_next_at: 'HasNext' },
    });
    // No next page and no second request: no rule needed.
    expect(detectPaging([req(0, 1, false)])).toBeUndefined();
  });
});

describe('adjarabet.am G4 run 1: an open promotions dialog is the page to read', () => {
  it('reads inside a visible dialog that shows at least two pictures', () => {
    expect(pickScope([{ visible: true, images: 4 }])).toBe(0);
    expect(
      pickScope([
        { visible: false, images: 4 },
        { visible: true, images: 5 },
      ]),
    ).toBe(1);
  });

  it('reads the whole page when no such dialog is open (a cookie notice is not the list)', () => {
    expect(pickScope([])).toBe(-1);
    expect(pickScope([{ visible: true, images: 0 }])).toBe(-1);
    expect(pickScope([{ visible: false, images: 9 }])).toBe(-1);
  });
});

describe('adjarabet.am G4: the terms live in a frame, so the frame page is fetched', () => {
  const routes = ['/Promo/turbo-start', '/Promo/bigleague'];
  const frames = ['promos.www.adjarabet.am-2026-11-13', 'promos.www.adjarabet.am-2026-11-13-2'];
  const lines = (html: string): string[] =>
    (html.match(/>([^<>]{40,})</g) ?? [])
      .map((m) => m.slice(1, -1).replace(/\s+/g, ' ').trim())
      .slice(0, 3);

  it('reads each promotion from its frame page, built from the route', () => {
    const visits = frames.map((id, n) => {
      const html = fixture(`${id}/page.html`);
      const route = routes[n] ?? '';
      return {
        url: `https://promos.www.adjarabet.am/${route.split('/').at(-1)}/?lang=en&device=desktop`,
        raw: { status: 200, body: html },
        text_lines: lines(html),
        network: [],
      };
    });
    const fetch = classifyItem(visits, '{route}', (url) => {
      const n = visits.findIndex((v) => v.url === url);
      return n === -1 ? undefined : { route: routes[n] };
    });
    expect(fetch).toMatchObject({ tier: 'ssr', content: { kind: 'html' } });
    expect(fetch.request.url).toMatch(
      /^https:\/\/promos\.www\.adjarabet\.am\/\{route\|last_segment(\|lower)?\}\/\?lang=en&device=desktop$/,
    );
  });

  it('keeps the page template when the visited page is the item page itself', () => {
    const html = fixture('totogaming.am-2026-11-13-3/page.html');
    const fetch = classifyItem(
      [
        {
          url: 'https://totogaming.am/hy/sections/promotion/cashbacksport',
          raw: { status: 200, body: html },
          text_lines: lines(html),
          network: [],
        },
      ],
      '{Url}',
      () => ({ Url: 'https://totogaming.am/hy/sections/promotion/cashbacksport' }),
    );
    expect(fetch).toMatchObject({ tier: 'ssr', request: { url: '{Url}' } });
  });
});
