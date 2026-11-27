/**
 * The egress proxy of the browser tier: every connection Chromium makes goes through it, also the
 * hops of a redirect, and it connects only to an address it checked itself. DNS is an injected
 * resolver and every connection is dialled to the local fixture server: nothing leaves the machine.
 */
import { request } from 'node:http';
import type { Socket } from 'node:net';
import { Socket as RawSocket, connect, createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { startFixtureServer } from '../../../tests/support/fixture-server.ts';
import type { Dial, EgressProxy, EgressProxyOptions } from './egress-proxy.ts';
import { startEgressProxy } from './egress-proxy.ts';
import type { Resolve } from './fetch-resource.ts';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

const TABLE: Readonly<Record<string, readonly string[]>> = {
  'site.test': ['93.184.216.34'],
  'evil.test': ['10.0.0.5'],
};
const asked: string[] = [];
const fake: Resolve = (host) => {
  asked.push(host);
  const a = TABLE[host];
  return a === undefined ? Promise.reject(new Error(`ENOTFOUND ${host}`)) : Promise.resolve(a);
};

/** A local site that echoes the Host header and path, and a dial that reaches only it. */
async function setUp(
  opts: {
    allowLocal?: boolean;
    resolve?: Resolve;
    dial?: (port: number) => Dial;
    proxy?: Partial<EgressProxyOptions>;
  } = {},
): Promise<{ proxy: EgressProxy; dialed: string[] }> {
  const site = await startFixtureServer((req) => ({
    type: 'text/plain',
    body: `host=${String(req.headers['host'])} path=${req.path}`,
  }));
  closers.push(site.close);
  const sitePort = Number(new URL(site.origin).port);
  const dialed: string[] = [];
  const toSite: Dial = (address, port) => {
    dialed.push(`${address}:${String(port)}`);
    return connect(sitePort, '127.0.0.1');
  };
  const proxy = await startEgressProxy({
    resolve: opts.resolve ?? fake,
    allowLocal: opts.allowLocal ?? false,
    dial: opts.dial?.(sitePort) ?? toSite,
    ...opts.proxy,
  });
  closers.push(() => proxy.close());
  asked.length = 0;
  return { proxy, dialed };
}

/** A plain HTTP request through the proxy (absolute URL, as a browser sends it). */
function getVia(proxy: EgressProxy, url: string): Promise<{ status: number; body: string }> {
  const p = new URL(proxy.url);
  return new Promise((done, fail) => {
    const req = request(
      {
        host: p.hostname,
        port: p.port,
        path: url,
        headers: { host: new URL(url).host, connection: 'close' },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          done({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }),
        );
      },
    );
    req.on('error', fail);
    req.end();
  });
}

/** A CONNECT through the proxy; on 200 the tunnel socket is returned open. */
function connectVia(
  proxy: EgressProxy,
  target: string,
): Promise<{ status: number; socket: Socket }> {
  const p = new URL(proxy.url);
  return new Promise((done, fail) => {
    const req = request({ host: p.hostname, port: p.port, method: 'CONNECT', path: target });
    req.on('connect', (res, socket) => done({ status: res.statusCode ?? 0, socket }));
    req.on('error', fail);
    req.end();
  });
}

/** One HTTP/1.1 GET over an open tunnel; the response text as sent. */
function getOver(socket: Socket, host: string, path: string): Promise<string> {
  return new Promise((done) => {
    const chunks: Buffer[] = [];
    socket.on('data', (c: Buffer) => chunks.push(c));
    socket.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
    socket.write(`GET ${path} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`);
  });
}

