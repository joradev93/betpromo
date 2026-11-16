/** Final-review findings on packages/manifest, each reproduced before it was fixed. */
import { describe, expect, it } from 'vitest';
import type { ListResult } from './replay.ts';
import { planItemFetches, replayList, replaySite, siteItems } from './replay.ts';
import type { ListResource } from './schema.ts';
import { parseManifest } from './schema.ts';
import { labelText } from './text.ts';
import { canonicalUrl } from './urls.ts';
import { sampleManifest } from '../test/sample.ts';

const noWait = (): Promise<void> => Promise.resolve();

const SSR: ListResource = {
  id: 'all',
  page_url: 'https://www.daznbet.fr/promotions',
  vertical: 'multi',
  tier: 'ssr',
  request: { method: 'GET', url: 'https://www.daznbet.fr/promotions' },
  items: { kind: 'html_links', selector: '.gallery-wrapper-container a[href]' },
  item: {
    page_url: '{href}',
    fetch: { tier: 'ssr', request: { method: 'GET', url: '{href}' }, content: { kind: 'html' } },
  },
  observed_count: 7,
  patterns: ['static_grid'],
};

const JSONLIST: ListResource = {
  ...SSR,
  tier: 'endpoint',
  request: { method: 'GET', url: 'https://api.daznbet.fr/promotions' },
  items: { kind: 'json', list_at: 'items', key_at: 'url', vertical_at: 'cat' },
  item: {
    ...SSR.item,
    page_url: '{url}',
    fetch: { ...SSR.item.fetch, request: { method: 'GET', url: '{url}' } },
  },
};

describe('C5: a list that shows no promotion is not a complete count of 0', () => {
  it('an empty body for a server-rendered list is incomplete', async () => {
    const r = await replayList(SSR, () => Promise.resolve({ status: 200, body: '' }), noWait);
    expect(r).toMatchObject({ complete: false, reason: 'no promotions found in the list' });
    expect('count' in r).toBe(false);
  });

  it('a block page served with 200 is incomplete', async () => {
    const body = '<html><body>Website is not available in your country</body></html>';
    const r = await replayList(SSR, () => Promise.resolve({ status: 200, body }), noWait);
    expect(r.complete).toBe(false);
  });

  it('an empty JSON list is incomplete', async () => {
    const r = await replayList(
      JSONLIST,
      () => Promise.resolve({ status: 200, body: '{"items":[]}' }),
      noWait,
    );
    expect(r).toMatchObject({ complete: false, reason: 'no promotions found in the list' });
  });
});

describe('I3: one promotion once per site, and only the operator verticals', () => {
  const body = JSON.stringify({
    items: [
      { url: 'https://daznbet.fr/a', cat: 'Casino' },
      { url: 'https://daznbet.fr/b', cat: 'Sport' },
    ],
  });

  it('counts a promotion listed by two tabs once', async () => {
    const one = await replayList(JSONLIST, () => Promise.resolve({ status: 200, body }), noWait);
    const two = await replayList(
      { ...JSONLIST, id: 'casino' },
      () => Promise.resolve({ status: 200, body }),
      noWait,
    );
    expect(siteItems([one, two]).map((i) => i.page_url)).toEqual([
      'https://daznbet.fr/a',
      'https://daznbet.fr/b',
    ]);
    expect(planItemFetches([one, two])).toHaveLength(2);
  });

  it('plans no item fetch for a vertical the operator does not run (decision 18)', async () => {
    const one = await replayList(JSONLIST, () => Promise.resolve({ status: 200, body }), noWait);
    const plan = planItemFetches([one], new Set(['casino', 'multi']));
    expect(plan.map((p) => p.page_url)).toEqual(['https://daznbet.fr/a']);
  });
});

describe('I5: a language prefix does not make a second promotion', () => {
  it('reads /hy/promotion/x and /promotion/x as one page', () => {
    const base = 'https://totogaming.am/hy/promotions/all';
    expect(canonicalUrl('https://totogaming.am/hy/promotion/live-art', base)).toBe(
      canonicalUrl('https://totogaming.am/promotion/live-art', base),
    );
    expect(canonicalUrl('https://x.am/fr/offre', base)).toBe('https://x.am/offre');
    // Not a language code: kept.
    expect(canonicalUrl('https://x.am/tv/offer', base)).toBe('https://x.am/tv/offer');
  });
});

describe('I8: a regex rule that can backtrack forever is refused', () => {
  const withRegex = (regex: string): unknown => {
    const m = sampleManifest();
    const list = m.lists[0];
    return { ...m, lists: [{ ...list, items: { kind: 'text_regex', regex, key_group: 'k' } }] };
  };

  it('refuses nested quantifiers and invalid patterns', () => {
    expect(() => parseManifest(withRegex('(?<k>a+)+$'))).toThrow(/regex/);
    expect(() => parseManifest(withRegex('(?<k>(\\w*)*)x'))).toThrow(/regex/);
    expect(() => parseManifest(withRegex('(?<k>[a-z'))).toThrow(/regex/);
    expect(() => parseManifest(withRegex('(?<x>[a-z]+)'))).toThrow(/key_group/);
    expect(() => parseManifest(withRegex('offre-(?<k>[a-z-]+)'))).not.toThrow();
  });
});

describe('minor: paging and entities', () => {
  it('a json_body page on a body that is not JSON is incomplete, not a crash', async () => {
    const list: ListResource = {
      ...JSONLIST,
      request: { method: 'POST', url: 'https://api.daznbet.fr/promotions', body: 'page=1' },
      paging: { in: 'json_body', param: 'page', first: 1, end: { empty_list: true }, max_pages: 3 },
    };
    const r: ListResult = await replayList(
      list,
      () => Promise.resolve({ status: 200, body: '{"items":[]}' }),
      noWait,
    );
    expect(r.complete).toBe(false);
  });

  it('decodes numeric entities instead of dropping them', () => {
    expect(labelText('Champion&#39;s League &#x2014; final')).toBe("Champion's League — final");
  });
});

describe('G4: a browser-tier list is read only with a browser fetcher', () => {
  const BROWSER: ListResource = { ...SSR, tier: 'browser' };
  const html = '<div class="gallery-wrapper-container"><a href="/a">A</a><a href="/b">B</a></div>';

  it('is incomplete, never a guess, without a browser', async () => {
    const r = await replaySite(
      { ...sampleManifest(), domain: 'daznbet.fr', lists: [BROWSER] },
      () => Promise.resolve({ status: 200, body: html }),
      noWait,
    );
    expect(r[0]).toMatchObject({ complete: false, reason: 'the list needs a browser' });
  });

  it('uses the browser fetcher for a browser-tier list', async () => {
    const r = await replaySite(
      { ...sampleManifest(), domain: 'daznbet.fr', lists: [BROWSER] },
      () => Promise.resolve({ status: 200, body: '' }),
      noWait,
      () => Promise.resolve({ status: 200, body: html }),
    );
    expect(r[0]).toMatchObject({ complete: true, count: 2 });
  });
});
