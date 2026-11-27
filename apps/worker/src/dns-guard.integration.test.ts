/**
 * The browser tier checks resolved addresses too, on the first URL and on every request the page
 * makes. DNS is an injected resolver; Chromium never looks up the test names itself.
 */
import { createSocket } from 'node:dgram';
import { connect } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { startFixtureServer } from '../../../tests/support/fixture-server.ts';
import type { BrowserSession } from './browser-fetcher.ts';
import { playwrightLauncher } from './browser-fetcher.ts';
import type { Resolve } from './fetch-resource.ts';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

const asked: string[] = [];
const fake: Resolve = (host) => {
  asked.push(host);
  return host === 'evil.test'
    ? Promise.resolve(['10.0.0.5'])
    : Promise.reject(new Error(`ENOTFOUND ${host}`));
};

describe('browser tier and DNS', () => {
  it('refuses a first URL whose host resolves to a private address', async () => {
    const session = await playwrightLauncher({ resolve: fake })();
    closers.push(() => session.close());
    await expect(session.fetch({ method: 'GET', url: 'http://evil.test/' })).rejects.toThrow(
      'refused: evil.test resolves to a private address (10.0.0.5)',
    );
  });

  it('aborts a page request to a host that does not resolve, and still reads the page', async () => {
    const site = await startFixtureServer((req) =>
      req.path === '/'
        ? {
            type: 'text/html',
            body: '<html><body><h1>Promo</h1><img src="http://gone.test/x.png"></body></html>',
          }
        : undefined,
    );
    closers.push(site.close);
    const session = await playwrightLauncher({ allowLocal: true, resolve: fake })();
    closers.push(() => session.close());
    asked.length = 0;
    const res = await session.fetch({ method: 'GET', url: `${site.origin}/` });
    expect(res.status).toBe(200);
    expect(res.body).toContain('Promo');
    expect(asked).toContain('gone.test');
  }, 30_000);

  it('refuses a first URL whose host does not resolve (final review 8)', async () => {
    const session = await playwrightLauncher({ resolve: fake })();
    closers.push(() => session.close());
    await expect(session.fetch({ method: 'GET', url: 'http://gone.test/' })).rejects.toThrow(
      'refused: gone.test does not resolve',
    );
  });

  it('a page request to a host that does not resolve never leaves the browser (final review 8)', async () => {
    let port = '';
    const site = await startFixtureServer((req) =>
      req.path === '/'
        ? {
            type: 'text/html',
            body: `<html><body><h1>Promo</h1><img src="http://gone.test:${port}/x.png"></body></html>`,
          }
        : { type: 'image/png', body: '' },
    );
    closers.push(site.close);
    port = new URL(site.origin).port;
    // Every connection could reach the local server; only the guard stops the one to gone.test.
    const session = await playwrightLauncher({
      allowLocal: true,
      resolve: fake,
      dial: () => connect(Number(port), '127.0.0.1'),
    })();
    closers.push(() => session.close());
    const res = await session.fetch({ method: 'GET', url: `${site.origin}/` });
    expect(res.body).toContain('Promo');
    expect(site.requests.filter((r) => String(r.headers['host']).startsWith('gone.test'))).toEqual(
      [],
    );
  }, 30_000);

  describe('redirects in the browser (final review 2)', () => {
    // site.test is public and evil.test is private in the injected DNS; every connection reaches
    // the one local server, so the test sees each request that left the browser.
    const dns: Resolve = (host) =>
      host === 'deadpoll.test'
        ? Promise.reject(new Error('ENOTFOUND'))
        : Promise.resolve(host === 'evil.test' ? ['10.0.0.5'] : ['93.184.216.34']);

    async function setUp(
      homeRedirects = true,
      more: { home?: string; resolve?: Resolve; dnsCacheMs?: number } = {},
    ): Promise<{
      port: string;
      fetch: BrowserSession['fetch'];
      reached: (pred: (host: string, path: string) => boolean) => string[];
      dialed: string[];
    }> {
      let port = '';
      const site = await startFixtureServer((req) => {
        const host = String(req.headers['host'] ?? '');
        if (host.startsWith('evil.test'))
          return { type: 'text/html', body: '<html><body>SECRET</body></html>' };
        const away = (to: string, status = 302) => ({
          status,
          location: to,
          type: 'text/plain',
          body: '',
        });
        if (req.path === '/item' || (req.path === '/' && homeRedirects))
          return away(`http://evil.test:${port}/secret`);
        if (req.path === '/')
          return { type: 'text/html', body: more.home ?? '<html><body>Home</body></html>' };
        if (req.path === '/to-https') return away(`https://evil.test:${port}/`);
        if (req.path === '/to-own-https') return away(`https://site.test:${port}/`);
        if (req.method === 'POST' && req.path === '/ok-api')
          return { type: 'application/json', body: '{"ok":true}' };
        if (req.path === '/to-loopback') return away(`http://127.0.0.1:${port}/secret-local`);
        if (req.path === '/secret-local')
          return { type: 'text/html', body: '<html><body>LOCAL</body></html>' };
        if (req.method === 'POST' && req.path === '/api')
          return away(`http://evil.test:${port}/api`, 307);
        return undefined;
      });
      closers.push(site.close);
      port = new URL(site.origin).port;
      const sitePort = Number(port);
      const dialed: string[] = [];
      const session = await playwrightLauncher({
        resolve: more.resolve ?? dns,
        dial: (address) => {
          dialed.push(address);
          return connect(sitePort, '127.0.0.1');
        },
        ...(more.dnsCacheMs === undefined ? {} : { dnsCacheMs: more.dnsCacheMs }),
      })();
      closers.push(() => session.close());
      const reached = (pred: (host: string, path: string) => boolean): string[] =>
        site.requests
          .filter((r) => pred(String(r.headers['host'] ?? ''), r.path))
          .map((r) => `${String(r.headers['host'])}${r.path}`);
      return { port, fetch: session.fetch, reached, dialed };
    }

    it('a redirect to a host that resolves to a private address never reaches it', async () => {
      const { port, fetch, reached } = await setUp();
      await expect(fetch({ method: 'GET', url: `http://site.test:${port}/item` })).rejects.toThrow(
        'refused: evil.test resolves to a private address (10.0.0.5)',
      );
      expect(reached((host) => host.startsWith('evil.test'))).toEqual([]);
    }, 30_000);

    it('an origin page for endpoint calls that redirects there never reaches it', async () => {
      const { port, fetch, reached } = await setUp();
      await expect(
        fetch({ method: 'POST', url: `http://site.test:${port}/api`, body: '{}' }),
      ).rejects.toThrow('refused: evil.test resolves to a private address (10.0.0.5)');
      expect(reached((host) => host.startsWith('evil.test'))).toEqual([]);
    }, 30_000);

    it('a redirect to a loopback address literal never reaches it', async () => {
      const { port, fetch, reached } = await setUp();
      await expect(
        fetch({ method: 'GET', url: `http://site.test:${port}/to-loopback` }),
      ).rejects.toThrow('refused: 127.0.0.1 is a private address');
      expect(reached((_host, path) => path === '/secret-local')).toEqual([]);
    }, 30_000);

    it('an endpoint call redirected to a private host never reaches it', async () => {
      const { port, fetch, reached } = await setUp(false);
      await expect(
        fetch({
          method: 'POST',
          url: `http://site.test:${port}/api`,
          body: 'Page=1',
          content_type: 'application/x-www-form-urlencoded',
        }),
      ).rejects.toThrow('refused: evil.test resolves to a private address (10.0.0.5)');
      expect(reached((host) => host.startsWith('evil.test'))).toEqual([]);
    }, 30_000);

    it('an https redirect to a private host is refused before it is sent (review 3)', async () => {
      const { port, fetch, dialed } = await setUp();
      await expect(
        fetch({ method: 'GET', url: `http://site.test:${port}/to-https` }),
      ).rejects.toThrow('refused: evil.test resolves to a private address (10.0.0.5)');
      expect(dialed).not.toContain('10.0.0.5');
    }, 30_000);

    it('a failed load is not blamed on a refused host of another page (review 2)', async () => {
      // An origin page that keeps polling a host that does not resolve.
      const poller =
        '<html><body>Home<script>setInterval(() => fetch("http://deadpoll.test/").catch(() => 0), 20);</script></body></html>';
      const { port, fetch } = await setUp(false, { home: poller });
      await expect(
        fetch({ method: 'POST', url: `http://site.test:${port}/ok-api`, body: '{}' }),
      ).resolves.toMatchObject({ status: 200 });
      // The site's own https fails (the local server speaks no TLS): not a refusal.
      const failed = fetch({ method: 'GET', url: `http://site.test:${port}/to-own-https` });
      await expect(failed).rejects.toThrow();
      await expect(failed).rejects.not.toThrow(/deadpoll/);
    }, 30_000);

    it('a same-host endpoint call the proxy refused says refused, not HTTP 403 (review 7)', async () => {
      let lost = false;
      const losing: Resolve = () =>
        lost ? Promise.reject(new Error('ENOTFOUND')) : Promise.resolve(['93.184.216.34']);
      const { port, fetch } = await setUp(false, { resolve: losing, dnsCacheMs: 0 });
      const call = { method: 'POST' as const, url: `http://site.test:${port}/ok-api`, body: '{}' };
      await expect(fetch(call)).resolves.toMatchObject({ status: 200 });
      lost = true;
      await expect(fetch(call)).rejects.toThrow('refused: site.test does not resolve');
    }, 30_000);

    it('a page cannot send UDP (WebRTC) to a private address around the proxy (review 1)', async () => {
      const udp = createSocket('udp4');
      const packets: number[] = [];
      udp.on('message', (m) => packets.push(m.length));
      await new Promise<void>((done) => udp.bind(0, '127.0.0.1', done));
      closers.push(() => new Promise<void>((done) => udp.close(() => done())));
      const stunPort = udp.address().port;
      const rtc = `<html><body>RTC<script>
        const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${String(stunPort)}' }] });
        pc.createDataChannel('x');
        pc.createOffer().then((o) => pc.setLocalDescription(o));
      </script></body></html>`;
      const { port, fetch } = await setUp(false, { home: rtc });
      await expect(
        fetch({ method: 'GET', url: `http://site.test:${port}/` }),
      ).resolves.toMatchObject({
        status: 200,
      });
      await new Promise((done) => setTimeout(done, 1500));
      expect(packets).toEqual([]);
    }, 30_000);
  });
});
