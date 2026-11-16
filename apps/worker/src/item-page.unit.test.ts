import { endpointTextHash, pageTextHash } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import { itemPage } from './item-page.ts';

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
