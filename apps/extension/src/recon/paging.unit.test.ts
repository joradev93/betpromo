import { describe, expect, it } from 'vitest';
import { detectPaging } from './paging.ts';
import { jsonEntry } from './test-support.ts';

const post = (page: number, hasNext: boolean) =>
  jsonEntry(
    'https://totogaming.am/NewsPromo/GetData',
    JSON.stringify({ Data: [{ Url: `/p/${page}` }], HasNext: hasNext }),
    {
      request: {
        method: 'POST',
        url: 'https://totogaming.am/NewsPromo/GetData',
        body: `CategoryId=0&Page=${page}&TakeCount=12&Type=1`,
        content_type: 'application/x-www-form-urlencoded',
      },
    },
  );

describe('detectPaging (D6: a rule, not a page count)', () => {
  it('reads the totogaming.am form-body Page parameter and its HasNext flag', () => {
    expect(detectPaging([post(1, true), post(2, false)])).toEqual({
      in: 'form_body',
      param: 'Page',
      first: 1,
      end: { has_next_at: 'HasNext' },
      max_pages: 20,
    });
  });

  it('reads a query page parameter and a last-page field', () => {
    const page = (n: number) =>
      jsonEntry(
        `https://cms.x.am/promotions?limit=30&page=${n}`,
        JSON.stringify({ data: { data: [{ id: n }], lastPage: 2 } }),
      );
    expect(detectPaging([page(1), page(2)])).toEqual({
      in: 'query',
      param: 'page',
      first: 1,
      end: { last_page_at: 'data.lastPage' },
      max_pages: 20,
    });
  });

  it('reads a JSON body page and falls back to an empty list as the end', () => {
    const page = (n: number) =>
      jsonEntry('https://x.am/api', JSON.stringify({ items: [{ id: n }] }), {
        request: {
          method: 'POST',
          url: 'https://x.am/api',
          body: JSON.stringify({ lang: 'en', page: n }),
        },
      });
    expect(detectPaging([page(0), page(1)])).toEqual({
      in: 'json_body',
      param: 'page',
      first: 0,
      end: { empty_list: true },
      max_pages: 20,
    });
  });

  it('says nothing for one request without a next page, or for requests that differ in more than one value', () => {
    expect(detectPaging([post(1, false)])).toBeUndefined();
    const other = jsonEntry('https://totogaming.am/NewsPromo/GetData', '{}', {
      request: {
        method: 'POST',
        url: 'https://totogaming.am/NewsPromo/GetData',
        body: 'CategoryId=7&Page=2&TakeCount=12&Type=1',
      },
    });
    expect(detectPaging([post(1, false), other])).toBeUndefined();
  });
});
