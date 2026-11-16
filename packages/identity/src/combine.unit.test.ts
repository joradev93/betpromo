import { describe, expect, it } from 'vitest';
import { combinePages } from './combine.ts';
import { ODDS_BOOST, makePromotion } from './test-support.ts';

const bigLeague = makePromotion({ name: 'BIG LEAGUE', components: [ODDS_BOOST] });
const ITEM_URL = 'https://promos.www.adjarabet.am/bigleague/?lang=en&device=desktop';

describe('combinePages', () => {
  it('joins a list card and its own page by name when the URLs differ (adjarabet Big League)', () => {
    const obs = combinePages([
      {
        url: 'https://api-gw.adjarabet.am/k8s/promotion',
        kind: 'list',
        observations: [
          { kind: 'listed', listed: { name: 'MAXX' } },
          {
            kind: 'listed',
            listed: { name: 'BIG LEAGUE', url: 'https://www.adjarabet.am/Promo/bigleague' },
          },
        ],
      },
      { url: ITEM_URL, kind: 'item', observations: [{ kind: 'parsed', promotion: bigLeague }] },
    ]);
    expect(obs).toEqual([
      { name: 'MAXX', anchors: [], position: 0 },
      {
        name: 'BIG LEAGUE',
        promotion: bigLeague,
        position: 1,
        anchors: [
          {
            kind: 'page_url',
            value: 'https://promos.www.adjarabet.am/bigleague?device=desktop&lang=en',
          },
          { kind: 'page_url', value: 'https://www.adjarabet.am/Promo/bigleague' },
        ],
      },
    ]);
  });

  it('joins a card and its own page by URL even when the names differ', () => {
    const obs = combinePages([
      {
        url: 'https://x.am/list',
        kind: 'list',
        observations: [{ kind: 'listed', listed: { name: 'Card title', url: ITEM_URL } }],
      },
      { url: ITEM_URL, kind: 'item', observations: [{ kind: 'parsed', promotion: bigLeague }] },
    ]);
    expect(obs).toHaveLength(1);
    expect(obs[0]?.promotion).toBe(bigLeague);
  });

  it('gives no page anchor when one page states several promotions', () => {
    const other = makePromotion({ name: 'Other', components: [ODDS_BOOST] });
    const obs = combinePages([
      {
        url: ITEM_URL,
        kind: 'item',
        observations: [
          { kind: 'parsed', promotion: bigLeague },
          { kind: 'parsed', promotion: other },
        ],
      },
    ]);
    expect(obs.map((o) => o.anchors)).toEqual([[], []]);
  });

  it('adds the terms URL and a bonus code in the text as anchors', () => {
    const p = makePromotion({
      name: 'Welcome',
      components: [ODDS_BOOST],
      description: 'Use code WELCOME100 when you join.',
      fields: { terms_url: 'https://x.am/welcome/terms/' },
    });
    const [o] = combinePages([
      {
        url: 'https://x.am/welcome',
        kind: 'item',
        observations: [{ kind: 'parsed', promotion: p }],
      },
    ]);
    expect(o?.anchors).toEqual([
      { kind: 'page_url', value: 'https://x.am/welcome' },
      { kind: 'promo_code', value: 'WELCOME100' },
      { kind: 'terms_url', value: 'https://x.am/welcome/terms' },
    ]);
  });
});
