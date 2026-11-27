import { endpointTextHash, pageTextHash } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import { itemPage, parseKey, redirectReason } from './item-page.ts';

const URL_ = 'https://x.test/promo/cashback';

describe('itemPage', () => {
  it('an HTML page goes to the parser as it is, hashed on its cleaned text (D11)', () => {
    const html = '<html><body><h1>Cashback</h1><p>10% back every Monday.</p></body></html>';
    expect(itemPage({ kind: 'html' }, html, URL_)).toEqual({
      ok: true,
      page: { html, url: URL_ },
      text_hash: pageTextHash(html),
    });
  });

  it('an HTML page with no text is a failed load, never an empty promotion', () => {
    expect(
      itemPage({ kind: 'html' }, '<html><body><script>x()</script></body></html>', URL_),
    ).toEqual({ ok: false, reason: 'the page has no text' });
  });

  it('a JSON item gives the parser its named fields, terms HTML kept', () => {
    const body = JSON.stringify({
      title: 'Cashback',
      content: '<p>10% back every <b>Monday</b>.</p>',
      views: 991,
    });
    const res = itemPage({ kind: 'json', fields: ['title', 'content'] }, body, URL_);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.page.url).toBe(URL_);
    expect(res.page.html).toBe(
      '<section>Cashback</section>\n<section><p>10% back every <b>Monday</b>.</p></section>',
    );
    // The hash covers only the named fields: a view counter does not make the page "changed".
    expect(res.text_hash).toBe(
      endpointTextHash({ title: 'Cashback', content: '<p>10% back every <b>Monday</b>.</p>' }),
    );
  });

  it('reads nested field paths', () => {
    const body = JSON.stringify({ data: { title: 'Boost', terms: 'Min odds 1.5' } });
    const res = itemPage({ kind: 'json', fields: ['data.title', 'data.terms'] }, body, URL_);
    expect(res.ok && res.page.html).toBe(
      '<section>Boost</section>\n<section>Min odds 1.5</section>',
    );
  });

  it('a JSON item without any named field is a failed load', () => {
    expect(itemPage({ kind: 'json', fields: ['title'] }, '{"error":"not found"}', URL_)).toEqual({
      ok: false,
      reason: 'none of the fields title is in the response',
    });
  });

  it('a body that is not JSON is a failed load', () => {
    expect(
      itemPage({ kind: 'json', fields: ['title'] }, '<html>Just a moment</html>', URL_),
    ).toEqual({ ok: false, reason: 'the response is not JSON' });
  });
});

describe('itemPage and block pages that answer HTTP 200 (final review I3)', () => {
  const blocked = (text: string): string =>
    `<html><head><title>${text}</title></head><body><p>${text}</p></body></html>`;

  it.each([
    ['Just a moment...'],
    ['Attention Required! | Cloudflare'],
    ['Sorry, you have been blocked'],
    ['Website is not available. We cannot detect which country you are trying to access from'],
    ['You need to enable JavaScript to run this app.'],
  ])('a page saying "%s" is a failed load, not a promotion', (text) => {
    expect(itemPage({ kind: 'html' }, blocked(text), URL_)).toEqual({
      ok: false,
      reason: expect.stringMatching(/^a block page/),
    });
  });

  it('a real page that carries a Cloudflare bot script or a no-JavaScript notice is not a block page', () => {
    const terms = 'Get 10% of your net losses back every Monday, up to 50 000 AMD. '.repeat(20);
    const html = `<html><body><noscript>You need to enable JavaScript to run this app.</noscript><h1>Cashback</h1><p>${terms}</p><script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script></body></html>`;
    expect(itemPage({ kind: 'html' }, html, URL_).ok).toBe(true);
  });

  it('a promotion page that only mentions a country is not a block page', () => {
    const html =
      '<html><body><h1>Welcome bonus</h1><p>Available to players in Armenia only.</p></body></html>';
    expect(itemPage({ kind: 'html' }, html, URL_).ok).toBe(true);
  });
});

describe('redirectReason', () => {
  const lists = ['https://x.com/promotions/casino'];
  const req = 'https://x.com/promo/a';

  it('a fetcher that cannot tell the final URL is not a redirect', () => {
    expect(redirectReason(req, undefined, lists)).toBeUndefined();
  });

  it('an item page that lands on the site root failed to load', () => {
    expect(redirectReason(req, 'https://x.com/', lists)).toBe('redirected to https://x.com/');
  });

  it('a language root is the site root too', () => {
    expect(redirectReason(req, 'https://x.com/hy/', lists)).toBe('redirected to https://x.com/hy/');
  });

  it('an item page that lands on a list failed to load', () => {
    expect(redirectReason(req, 'https://x.com/promotions/casino/', lists)).toBe(
      'redirected to https://x.com/promotions/casino/',
    );
  });

  it('www and a trailing slash are the same page', () => {
    expect(redirectReason(req, 'https://www.x.com/promo/a/', lists)).toBeUndefined();
  });

  it('the same page under a language prefix is not a redirect away (final review 8)', () => {
    expect(redirectReason(req, 'https://x.com/hy/promo/a', lists)).toBeUndefined();
  });

  it('http to https is the same page', () => {
    expect(redirectReason('http://x.com/promo/a', 'https://x.com/promo/a', lists)).toBeUndefined();
  });

  it('an item page that lands on a parent path (an index page) failed to load (final review 3)', () => {
    expect(
      redirectReason('https://x.com/promotions/cashback', 'https://x.com/promotions', lists),
    ).toBe('redirected to https://x.com/promotions');
    expect(
      redirectReason(
        'https://x.com/hy/casino/promotions/cashback',
        'https://x.com/hy/casino/promotions/',
        lists,
      ),
    ).toBe('redirected to https://x.com/hy/casino/promotions/');
  });

  it('a parent path on another host is another page', () => {
    expect(
      redirectReason('https://x.com/promotions/cashback', 'https://other.com/promotions', lists),
    ).toBeUndefined();
  });

  it('a path that only starts with the same letters is not a parent', () => {
    expect(
      redirectReason('https://x.com/promotions/cashback', 'https://x.com/promotions/cash', lists),
    ).toBeUndefined();
  });

  it('a renamed slug is another page, not a failed load', () => {
    expect(redirectReason(req, 'https://x.com/promo/a-renamed', lists)).toBeUndefined();
  });

  it('a final URL that is not http(s) is a failed load, not a crash', () => {
    expect(redirectReason(req, 'about:blank', lists)).toBe('redirected to about:blank');
  });

  it('a request for the root that stays on the root was not redirected', () => {
    expect(redirectReason('https://x.com/', 'https://x.com/', lists)).toBeUndefined();
  });
});

describe('parseKey', () => {
  it('does not depend on the order of the verticals', () => {
    expect(parseKey('h', ['live_casino', 'casino'], 'v1')).toBe(
      parseKey('h', ['casino', 'live_casino'], 'v1'),
    );
  });

  it('changes with the page text, the verticals and the parser version', () => {
    const base = parseKey('h', ['casino'], 'v1');
    expect(parseKey('h2', ['casino'], 'v1')).not.toBe(base);
    expect(parseKey('h', ['casino', 'live_casino'], 'v1')).not.toBe(base);
    expect(parseKey('h', ['casino'], 'v2')).not.toBe(base);
  });
});
