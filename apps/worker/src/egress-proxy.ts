/**
 * The egress guard of the browser tier (S08): a local HTTP proxy that every TCP connection of the
 * headless Chromium goes through — page loads, every hop of a redirect, scripts, frames, in-page
 * fetch and WebSockets (CONNECT). Playwright's request routing sees only the first URL of a
 * redirect chain, so a check there cannot stop a redirect to a private address; this proxy does.
 *
 * For each connection the proxy looks the host up itself, refuses it when an address is private
 * or it does not resolve, and connects to an address it checked, never to the name. So a DNS
 * answer that changes between the check and the connect (DNS rebinding) cannot reach a private
 * address. A checked answer is kept for a short time (one lookup per host, not one per
 * connection); that stays safe because only its checked addresses are ever dialled. TLS stays end
 * to end (CONNECT tunnel): the site still sees Chromium's own TLS and HTTP/2.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, request } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { connect, isIPv4 } from 'node:net';
import type { Duplex } from 'node:stream';
import type { CheckedHost, Resolve } from './fetch-resource.ts';
import { DNS_TIMEOUT_MS, checkedAddresses, defaultResolve } from './fetch-resource.ts';

/** Opens a TCP connection to an address the proxy checked. Tests reach the local site with it. */
export type Dial = (address: string, port: number) => Socket;

export interface Refusal {
  readonly host: string;
  readonly message: string;
}

export interface EgressProxyOptions {
  readonly resolve?: Resolve;
  /** Allows private addresses: tests and the local e2e site only. */
  readonly allowLocal?: boolean;
  readonly dial?: Dial;
  /** DNS answer time limit. */
  readonly timeoutMs?: number;
  /** How long a checked answer is reused. */
  readonly cacheMs?: number;
  /** The wait for one address to connect. */
  readonly connectTimeoutMs?: number;
  /** The wait for all addresses of one host together. */
  readonly connectDeadlineMs?: number;
  /** Milliseconds; injected by tests for the cache. */
  readonly now?: () => number;
}

export interface EgressProxy {
  /** `http://127.0.0.1:<port>`, for Chromium's proxy setting. */
  readonly url: string;
  /** Every connection refused so far, in order. */
  readonly refusals: readonly Refusal[];
  close(): Promise<void>;
}

export const DNS_CACHE_MS = 30_000;
const CONNECT_TIMEOUT_MS = 10_000;
const CONNECT_DEADLINE_MS = 20_000;
const defaultDial: Dial = (address, port) => connect({ host: address, port });

/** RFC 7230 hop-by-hop headers, plus the proxy's own. */
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-connection',
  'proxy-authorization',
  'proxy-authenticate',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

/** Raw headers ([name, value, name, value, …]) without hop-by-hop ones, names as written. */
function endToEnd(raw: readonly string[]): string[] {
  const named = new Set<string>();
  for (let i = 0; i < raw.length; i += 2) {
    if ((raw[i] ?? '').toLowerCase() === 'connection') {
      for (const n of (raw[i + 1] ?? '').split(',')) named.add(n.trim().toLowerCase());
    }
  }
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i] ?? '';
    const lower = name.toLowerCase();
    if (HOP_BY_HOP.has(lower) || named.has(lower)) continue;
    out.push(name, raw[i + 1] ?? '');
  }
  return out;
}

/** `host:port` of a CONNECT target; `[v6]:port` keeps its brackets out of the host. */
function splitTarget(target: string): { host: string; port: number } | undefined {
  const m = /^\[([^\]]+)\]:(\d+)$/.exec(target) ?? /^([^:]+):(\d+)$/.exec(target);
  if (m === null) return undefined;
  const port = Number(m[2]);
  return port > 0 && port < 65536 ? { host: m[1] ?? '', port } : undefined;
}

/** Destroys each socket when the other one closes or fails. */
function bind(a: Duplex, b: Duplex): void {
  const end = (): void => {
    a.destroy();
    b.destroy();
  };
  a.once('close', end);
  b.once('close', end);
  a.on('error', end);
  b.on('error', end);
}

