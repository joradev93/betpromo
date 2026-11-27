import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Fetcher } from './replay.ts';
import { pageRequest, planItemFetches, replayList } from './replay.ts';
import type { ListResource, RequestSpec } from './schema.ts';

const fixture = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../fixtures/${rel}`, import.meta.url)), 'utf8');

/** totogaming.am as S02 measured it: POST form body, paginated by HasNext. */
const TOTO: ListResource = {
  id: 'all',
  page_url: 'https://totogaming.am/hy/promotions/all',
  vertical: 'multi',
  tier: 'endpoint',
  request: {
    method: 'POST',
    url: 'https://totogaming.am/NewsPromo/GetData',
    body: 'CategoryId=0&Page=1&TakeCount=12&Type=1',
    content_type: 'application/x-www-form-urlencoded',
  },
  paging: {
    in: 'form_body',
    param: 'Page',
    first: 1,
    end: { has_next_at: 'HasNext' },
    max_pages: 20,
  },
  items: { kind: 'json', list_at: 'Data', key_at: 'Url' },
  item: {
    page_url: '{Url}',
    fetch: { tier: 'ssr', request: { method: 'GET', url: '{Url}' }, content: { kind: 'html' } },
  },
  observed_count: 14,
  patterns: ['paginated'],
};

const PAGING =
  TOTO.paging ??
  (() => {
    throw new Error('fixture has paging');
  })();

const page1 = (hasNext: boolean): string => {
  const body = JSON.parse(fixture('totogaming.am-2026-11-14/response.json')) as {
    Data: unknown[];
    HasNext: boolean;
  };
  body.HasNext = hasNext;
  return JSON.stringify(body);
};
const page1Count = (
  JSON.parse(fixture('totogaming.am-2026-11-14/response.json')) as { Data: unknown[] }
).Data.length;

const page2 = JSON.stringify({
  Data: [
    { Url: 'https://totogaming.am/promotion/new-a' },
    { Url: 'https://totogaming.am/promotion/new-b' },
  ],
  HasNext: false,
});

function recorder(answer: (req: RequestSpec, n: number) => { status: number; body: string }): {
  fetcher: Fetcher;
  requests: RequestSpec[];
} {
  const requests: RequestSpec[] = [];
  return {
    requests,
    fetcher: (req) => {
      requests.push(req);
      return Promise.resolve(answer(req, requests.length));
    },
  };
}

const noWait = (): Promise<void> => Promise.resolve();

describe('pageRequest', () => {
  it('sets the page in a form body, keeping the other fields in order', () => {
    expect(pageRequest(TOTO.request, PAGING, 2).body).toBe(
      'CategoryId=0&Page=2&TakeCount=12&Type=1',
    );
  });
  it('sets the page in a query and in a JSON body', () => {
    const q = {
      in: 'query',
      param: 'page',
      first: 1,
      end: { empty_list: true },
      max_pages: 5,
    } as const;
    expect(pageRequest({ method: 'GET', url: 'https://a.am/p?limit=30&page=1' }, q, 3).url).toBe(
      'https://a.am/p?limit=30&page=3',
    );
    const j = { ...q, in: 'json_body' } as const;
    expect(
      pageRequest({ method: 'POST', url: 'https://a.am/p', body: '{"page":1,"lang":"en"}' }, j, 2)
        .body,
    ).toBe('{"page":2,"lang":"en"}');
  });
});

describe('replayList', () => {
  it('follows HasNext over two pages and counts every promotion once', async () => {
    const { fetcher, requests } = recorder((req) => ({
      status: 200,
      body: req.body?.includes('Page=2') ? page2 : page1(true),
    }));
    const result = await replayList(TOTO, fetcher, noWait);
    expect(result).toMatchObject({ complete: true, pages: 2, count: page1Count + 2 });
    expect(requests.map((r) => r.body)).toEqual([
      'CategoryId=0&Page=1&TakeCount=12&Type=1',
      'CategoryId=0&Page=2&TakeCount=12&Type=1',
    ]);
  });

  it('waits one second between pages', async () => {
    const waits: number[] = [];
    const { fetcher } = recorder((req) => ({
      status: 200,
      body: req.body?.includes('Page=2') ? page2 : page1(true),
    }));
    await replayList(TOTO, fetcher, (ms) => {
      waits.push(ms);
      return Promise.resolve();
    });
    expect(waits).toEqual([1000]);
  });

  it('stops at the page limit and says the list is incomplete', async () => {
    const limited: ListResource = { ...TOTO, paging: { ...PAGING, max_pages: 3 } };
    const { fetcher, requests } = recorder(() => ({ status: 200, body: page1(true) }));
    const result = await replayList(limited, fetcher, noWait);
    expect(requests).toHaveLength(3);
    expect(result.complete).toBe(false);
    expect('count' in result).toBe(false);
    expect(result).toMatchObject({ reason: 'page limit 3 reached', cause: 'rule' });
  });

  it('gives no count when the list answers 403 (Review Focus 3)', async () => {
    const { fetcher } = recorder(() => ({ status: 403, body: 'Forbidden' }));
    const result = await replayList(TOTO, fetcher, noWait);
    expect(result.complete).toBe(false);
    expect('count' in result).toBe(false);
    expect(result).toMatchObject({
      reason: expect.stringContaining('403') as unknown,
      cause: 'response',
    });
  });

  it('gives no count when a challenge page comes back instead of JSON', async () => {
    const { fetcher } = recorder(() => ({ status: 200, body: '<html>Just a moment</html>' }));
    const result = await replayList(TOTO, fetcher, noWait);
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('not JSON') as unknown,
    });
    expect('count' in result).toBe(false);
  });

  it('gives no count when page 2 fails after page 1 succeeded', async () => {
    const { fetcher } = recorder((_req, n) =>
      n === 1 ? { status: 200, body: page1(true) } : { status: 500, body: '' },
    );
    const result = await replayList(TOTO, fetcher, noWait);
    expect(result.complete).toBe(false);
    expect('count' in result).toBe(false);
    expect(result.items).toHaveLength(page1Count);
  });

  it('gives no count when a network error is thrown', async () => {
    const result = await replayList(TOTO, () => Promise.reject(new Error('ECONNRESET')), noWait);
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('ECONNRESET') as unknown,
    });
  });

  it('stops at the last page a response names (data.lastPage)', async () => {
    const list: ListResource = {
      ...TOTO,
      request: { method: 'GET', url: 'https://cms.x.am/promotions?limit=1&page=1' },
      paging: {
        in: 'query',
        param: 'page',
        first: 1,
        end: { last_page_at: 'data.lastPage' },
        max_pages: 20,
      },
      items: { kind: 'json', list_at: 'data.data', key_at: 'id' },
      item: {
        ...TOTO.item,
        page_url: 'https://totogaming.am/p/{id}',
        fetch: {
          ...TOTO.item.fetch,
          request: { method: 'GET', url: 'https://totogaming.am/p/{id}' },
        },
      },
    };
    const { fetcher, requests } = recorder((req) => {
      const page = Number(new URL(req.url).searchParams.get('page'));
      return { status: 200, body: JSON.stringify({ data: { data: [{ id: page }], lastPage: 2 } }) };
    });
    const result = await replayList(list, fetcher, noWait);
    expect(requests).toHaveLength(2);
    expect(result).toMatchObject({ complete: true, count: 2, pages: 2 });
  });

  it('reports entries whose own page could not be built (item-page coverage)', async () => {
    const body = JSON.stringify({
      Data: [{ Url: 'https://totogaming.am/a' }, { Url: '' }],
      HasNext: false,
    });
    const result = await replayList(TOTO, () => Promise.resolve({ status: 200, body }), noWait);
    expect(result).toMatchObject({
      complete: true,
      count: 1,
      unrendered: [{ key: '', reason: 'no page URL' }],
    });
  });

  it('reads a list without paging in one request', async () => {
    const single: ListResource = { ...TOTO, paging: undefined } as unknown as ListResource;
    delete (single as { paging?: unknown }).paging;
    const { fetcher, requests } = recorder(() => ({ status: 200, body: page1(true) }));
    const result = await replayList(single, fetcher, noWait);
    expect(requests).toHaveLength(1);
    expect(result).toMatchObject({ complete: true, count: page1Count, pages: 1 });
  });
});

describe('planItemFetches', () => {
  it('plans one fetch per promotion of the vbet.am list, with the item endpoint', async () => {
    const vbet: ListResource = {
      id: 'all',
      page_url: 'https://www.vbet.am/hy/promotions/all',
      vertical: 'multi',
      tier: 'endpoint',
      request: {
        method: 'GET',
        url: 'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions?limit=100',
      },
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
      observed_count: 28,
      patterns: [],
    };
    const body = fixture('vbet.am-2026-11-14/response.json');
    const entries = (JSON.parse(body) as { data: { data: { id: number }[] } }).data.data;
    const result = await replayList(vbet, () => Promise.resolve({ status: 200, body }), noWait);
    const plan = planItemFetches([result]);
    expect(plan.map((p) => p.key)).toEqual(entries.map((e) => String(e.id)));
    expect(plan[0]).toMatchObject({
      list_id: 'all',
      tier: 'endpoint',
      request: {
        url: `https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions/${entries[0]?.id}?use_webp=1&platform=0&with_meta=1&country=AM`,
      },
    });
  });
});
