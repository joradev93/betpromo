import { renderTemplate } from '@betpromo/manifest';
import { describe, expect, it } from 'vitest';
import { deriveTemplate } from './derive.ts';
import { findListEndpoint } from './endpoint.ts';
import { fixture, jsonEntry } from './test-support.ts';

const VBET_LIST_URL =
  'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions?paginate=1&limit=30&use_webp=1&platform=0&exclude=content&with_meta=1&country=AM';
const vbetBody = fixture('vbet.am-2026-11-14/response.json');
const vbetEntries = (JSON.parse(vbetBody) as { data: { data: { id: number }[] } }).data.data;
const vbetOpened = vbetEntries
  .slice(0, 3)
  .map((e) => `https://www.vbet.am/hy/promotions/all/${e.id}/some-title`);

describe('findListEndpoint (D3: the JSON that carries every item)', () => {
  it('finds the vbet.am list endpoint keyed by id from three opened item pages', () => {
    const noise = jsonEntry(
      'https://go-cms.vbet.am/api/public/v1/arm/menu',
      '{"items":[{"id":1},{"id":2}]}',
    );
    const found = findListEndpoint([noise, jsonEntry(VBET_LIST_URL, vbetBody)], vbetOpened);
    expect(found).toMatchObject({ list_at: 'data.data', key_at: 'id' });
    expect(found?.entry.request.url).toBe(VBET_LIST_URL);
  });

  it('finds the totogaming.am POST endpoint keyed by Url', () => {
    const body = fixture('totogaming.am-2026-11-14/response.json');
    const urls = (JSON.parse(body) as { Data: { Url: string }[] }).Data.map((d) => d.Url);
    const entry = jsonEntry('https://totogaming.am/NewsPromo/GetData', body, {
      request: {
        method: 'POST',
        url: 'https://totogaming.am/NewsPromo/GetData',
        body: 'CategoryId=0&Page=1&TakeCount=12&Type=1',
      },
    });
    expect(findListEndpoint([entry], urls.slice(0, 5))).toMatchObject({
      list_at: 'Data',
      key_at: 'Url',
    });
  });

  it('finds the adjarabet.am endpoint from the iframe pages the cards opened', () => {
    const body = fixture('adjarabet.am-2026-11-14/response.json');
    const opened = [
      'https://promos.www.adjarabet.am/turbo-start/?lang=en&device=desktop',
      'https://promos.www.adjarabet.am/bigleague/?lang=en&device=desktop',
    ];
    expect(
      findListEndpoint([jsonEntry('https://api-gw.adjarabet.am/k8s/promotion', body)], opened),
    ).toMatchObject({
      list_at: 'list',
      key_at: 'route',
    });
  });

  it('ignores a response that does not replay without cookies', () => {
    const entry = jsonEntry(VBET_LIST_URL, vbetBody, {
      replay: { status: 403, body: 'Forbidden' },
    });
    expect(findListEndpoint([entry], vbetOpened)).toBeUndefined();
  });

  it('needs at least two matched items', () => {
    expect(
      findListEndpoint([jsonEntry(VBET_LIST_URL, vbetBody)], vbetOpened.slice(0, 1)),
    ).toBeUndefined();
  });
});

describe('deriveTemplate', () => {
  it('uses a field that is the whole URL (totogaming Url)', () => {
    expect(
      deriveTemplate([
        {
          url: 'https://totogaming.am/promotion/grandioza',
          values: { Url: 'https://totogaming.am/promotion/grandioza', Title: 'G' },
        },
        {
          url: 'https://totogaming.am/hy/promotion/live-art',
          values: { Url: 'https://totogaming.am/hy/promotion/live-art', Title: 'L' },
        },
      ]),
    ).toBe('{Url}');
  });

  it('rebuilds the adjarabet iframe page from the route of each entry', () => {
    const entries = (
      JSON.parse(fixture('adjarabet.am-2026-11-14/response.json')) as { list: { route: string }[] }
    ).list;
    const pageOf = (route: string): string =>
      `https://promos.www.adjarabet.am/${route.split('/').filter(Boolean).at(-1)?.toLowerCase()}/?lang=en&device=desktop`;
    const template = deriveTemplate(
      entries.slice(0, 2).map((e) => ({ url: pageOf(e.route), values: e })),
    );
    expect(template).toBeDefined();
    for (const e of entries) expect(renderTemplate(template ?? '', e)).toBe(pageOf(e.route));
  });

  it('cuts after the id when the rest of the URL is a title slug (vbet.am)', () => {
    const samples = vbetEntries.slice(0, 2).map((e, n) => ({
      url: `https://www.vbet.am/hy/promotions/all/${e.id}/slug-${n}`,
      values: e,
    }));
    expect(deriveTemplate(samples)).toBe('https://www.vbet.am/hy/promotions/all/{id}');
  });

  it('gives undefined when no field explains the URLs', () => {
    expect(
      deriveTemplate([
        { url: 'https://x.am/p/abc', values: { id: 1 } },
        { url: 'https://x.am/p/def', values: { id: 2 } },
      ]),
    ).toBeUndefined();
  });
});
