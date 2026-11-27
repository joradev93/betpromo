/** The browser tier's request guard (final review I4): applied to every request the page makes. */
import { describe, expect, it } from 'vitest';
import { blockedRequest, browserResult } from './browser-fetcher.ts';
import { MAX_RESPONSE_BYTES } from './fetch-resource.ts';

describe('blockedRequest', () => {
  it('lets a public http(s) request through', () => {
    expect(blockedRequest('https://www.vbet.am/promotions')).toBeUndefined();
  });

  it('blocks private and loopback hosts, as a redirect or a subresource could reach them', () => {
    expect(blockedRequest('http://169.254.169.254/latest/meta-data/')).toMatch(/private address/);
    expect(blockedRequest('http://127.0.0.1:5433/')).toMatch(/private address/);
    expect(blockedRequest('http://localhost/admin')).toMatch(/private address/);
    expect(blockedRequest('http://10.0.0.8/')).toMatch(/private address/);
  });

  it('allows local hosts only when asked (tests and the local e2e site)', () => {
    expect(blockedRequest('http://127.0.0.1:5433/', true)).toBeUndefined();
  });

  it('blocks other schemes but not inline data', () => {
    expect(blockedRequest('file:///etc/passwd')).toMatch(/not an http/);
    expect(blockedRequest('data:image/png;base64,AAAA')).toBeUndefined();
  });
});

describe('browserResult', () => {
  const u = 'https://x.test/promo/a';

  it('a navigation with no response is a failed load, not HTTP status 0', () => {
    expect(() => browserResult(undefined, 'x', u)).toThrow(`no response for ${u}`);
  });

  it('a body over the size cap is refused, as on the plain HTTP tiers', () => {
    expect(() => browserResult(200, 'a'.repeat(MAX_RESPONSE_BYTES + 1), u)).toThrow(
      `response over ${String(MAX_RESPONSE_BYTES)} bytes`,
    );
  });

  it('counts bytes, not characters', () => {
    expect(() => browserResult(200, 'é'.repeat(MAX_RESPONSE_BYTES / 2 + 1), u)).toThrow(
      /response over/,
    );
  });

  it('passes a normal response through', () => {
    expect(browserResult(200, 'ok', u)).toEqual({ status: 200, body: 'ok', url: u });
  });
});
