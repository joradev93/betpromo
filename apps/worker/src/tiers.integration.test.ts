/**
 * Phase S08, "Tests owed": each tier fetches correctly against a local fixture server, and a
 * resource failing at `endpoint` demotes to `browser` and is marked. Real HTTP and a real
 * headless Chromium; no real site.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { startFixtureServer } from '../../../tests/support/fixture-server.ts';
import { IDLE_WAIT_MS, playwrightLauncher } from './browser-fetcher.ts';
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
    expect(res).toEqual({
      ok: true,
      tier: 'ssr',
      demoted: false,
      body: LIST_HTML,
      url: `${origin}/promotions`,
    });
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
    expect(res).toEqual({
      ok: true,
      tier: 'endpoint',
      demoted: false,
      body: json,
      url: `${origin}/NewsPromo/GetData`,
    });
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
    expect(res).toEqual({
      ok: true,
      tier: 'browser',
      demoted: true,
      body: json,
      url: `${origin}/api/promotions/7`,
    });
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
    expect(res).toEqual({
      ok: true,
      tier: 'browser',
      demoted: true,
      body: json,
      url: `${origin}/NewsPromo/GetData`,
    });
  });

  it('a page that never goes network-idle (live odds) is still read, without the 45 s wait', async () => {
    const busy = `<html><body><h1>Live promo</h1><script>
      setInterval(() => { fetch('/tick').catch(() => undefined); }, 200);
    </script></body></html>`;
    const { origin, tiers } = await setUp((req) =>
      req.path === '/busy'
        ? { type: 'text/html', body: busy }
        : req.path === '/tick'
          ? { type: 'text/plain', body: 'tick' }
          : undefined,
    );
    const started = Date.now();
    const res = await fetchAt(tiers, 'browser', { method: 'GET', url: `${origin}/busy` }, anyBody);
    expect(res).toMatchObject({ ok: true, tier: 'browser' });
    expect(res.ok && res.body).toContain('Live promo');
    expect(Date.now() - started).toBeLessThan(IDLE_WAIT_MS + 10_000);
  }, 60_000);

  it('endpoint calls in the browser load the origin page once per session, not per call', async () => {
    const json = JSON.stringify({ Data: [{ Title: 'Cashback' }] });
    const { origin, tiers, requests } = await setUp((req) => {
      if (req.path === '/') return { type: 'text/html', body: '<html><body>Home</body></html>' };
      if (req.method === 'POST' && req.path === '/NewsPromo/GetData')
        return { type: 'application/json', body: json };
      return undefined;
    });
    const call = {
      method: 'POST' as const,
      url: `${origin}/NewsPromo/GetData`,
      body: 'Page=1',
      content_type: 'application/x-www-form-urlencoded',
    };
    expect(await fetchAt(tiers, 'browser', call, anyBody)).toMatchObject({ ok: true, body: json });
    expect(await fetchAt(tiers, 'browser', { ...call, body: 'Page=2' }, anyBody)).toMatchObject({
      ok: true,
      body: json,
    });
    expect(requests.filter((r) => r.method === 'GET' && r.path === '/')).toHaveLength(1);
    expect(requests.filter((r) => r.method === 'POST')).toHaveLength(2);
  }, 60_000);

  it('an origin page that went to another origin is loaded again before the next call (final review 9)', async () => {
    const json = JSON.stringify({ Data: [{ Title: 'Cashback' }] });
    let homeLoads = 0;
    let port = '';
    const { origin, tiers, requests } = await setUp((req) => {
      if (req.path === '/' && String(req.headers['host']).startsWith('127.0.0.1')) {
        homeLoads += 1;
        // The first home page sends itself to another origin a while after it loaded.
        const away =
          homeLoads === 1
            ? `<script>setTimeout(() => { location.href = 'http://localhost:${port}/away'; }, 1500);</script>`
            : '';
        return { type: 'text/html', body: `<html><body>Home${away}</body></html>` };
      }
      if (req.path === '/away')
        return { type: 'text/html', body: '<html><body>Away</body></html>' };
      if (req.method === 'POST' && req.path === '/NewsPromo/GetData')
        return { type: 'application/json', body: json };
      return undefined;
    });
    port = new URL(origin).port;
    const call = {
      method: 'POST' as const,
      url: `${origin}/NewsPromo/GetData`,
      body: 'Page=1',
      content_type: 'application/x-www-form-urlencoded',
    };
    expect(await fetchAt(tiers, 'browser', call, anyBody)).toMatchObject({ ok: true, body: json });
    await new Promise((done) => setTimeout(done, 2500));
    expect(requests.some((r) => r.path === '/away')).toBe(true);
    expect(await fetchAt(tiers, 'browser', call, anyBody)).toMatchObject({ ok: true, body: json });
    expect(homeLoads).toBe(2);
  }, 60_000);
});