describe('egress proxy', () => {
  it('forwards a plain HTTP request to the address it checked, Host kept', async () => {
    const { proxy, dialed } = await setUp();
    await expect(getVia(proxy, 'http://site.test:8080/x?y=1')).resolves.toEqual({
      status: 200,
      body: 'host=site.test:8080 path=/x?y=1',
    });
    expect(dialed).toEqual(['93.184.216.34:8080']);
    expect(asked).toEqual(['site.test']);
  });

  it('tunnels a CONNECT to the address it checked', async () => {
    const { proxy, dialed } = await setUp();
    const { status, socket } = await connectVia(proxy, 'site.test:443');
    expect(status).toBe(200);
    await expect(getOver(socket, 'site.test', '/t')).resolves.toContain('host=site.test path=/t');
    expect(dialed).toEqual(['93.184.216.34:443']);
  });

  it('refuses a name that resolves to a private address, before any connection', async () => {
    const { proxy, dialed } = await setUp();
    await expect(getVia(proxy, 'http://evil.test/secret')).resolves.toMatchObject({ status: 403 });
    await expect(connectVia(proxy, 'evil.test:443')).resolves.toMatchObject({ status: 403 });
    expect(dialed).toEqual([]);
    expect(proxy.refusals).toEqual([
      { host: 'evil.test', message: 'evil.test resolves to a private address (10.0.0.5)' },
      { host: 'evil.test', message: 'evil.test resolves to a private address (10.0.0.5)' },
    ]);
  });

  it('refuses a private address literal, also in its IPv6 form', async () => {
    const { proxy, dialed } = await setUp();
    await expect(getVia(proxy, 'http://10.0.0.5/')).resolves.toMatchObject({ status: 403 });
    await expect(connectVia(proxy, '[::ffff:a00:5]:443')).resolves.toMatchObject({ status: 403 });
    await expect(getVia(proxy, 'http://localhost:9/')).resolves.toMatchObject({ status: 403 });
    expect(dialed).toEqual([]);
    expect(proxy.refusals.map((r) => r.message)).toEqual([
      '10.0.0.5 is a private address',
      '::ffff:a00:5 is a private address',
      'localhost is a private address',
    ]);
  });

  it('refuses a host that does not resolve', async () => {
    const { proxy, dialed } = await setUp();
    await expect(connectVia(proxy, 'gone.test:443')).resolves.toMatchObject({ status: 403 });
    expect(dialed).toEqual([]);
    expect(proxy.refusals).toEqual([{ host: 'gone.test', message: 'gone.test does not resolve' }]);
  });

  it('allowLocal lets a private answer through, never a host that does not resolve', async () => {
    const { proxy, dialed } = await setUp({ allowLocal: true });
    await expect(getVia(proxy, 'http://evil.test/')).resolves.toMatchObject({ status: 200 });
    await expect(getVia(proxy, 'http://gone.test/')).resolves.toMatchObject({ status: 403 });
    expect(dialed).toEqual(['10.0.0.5:80']);
  });

  it('reuses a checked answer for a short time, and still dials only what it checked (review 4)', async () => {
    let calls = 0;
    const counting: Resolve = () => {
      calls += 1;
      return Promise.resolve(['93.184.216.34']);
    };
    const { proxy, dialed } = await setUp({ resolve: counting });
    await expect(getVia(proxy, 'http://site.test/a')).resolves.toMatchObject({ status: 200 });
    await expect(getVia(proxy, 'http://site.test/b')).resolves.toMatchObject({ status: 200 });
    expect(calls).toBe(1);
    expect(dialed).toEqual(['93.184.216.34:80', '93.184.216.34:80']);
  });

  it('asks once for a name that several connections need at the same moment', async () => {
    let calls = 0;
    const slow: Resolve = () => {
      calls += 1;
      return new Promise((done) => setTimeout(() => done(['93.184.216.34']), 50));
    };
    const { proxy } = await setUp({ resolve: slow });
    const all = await Promise.all(
      [1, 2, 3].map((i) => getVia(proxy, `http://site.test/${String(i)}`)),
    );
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(calls).toBe(1);
  });

  it('after the cache time the name is asked again: an answer gone private is refused', async () => {
    let clock = 0;
    let n = 0;
    const rebinding: Resolve = () =>
      Promise.resolve((n += 1) === 1 ? ['93.184.216.34'] : ['10.0.0.5']);
    const { proxy, dialed } = await setUp({
      resolve: rebinding,
      proxy: { now: () => clock, cacheMs: 1000 },
    });
    await expect(getVia(proxy, 'http://site.test/a')).resolves.toMatchObject({ status: 200 });
    clock = 1001;
    await expect(getVia(proxy, 'http://site.test/b')).resolves.toMatchObject({ status: 403 });
    expect(dialed).toEqual(['93.184.216.34:80']);
  });

  it('a lookup that failed is not kept: the next connection asks again', async () => {
    let n = 0;
    const flaky: Resolve = () =>
      (n += 1) === 1 ? Promise.reject(new Error('EAI_AGAIN')) : Promise.resolve(['93.184.216.34']);
    const { proxy } = await setUp({ resolve: flaky });
    await expect(getVia(proxy, 'http://site.test/a')).resolves.toMatchObject({ status: 403 });
    await expect(getVia(proxy, 'http://site.test/b')).resolves.toMatchObject({ status: 200 });
  });

  it('tries the next checked address when one does not connect', async () => {
    const two: Resolve = () => Promise.resolve(['93.184.216.34', '93.184.216.35']);
    const tried: string[] = [];
    const { proxy } = await setUp({
      resolve: two,
      dial: (sitePort) => (address) => {
        tried.push(address);
        // The first address refuses (port 1 is closed); the second is the site.
        return connect(address === '93.184.216.34' ? 1 : sitePort, '127.0.0.1');
      },
    });
    await expect(getVia(proxy, 'http://site.test/')).resolves.toMatchObject({ status: 200 });
    expect(tried).toEqual(['93.184.216.34', '93.184.216.35']);
  });

  it('tries IPv4 addresses before IPv6 ones (review 8)', async () => {
    const both: Resolve = () => Promise.resolve(['2606:2800:220:1::', '93.184.216.34']);
    const tried: string[] = [];
    const { proxy } = await setUp({
      resolve: both,
      dial: (sitePort) => (address) => {
        tried.push(address);
        return connect(sitePort, '127.0.0.1');
      },
    });
    await expect(getVia(proxy, 'http://site.test/')).resolves.toMatchObject({ status: 200 });
    expect(tried).toEqual(['93.184.216.34']);
  });

  it('gives up on every address within one deadline, not one wait per address (review 8)', async () => {
    const many: Resolve = () =>
      Promise.resolve(['93.184.216.34', '93.184.216.35', '93.184.216.36', '93.184.216.37']);
    const { proxy } = await setUp({
      resolve: many,
      // A socket that never connects, like an address that drops every packet.
      dial: () => () => new RawSocket(),
      proxy: { connectTimeoutMs: 1000, connectDeadlineMs: 150 },
    });
    const started = Date.now();
    await expect(getVia(proxy, 'http://site.test/')).resolves.toMatchObject({ status: 502 });
    expect(Date.now() - started).toBeLessThan(900);
  });
});

