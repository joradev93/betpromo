/**
 * A local HTTP server for integration tests: serves recorded fixture bodies on 127.0.0.1 so a
 * manifest can be replayed with a real HTTP client and no network (AGENTS.md test policy).
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FixtureRequest {
  readonly method: string;
  /** Path and query, e.g. `/NewsPromo/GetData?x=1`. */
  readonly path: string;
  readonly body: string;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
}

export interface FixtureResponse {
  readonly status?: number;
  readonly location?: string;
  readonly type: string;
  readonly body: string;
}

export type FixtureRoutes = (req: FixtureRequest) => FixtureResponse | undefined;

export async function startFixtureServer(
  routes: FixtureRoutes,
): Promise<{ origin: string; requests: FixtureRequest[]; close(): Promise<void> }> {
  const requests: FixtureRequest[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const request: FixtureRequest = {
        method: req.method ?? 'GET',
        path: req.url ?? '/',
        body: Buffer.concat(chunks).toString('utf8'),
        headers: req.headers,
      };
      requests.push(request);
      const answer = routes(request);
      if (answer === undefined) {
        res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
        return;
      }
      res
        .writeHead(answer.status ?? 200, {
          'content-type': `${answer.type}; charset=utf-8`,
          ...(answer.location === undefined ? {} : { location: answer.location }),
        })
        .end(answer.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}
