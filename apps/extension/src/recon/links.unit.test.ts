import { canonicalUrl } from '@betpromo/manifest';
import { describe, expect, it } from 'vitest';
import { stableClasses } from './dom.ts';
import { deriveSelector, inFurniture, itemLinkGroup } from './links.ts';
import { domLinks, fixture, observation } from './test-support.ts';

const TOTO_LIST = 'https://totogaming.am/hy/promotions/all';

describe('stableClasses', () => {
  it('drops CSS-module hashes and junk tokens, keeps real class names', () => {
    expect(
      stableClasses([
        'gallery_galleryElement__image__container__8_KgC',
        'undefined',
        'effect-selena',
        'effect-block',
      ]),
    ).toEqual(['effect-selena', 'effect-block']);
    expect(stableClasses(['gallery-wrapper-container'])).toEqual(['gallery-wrapper-container']);
  });
});

describe('inFurniture', () => {
  it('knows header, footer, nav and menu areas', () => {
    expect(inFurniture(['li', 'ul.tl_footer_links_row', 'div.tl_footer_container'])).toBe(true);
    expect(inFurniture(['div', 'nav'])).toBe(true);
    expect(inFurniture(['div.main-menu'])).toBe(true);
    expect(inFurniture(['div.pn_card_buttons.d-flex', 'div.pn_card_hover'])).toBe(false);
    expect(inFurniture(['div.gallery-wrapper-container'])).toBe(false);
  });
});

describe('itemLinkGroup (D4: promotions are found by their links)', () => {
  it('finds the totogaming.am cards and nothing of the navigation (Review Focus 1)', () => {
    const html = fixture('totogaming.am-2026-11-14-2/page.html');
    const listed = (
      JSON.parse(fixture('totogaming.am-2026-11-14/response.json')) as { Data: { Url: string }[] }
    ).Data.map((d) => canonicalUrl(d.Url, TOTO_LIST));
    const group = itemLinkGroup(
      observation({ start_url: TOTO_LIST, dom_links: domLinks(html, TOTO_LIST) }),
    );
    const found = (group?.links ?? []).map((l) => canonicalUrl(l.href, TOTO_LIST));
    for (const nav of [
      '/en/promotions',
      '/ru/promotions/all',
      '/hy/promotions',
      '/hy/promotions/all',
    ]) {
      expect(found).not.toContain(`https://totogaming.am${nav}`);
    }
    expect(found.filter((u) => listed.includes(u)).length).toBeGreaterThanOrEqual(
      listed.length - 1,
    );
  });

  it('finds the daznbet.fr image cards', () => {
    const base = 'https://www.daznbet.fr/promotions';
    const group = itemLinkGroup(
      observation({
        start_url: base,
        dom_links: domLinks(fixture('daznbet.fr-2026-11-13/page.html'), base),
      }),
    );
    const found = (group?.links ?? []).map((l) => canonicalUrl(l.href, base));
    expect(found).toContain('https://daznbet.fr/multiboost');
    expect(found).toContain('https://daznbet.fr/offre-de-bienvenue');
    expect(found).toHaveLength(7);
  });

  it('finds no group on a page whose cards are not links', () => {
    const base = 'https://x.am/promotions';
    const html =
      '<nav><a href="/">Home</a><a href="/casino">Casino</a></nav><div class="c"><div class="card">A</div><div class="card">B</div></div>';
    expect(
      itemLinkGroup(observation({ start_url: base, dom_links: domLinks(html, base) })),
    ).toBeUndefined();
  });
});

describe('deriveSelector', () => {
  it('finds a selector that picks exactly the daznbet.fr cards in the raw HTML', () => {
    const base = 'https://www.daznbet.fr/promotions';
    const html = fixture('daznbet.fr-2026-11-13/page.html');
    const group = itemLinkGroup(observation({ start_url: base, dom_links: domLinks(html, base) }));
    if (group === undefined) throw new Error('group expected');
    const selector = deriveSelector(group, html, base);
    expect(selector).toBeDefined();
    expect(selector).not.toMatch(/__[A-Za-z0-9_-]{4,}/);
  });

  it('gives undefined when the raw HTML does not hold the cards (client-rendered list)', () => {
    const base = 'https://www.daznbet.fr/promotions';
    const html = fixture('daznbet.fr-2026-11-13/page.html');
    const group = itemLinkGroup(observation({ start_url: base, dom_links: domLinks(html, base) }));
    if (group === undefined) throw new Error('group expected');
    expect(
      deriveSelector(group, '<html><body><div id="root"></div></body></html>', base),
    ).toBeUndefined();
  });
});
