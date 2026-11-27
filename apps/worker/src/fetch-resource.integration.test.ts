/**
 * Phase S07, "Tests owed": a manifest produced from a fixture drives a server-side fetch that
 * returns the same promotion count. The site is a local server that serves recorded corpus files.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ListResource } from '@betpromo/manifest';
import { replayList } from '@betpromo/manifest';
import { afterEach, describe, expect, it } from 'vitest';
import { startFixtureServer } from '../../../tests/support/fixture-server.ts';
import { nodeFetcher } from './fetch-resource.ts';

const fixture = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../fixtures/${rel}`, import.meta.url)), 'utf8');

const noWait = (): Promise<void> => Promise.resolve();
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

describe('server-side replay of a manifest (no browser)', () => {
  it('reads the totogaming.am list endpoint to the count recorded in the manifest', async () => {
    const body = fixture('totogaming.am-2026-11-14/response.json');
    const entries = (JSON.parse(body) as { Data: unknown[] }).Data.length;
    const site = await startFixtureServer((req) =>
      req.method === 'POST' && req.path === '/NewsPromo/GetData'
        ? { type: 'application/json', body }
        : undefined,
    );
    closers.push(site.close);
    const list: ListResource = {
      id: 'all',
      page_url: `${site.origin}/hy/promotions/all`,
      vertical: 'multi',
      tier: 'endpoint',
      request: {
        method: 'POST',
        url: `${site.origin}/NewsPromo/GetData`,
        body: 'CategoryId=0&Page=1&TakeCount=12&Type=1',
        content_type: 'application/x-www-form-urlencoded',
      },
      items: { kind: 'json', list_at: 'Data', key_at: 'Url' },
      item: {
        // The recorded Urls point at totogaming.am; the local copy serves them by path.
        page_url: `${site.origin}/{Url|last_segment}`,
        fetch: {
          tier: 'ssr',
          request: { method: 'GET', url: `${site.origin}/{Url|last_segment}` },
          content: { kind: 'html' },
        },
      },
      observed_count: entries,
      patterns: [],
    };
    const result = await replayList(list, nodeFetcher({ allowLocal: true }), noWait);
    expect(result).toMatchObject({ complete: true, count: list.observed_count });
    expect(site.requests[0]?.body).toBe('CategoryId=0&Page=1&TakeCount=12&Type=1');
    expect(site.requests[0]?.headers['content-type']).toBe('application/x-www-form-urlencoded');
    expect(site.requests[0]?.headers['cookie']).toBeUndefined();
  });

  it('reads the server-rendered daznbet.fr list to the count recorded in the manifest', async () => {
    const html = fixture('daznbet.fr-2026-11-13/page.html');
    const site = await startFixtureServer((req) =>
      req.path === '/promotions' ? { type: 'text/html', body: html } : undefined,
    );
    closers.push(site.close);
    const list: ListResource = {
      id: 'all',
      page_url: `${site.origin}/promotions`,
      vertical: 'multi',
      tier: 'ssr',
      request: { method: 'GET', url: `${site.origin}/promotions` },
      items: { kind: 'html_links', selector: '.gallery-wrapper-container a[href]' },
      item: {
        page_url: '{href}',
        fetch: {
          tier: 'ssr',
          request: { method: 'GET', url: '{href}' },
          content: { kind: 'html' },
        },
      },
      observed_count: 7,
      patterns: ['static_grid'],
    };
    const result = await replayList(list, nodeFetcher({ allowLocal: true }), noWait);
    expect(result).toMatchObject({ complete: true, count: 7 });
  });

  it('reports a site that refuses as incomplete, with no count', async () => {
    const site = await startFixtureServer(() => ({ status: 451, type: 'text/plain', body: 'geo' }));
    closers.push(site.close);
    const list: ListResource = {
      id: 'all',
      page_url: `${site.origin}/promotions`,
      vertical: 'multi',
      tier: 'ssr',
      request: { method: 'GET', url: `${site.origin}/promotions` },
      items: { kind: 'html_links', selector: 'a' },
      item: {
        page_url: '{href}',
        fetch: {
          tier: 'ssr',
          request: { method: 'GET', url: '{href}' },
          content: { kind: 'html' },
        },
      },
      observed_count: 3,
      patterns: [],
    };
    const result = await replayList(list, nodeFetcher({ allowLocal: true }), noWait);
    expect(result).toMatchObject({ complete: false, reason: 'HTTP 451' });
    expect('count' in result).toBe(false);
  });

  it('returns the final URL after redirects, and the request URL without one', async () => {
    const site = await startFixtureServer((req) =>
      req.path === '/a'
        ? { status: 302, location: '/b', type: 'text/plain', body: '' }
        : req.path === '/b'
          ? { type: 'text/html', body: '<p>b</p>' }
          : undefined,
    );
    closers.push(site.close);
    const fetch = nodeFetcher({ allowLocal: true });
    expect(await fetch({ method: 'GET', url: `${site.origin}/a` })).toMatchObject({
      status: 200,
      url: `${site.origin}/b`,
    });
    expect(await fetch({ method: 'GET', url: `${site.origin}/b` })).toMatchObject({
      url: `${site.origin}/b`,
    });
  });
});