export async function startEgressProxy(opts: EgressProxyOptions = {}): Promise<EgressProxy> {
  const resolve = opts.resolve ?? defaultResolve;
  const allowLocal = opts.allowLocal === true;
  const dial = opts.dial ?? defaultDial;
  const timeoutMs = opts.timeoutMs ?? DNS_TIMEOUT_MS;
  const cacheMs = opts.cacheMs ?? DNS_CACHE_MS;
  const connectTimeoutMs = opts.connectTimeoutMs ?? CONNECT_TIMEOUT_MS;
  const connectDeadlineMs = opts.connectDeadlineMs ?? CONNECT_DEADLINE_MS;
  const now = opts.now ?? Date.now;
  const refusals: Refusal[] = [];
  const open = new Set<Duplex>();
  let closed = false;
  const track = (s: Duplex): void => {
    if (closed) {
      s.destroy();
      return;
    }
    open.add(s);
    s.once('close', () => open.delete(s));
  };

  /** Checked answers by host: one lookup at a time, kept for cacheMs; a refusal is not kept. */
  const answers = new Map<string, { at: number; answer: Promise<CheckedHost> }>();
  const check = (host: string): Promise<CheckedHost> => {
    const hit = answers.get(host);
    if (hit !== undefined && now() - hit.at <= cacheMs) return hit.answer;
    const answer = checkedAddresses(host, resolve, allowLocal, timeoutMs);
    answers.set(host, { at: now(), answer });
    void answer.then((a) => {
      if (!a.ok && answers.get(host)?.answer === answer) answers.delete(host);
    });
    return answer;
  };

  /** Connects to the checked addresses in turn (IPv4 first), all within one deadline. */
  const dialFirst = (addresses: readonly string[], port: number): Promise<Socket> => {
    const order = [...addresses.filter((a) => isIPv4(a)), ...addresses.filter((a) => !isIPv4(a))];
    const deadline = now() + connectDeadlineMs;
    return new Promise((done, fail) => {
      const attempt = (i: number, last?: Error): void => {
        const address = order[i];
        const left = deadline - now();
        if (address === undefined || left <= 0 || closed) {
          fail(last ?? new Error(closed ? 'proxy closed' : 'connect deadline'));
          return;
        }
        const socket = dial(address, port);
        const timer = setTimeout(
          () => socket.destroy(new Error('connect timeout')),
          Math.min(connectTimeoutMs, left),
        );
        socket.once('connect', () => {
          clearTimeout(timer);
          socket.removeAllListeners('error');
          done(socket);
        });
        socket.once('error', (e) => {
          clearTimeout(timer);
          socket.destroy();
          attempt(i + 1, e);
        });
      };
      attempt(0);
    });
  };

  /** A socket to `host:port` through checked addresses, or the refusal (recorded). */
  const reach = async (host: string, port: number): Promise<Socket | Refusal> => {
    const bare = host.replace(/^\[|\]$/g, '').toLowerCase();
    const checked = await check(bare);
    if (closed) throw new Error('proxy closed');
    if (!checked.ok) {
      const refusal = { host: bare, message: checked.refusal.message };
      refusals.push(refusal);
      return refusal;
    }
    const socket = await dialFirst(checked.addresses, port);
    track(socket);
    if (closed) throw new Error('proxy closed');
    return socket;
  };

  const onRequest = (req: IncomingMessage, res: ServerResponse): void => {
    let url: URL;
    try {
      url = new URL(req.url ?? '');
      if (url.protocol !== 'http:') throw new Error('not http');
    } catch {
      res.writeHead(400).end();
      return;
    }
    const port = url.port === '' ? 80 : Number(url.port);
    reach(url.hostname, port).then(
      (socket) => {
        if (!('write' in socket)) {
          res.writeHead(403, { 'content-type': 'text/plain' }).end(`refused: ${socket.message}`);
          return;
        }
        const upstream = request(
          {
            method: req.method,
            path: `${url.pathname}${url.search}`,
            headers: endToEnd(req.rawHeaders),
            setHost: false,
            createConnection: () => socket,
          },
          (up) => {
            res.writeHead(up.statusCode ?? 502, up.statusMessage, endToEnd(up.rawHeaders));
            up.pipe(res);
            up.on('error', () => res.destroy());
          },
        );
        // An upstream failure is a network error for the browser, as without a proxy.
        upstream.on('error', () => res.destroy());
        res.on('close', () => {
          upstream.destroy();
          socket.destroy();
        });
        req.pipe(upstream);
      },
      () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      },
    );
  };

  const onConnect = (req: IncomingMessage, client: Duplex, head: Buffer): void => {
    client.on('error', () => client.destroy());
    const target = splitTarget(req.url ?? '');
    if (target === undefined) {
      client.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    reach(target.host, target.port).then(
      (socket) => {
        if (!('write' in socket)) {
          client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
          return;
        }
        bind(client, socket);
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length > 0) socket.write(head);
        socket.pipe(client);
        client.pipe(socket);
      },
      () => client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'),
    );
  };

  const server = createServer(onRequest);
  server.on('connect', onConnect);
  // A plain WebSocket upgrade is not tunnelled; Chromium uses CONNECT for it through a proxy.
  server.on('upgrade', (_req, socket: Duplex) => socket.destroy());
  server.on('connection', (s) => track(s));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}`,
    refusals,
    close: () =>
      new Promise<void>((done) => {
        closed = true;
        for (const s of open) s.destroy();
        server.close(() => done());
      }),
  };
}
