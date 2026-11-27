/**
 * The cascade tiers (S08): `ssr` and `endpoint` are plain HTTP and never launch a browser
 * (G7 threshold); a request that fails at its tier drops to `browser` and is marked demoted.
 */
import type { Fetcher, RequestSpec } from '@betpromo/manifest';
import { describe, expect, it } from 'vitest';
import type { BrowserLauncher } from './browser-fetcher.ts';
import { DEMOTION, TierFetchers, fetchAt } from './tiers.ts';

const REQ: RequestSpec = { method: 'GET', url: 'https://x.test/promos' };
const ok =
  (body: string): Fetcher =>
  () =>
    Promise.resolve({ status: 200, body });
const status =
  (code: number): Fetcher =>
  () =>
    Promise.resolve({ status: code, body: 'blocked' });

function spyLauncher(fetch: Fetcher): BrowserLauncher & { calls: number } {
  const launcher = Object.assign(
    () => {
      launcher.calls += 1;
      return Promise.resolve({ fetch, close: () => Promise.resolve() });
    },
    { calls: 0 },
  );
  return launcher;
}

const accept = (): string | undefined => undefined;

describe('TierFetchers', () => {
  it('reads ssr and endpoint with plain HTTP and never launches the browser', async () => {
    const launcher = spyLauncher(ok('browser'));
    const tiers = new TierFetchers(ok('http'), launcher);
    expect(await tiers.at('ssr')(REQ)).toEqual({ status: 200, body: 'http' });
    expect(await tiers.at('endpoint')(REQ)).toEqual({ status: 200, body: 'http' });
    expect(launcher.calls).toBe(0);
    expect(tiers.launches).toBe(0);
  });

  it('launches the browser once, on its first request, and reuses it', async () => {
    const launcher = spyLauncher(ok('rendered'));
    const tiers = new TierFetchers(ok('http'), launcher);
    const browser = tiers.at('browser');
    expect(launcher.calls).toBe(0);
    await browser(REQ);
    await tiers.at('browser')(REQ);
    expect(launcher.calls).toBe(1);
    expect(tiers.launches).toBe(1);
  });
});

describe('fetchAt', () => {
  it('ssr and endpoint demote straight to browser; browser is the last tier', () => {
    expect(DEMOTION).toEqual({ ssr: 'browser', endpoint: 'browser', browser: undefined });
  });

  it('returns the body at the asked tier when it loads', async () => {
    const tiers = new TierFetchers(ok('list'), spyLauncher(ok('rendered')));
    expect(await fetchAt(tiers, 'endpoint', REQ, accept)).toEqual({
      ok: true,
      tier: 'endpoint',
      demoted: false,
      body: 'list',
    });
    expect(tiers.launches).toBe(0);
  });

  it('a request refused at endpoint is read at browser and marked demoted', async () => {
    const tiers = new TierFetchers(status(403), spyLauncher(ok('rendered')));
    expect(await fetchAt(tiers, 'endpoint', REQ, accept)).toEqual({
      ok: true,
      tier: 'browser',
      demoted: true,
      body: 'rendered',
    });
  });

  it('a body the caller rejects counts as a failure at that tier', async () => {
    const tiers = new TierFetchers(ok(''), spyLauncher(ok('')));
    const res = await fetchAt(tiers, 'ssr', REQ, (r) => (r.body === '' ? 'empty page' : undefined));
    expect(res).toEqual({ ok: false, errors: ['ssr: empty page', 'browser: empty page'] });
  });

  it('a browser that cannot start fails the request, with the reason, and is not retried', async () => {
    let calls = 0;
    const broken: BrowserLauncher = () => {
      calls += 1;
      return Promise.reject(new Error('Executable doesn’t exist at /chromium'));
    };
    const tiers = new TierFetchers(status(500), broken);
    const first = await fetchAt(tiers, 'ssr', REQ, accept);
    expect(first).toEqual({
      ok: false,
      errors: ['ssr: HTTP 500', 'browser: Executable doesn’t exist at /chromium'],
    });
    await fetchAt(tiers, 'ssr', REQ, accept);
    expect(calls).toBe(1);
  });

  it('a stop reason ends the cascade at this tier: no demotion, no browser (final review 10)', async () => {
    const launcher = spyLauncher(ok('browser'));
    const tiers = new TierFetchers(status(404), launcher);
    const res = await fetchAt(tiers, 'ssr', REQ, accept, () => 'redirected to https://x.test/');
    expect(res).toEqual({ ok: false, errors: ['ssr: redirected to https://x.test/'] });
    expect(launcher.calls).toBe(0);
  });
});
