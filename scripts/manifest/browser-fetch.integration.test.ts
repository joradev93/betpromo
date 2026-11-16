/** A browser-tier list is read from the page as a browser builds it (G4 finding on daznbet.fr). */
import { afterEach, describe, expect, it } from 'vitest';
import { startFixtureServer } from '../../tests/support/fixture-server.ts';
import { browserFetcher } from './browser-fetch.ts';

const SPA = `<!doctype html><html><body><div id="root"></div><script>
  const g = document.createElement('div'); g.className = 'gallery-wrapper-container';
  for (const p of ['/a', '/b']) { const a = document.createElement('a'); a.href = p; a.textContent = p; g.appendChild(a); }
  document.getElementById('root').appendChild(g);
</script></body></html>`;

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

describe('browserFetcher', () => {
  it('returns the page after scripts built it, and refuses to post', async () => {
    const site = await startFixtureServer((req) =>
      req.path === '/promotions' ? { type: 'text/html', body: SPA } : undefined,
    );
    closers.push(site.close);
    const browser = await browserFetcher({ allowLocal: true });
    closers.push(browser.close);
    const r = await browser.fetch({ method: 'GET', url: `${site.origin}/promotions` });
    expect(r.status).toBe(200);
    expect(r.body).toContain('<a href="/a">');
    await expect(
      browser.fetch({ method: 'POST', url: `${site.origin}/promotions`, body: 'x' }),
    ).rejects.toThrow(/GET/);
  });

  it('refuses a private address unless local sites are allowed', async () => {
    const browser = await browserFetcher();
    closers.push(browser.close);
    await expect(browser.fetch({ method: 'GET', url: 'http://127.0.0.1:9/' })).rejects.toThrow(
      /private address/,
    );
  });
});