/** A raw TCP site: records what arrived and how each connection ended. */
async function rawSite(
  onData: (socket: RawSocket, data: string) => void = () => undefined,
): Promise<{ port: number; received: string[]; closed: () => number; close(): Promise<void> }> {
  const received: string[] = [];
  let closed = 0;
  const sockets = new Set<RawSocket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('data', (d: Buffer) => {
      received.push(d.toString('utf8'));
      onData(socket, d.toString('utf8'));
    });
    socket.on('error', () => undefined);
    socket.on('close', () => {
      closed += 1;
      sockets.delete(socket);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  return {
    port,
    received,
    closed: () => closed,
    close: () =>
      new Promise<void>((done) => {
        for (const s of sockets) s.destroy();
        server.close(() => done());
      }),
  };
}

const until = async (cond: () => boolean, ms = 2000): Promise<boolean> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return true;
    await new Promise((done) => setTimeout(done, 20));
  }
  return cond();
};

describe('egress proxy connections and headers', () => {
  async function proxyTo(site: { port: number }): Promise<EgressProxy> {
    const proxy = await startEgressProxy({
      resolve: fake,
      dial: () => connect(site.port, '127.0.0.1'),
    });
    closers.push(() => proxy.close());
    return proxy;
  }

  it('closes the site connection when the browser drops a tunnel (review 5)', async () => {
    const site = await rawSite();
    closers.push(() => site.close());
    const proxy = await proxyTo(site);
    const { status, socket } = await connectVia(proxy, 'site.test:443');
    expect(status).toBe(200);
    socket.write('hello');
    expect(await until(() => site.received.length > 0)).toBe(true);
    socket.destroy();
    expect(await until(() => site.closed() === 1)).toBe(true);
  });

  it('closes the site connection when the browser drops a plain request (review 5)', async () => {
    // The site never answers.
    const site = await rawSite();
    closers.push(() => site.close());
    const proxy = await proxyTo(site);
    const p = new URL(proxy.url);
    const req = request({ host: p.hostname, port: p.port, path: 'http://site.test/slow' });
    req.on('error', () => undefined);
    req.end();
    expect(await until(() => site.received.length > 0)).toBe(true);
    req.destroy();
    expect(await until(() => site.closed() === 1)).toBe(true);
  });

  it('a connection still being set up when the proxy closes is not opened (review 5)', async () => {
    const dialed: string[] = [];
    const slow: Resolve = () =>
      new Promise((done) => setTimeout(() => done(['93.184.216.34']), 100));
    const proxy = await startEgressProxy({
      resolve: slow,
      dial: (address) => {
        dialed.push(address);
        return new RawSocket();
      },
    });
    getVia(proxy, 'http://site.test/').catch(() => undefined);
    await new Promise((done) => setTimeout(done, 20));
    await proxy.close();
    await new Promise((done) => setTimeout(done, 200));
    expect(dialed).toEqual([]);
  });

  it('forwards header names as written and drops hop-by-hop headers (review 6)', async () => {
    const site = await rawSite((socket) =>
      socket.end('HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok'),
    );
    closers.push(() => site.close());
    const proxy = await proxyTo(site);
    const p = new URL(proxy.url);
    const client = connect(Number(p.port), p.hostname);
    const answer = await new Promise<string>((done) => {
      const chunks: Buffer[] = [];
      client.on('data', (c: Buffer) => chunks.push(c));
      client.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
      client.write(
        'GET http://site.test/h HTTP/1.1\r\nHost: site.test\r\nX-Case-Test: 1\r\n' +
          'Connection: close, X-Secret-Hop\r\nX-Secret-Hop: a\r\nTE: trailers\r\n' +
          'Proxy-Connection: keep-alive\r\nUpgrade: h2c\r\n\r\n',
      );
    });
    expect(answer).toMatch(/^HTTP\/1\.1 200/);
    const sent = site.received.join('');
    expect(sent).toMatch(/^GET \/h HTTP\/1\.1\r\n/);
    expect(sent).toContain('X-Case-Test: 1\r\n');
    expect(sent).toContain('Host: site.test\r\n');
    expect(sent).not.toMatch(/x-secret-hop/i);
    expect(sent).not.toMatch(/^te:/im);
    expect(sent).not.toMatch(/proxy-connection/i);
    expect(sent).not.toMatch(/^upgrade:/im);
  });

  it('an upstream reset reaches the browser as a network error, not a made-up HTTP 502 (review 6)', async () => {
    const site = await rawSite((socket) => socket.destroy());
    closers.push(() => site.close());
    const proxy = await proxyTo(site);
    await expect(getVia(proxy, 'http://site.test/reset')).rejects.toThrow();
  });
});
