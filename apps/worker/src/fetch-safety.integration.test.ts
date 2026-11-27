/** Review I7: server-side replay cannot be pointed at private addresses or led away by redirects. */
import { afterEach, describe, expect, it } from 'vitest';
import { startFixtureServer } from '../../../tests/support/fixture-server.ts';
import { MAX_RESPONSE_BYTES, nodeFetcher } from './fetch-resource.ts';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

describe('nodeFetcher safety', () => {
  it('refuses loopback, private and link-local hosts by default', async () => {
    const f = nodeFetcher();
    for (const url of [
      'http://127.0.0.1:9/x',
      'http://localhost:9/x',
      'http://10.1.2.3/x',
      'http://169.254.169.254/latest',
      'http://192.168.1.1/',
      'http://[::1]/',
    ]) {
      await expect(f({ method: 'GET', url })).rejects.toThrow(/private address/);
    }
  });

  it('follows a redirect only to an allowed host', async () => {
    const site = await startFixtureServer((req) =>
      req.path === '/old'
        ? { status: 302, type: 'text/plain', body: '', location: 'http://evil.example/x' }
        : { type: 'text/plain', body: 'ok' },
    );
    closers.push(site.close);
    const f = nodeFetcher({ allowLocal: true, allowHost: (host) => host === '127.0.0.1' });
    await expect(f({ method: 'GET', url: `${site.origin}/old` })).rejects.toThrow(
      /redirect to evil\.example is not allowed/,
    );
    await expect(f({ method: 'GET', url: `${site.origin}/new` })).resolves.toEqual({
      status: 200,
      body: 'ok',
      url: `${site.origin}/new`,
    });
  });

  it('stops reading a body over the limit', async () => {
    const big = 'x'.repeat(MAX_RESPONSE_BYTES + 10);
    const site = await startFixtureServer(() => ({ type: 'text/plain', body: big }));
    closers.push(site.close);
    await expect(
      nodeFetcher({ allowLocal: true })({ method: 'GET', url: `${site.origin}/` }),
    ).rejects.toThrow(/over/);
  });
});
