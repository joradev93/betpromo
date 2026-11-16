/** The browser tier's request guard (final review I4): applied to every request the page makes. */
import { describe, expect, it } from 'vitest';
import { blockedRequest } from './browser-fetcher.ts';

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
