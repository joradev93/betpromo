/**
 * Phase S08, "Tests owed": each tier fetches correctly against a local fixture server, and a
 * resource failing at `endpoint` demotes to `browser` and is marked. Real HTTP and a real
 * headless Chromium; no real site.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { startFixtureServer } from '../../../tests/support/fixture-server.ts';
import { playwrightLauncher } from './browser-fetcher.ts';
import { fetcherFor } from './egress.ts';
import { TierFetchers, fetchAt } from './tiers.ts';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

const anyBody = (): string | undefined => undefined;

async function setUp(routes: Parameters<typeof startFixtureServer>[0]): Promise<{
  origin: string;
  tiers: TierFetchers;
  requests: { method: string; path: string; body: string }[];
}> {
  const site = await startFixtureServer(routes);
  const tiers = new TierFetchers(
    fetcherFor({ kind: 'direct' }, { allowLocal: true }),
    playwrightLauncher({ allowLocal: true }),
  );
  closers.push(
    () => tiers.close(),
    () => site.close(),
  );
  return { origin: site.origin, tiers, requests: site.requests };
}

const LIST_HTML =
  '<html><body><h1>Promotions</h1><a href="/promo/cashback">Cashback</a></body></html>';
const SCRIPTED_HTML = `<html><body><div id="cards"></div><script>
  // Built at run time, so the raw HTML never holds the name.
  document.getElementById('cards').innerHTML = '<a href="/promo/boost">' + ['Odds', 'Boost'].join(' ') + '</a>';
</script></body></html>`;

describe('cascade tiers against a local site', () => {
  it('ssr: reads the raw HTML with plain HTTP, no browser', async () => {
    const { origin, tiers } = await setUp((req) =>
      req.path === '/promotions' ? { type: 'text/html', body: LIST_HTML } : undefined,
    );
    const res = await fetchAt(
      tiers,
      'ssr',
      { method: 'GET', url: `${origin}/promotions` },
      anyBody,
    );
    expect(res).toEqual({ ok: true, tier: 'ssr', demoted: false, body: LIST_HTML });
    expect(tiers.launches).toBe(0);
  });

  it('endpoint: sends the POST form body and reads the JSON, no browser', async () => {
    const json = JSON.stringify({ Data: [{ Title: 'Cashback' }], HasNext: false });
    const { origin, tiers, requests } = await setUp((req) =>
      req.method === 'POST' && req.path === '/NewsPromo/GetData'
        ? { type: 'application/json', body: json }
        : undefined,
    );
    const res = await fetchAt(
      tiers,
      'endpoint',
      {
        method: 'POST',
        url: `${origin}/NewsPromo/GetData`,
        body: 'CategoryId=0&Page=1',
        content_type: 'application/x-www-form-urlencoded',
      },
      anyBody,
    );
    expect(res).toEqual({ ok: true, tier: 'endpoint', demoted: false, body: json });
    expect(requests.at(-1)?.body).toBe('CategoryId=0&Page=1');
    expect(tiers.launches).toBe(0);
  });

  it('browser: reads a list that only a script renders', async () => {
    const { origin, tiers } = await setUp((req) =>
      req.path === '/promotions' ? { type: 'text/html', body: SCRIPTED_HTML } : undefined,
    );
    const res = await fetchAt(
      tiers,
      'browser',
      { method: 'GET', url: `${origin}/promotions` },
      anyBody,
    );
    expect(res.ok && res.tier).toBe('browser');
    expect(res.ok && res.body).toContain('Odds Boost');
    expect(SCRIPTED_HTML).not.toContain('Odds Boost');
    expect(tiers.launches).toBe(1);
  });

  it('a GET JSON endpoint that refuses plain HTTP is read raw by the browser (review I2)', async () => {
    const json = JSON.stringify({ title: 'Cashback', content: '<p>10% back</p>' });
    const { origin, tiers } = await setUp((req) => {
      if (req.path !== '/api/promotions/7') return undefined;
      const ua = String(req.headers['user-agent'] ?? '');
      return ua.includes('Mozilla')
        ? { type: 'application/json', body: json }
        : { status: 403, type: 'text/plain', body: 'Forbidden' };
    });
    const res = await fetchAt(
      tiers,
      'endpoint',
      { method: 'GET', url: `${origin}/api/promotions/7` },
      anyBody,
    );
    expect(res).toEqual({ ok: true, tier: 'browser', demoted: true, body: json });
  });

  it('an endpoint that refuses plain HTTP demotes to browser, is marked, and is read', async () => {
    const json = JSON.stringify({ Data: [{ Title: 'Cashback' }] });
    const { origin, tiers } = await setUp((req) => {
      if (req.path === '/') return { type: 'text/html', body: '<html><body>Home</body></html>' };
      if (req.method !== 'POST' || req.path !== '/NewsPromo/GetData') return undefined;
      // Like a bot filter: only a browser gets the data.
      const ua = String(req.headers['user-agent'] ?? '');
      return ua.includes('Mozilla')
        ? { type: 'application/json', body: json }
        : { status: 403, type: 'text/plain', body: 'Forbidden' };
    });
    const res = await fetchAt(
      tiers,
      'endpoint',
      {
        method: 'POST',
        url: `${origin}/NewsPromo/GetData`,
        body: 'Page=1',
        content_type: 'application/x-www-form-urlencoded',
      },
      anyBody,
    );
    expect(res).toEqual({ ok: true, tier: 'browser', demoted: true, body: json });
  });
});
