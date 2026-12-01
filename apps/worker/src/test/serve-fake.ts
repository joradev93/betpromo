/**
 * TEST ONLY — the scan worker of the S10f e2e suite (playwright.config.ts, project `scan`).
 * Nothing in the product imports this file (tests/guards/fake-worker-isolation.unit.test.ts).
 *
 * It runs the real `serveLoop` (serve.ts) and the real run executor against the e2e scan database
 * only, with three test parts in place of the real world:
 * - a scripted model client (`fakeModel`) instead of the Claude API: it answers each promotion page
 *   with one casino promotion named after the page heading, with usage, as the scan model. It never
 *   loads `.env` and never reads an API key;
 * - the local test site of the worker's integration tests (test/site.ts) on 127.0.0.1, which the
 *   e2e seed stores as each learned competitor's site manifest (GET /site);
 * - fetchers that reach 127.0.0.1 only: every host name is refused before any lookup.
 *
 * A control server on 127.0.0.1 (port BETPROMO_E2E_CONTROL_PORT, 4103 by default) lets a test hold the model (so it can see a page "in
 * progress" before the next event), read how many calls were made, and pause or resume the worker
 * (its heartbeat stops while paused):
 *   GET  /health        200 while this process's heartbeat is fresh (under 5 s), else 503
 *   GET  /site          { origin, manifest } of the local site (manifest domain 127.0.0.1)
 *   GET  /model         { calls, waiting }
 *   POST /gate/close    model calls wait …
 *   POST /gate/open     … until the gate opens
 *   POST /pause         ends the worker loop (call it only while no run is in hand)
 *   POST /resume        starts it again
 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCAN_PARSER_MODEL } from '@betpromo/domain';
import type { ModelClient, ModelRequest, Usage } from '@betpromo/parser';
import pg from 'pg';
import { databaseUrl } from '../../../../db/config.ts';
import { E2E_SCAN_DATABASE } from '../../../../db/e2e.ts';
import { currentRuleset } from '../../../web/src/data/ruleset.ts';
import { uploadsDir } from '../../../web/src/uploads/store.ts';
import { playwrightLauncher } from '../browser-fetcher.ts';
import type { FetcherOptions } from '../fetch-resource.ts';
import type { Clock } from '../pacer.ts';
import { WORKER_NAME, serveLoop } from '../serve.ts';
import { promo, startTestSite } from './site.ts';

/** The control server's port when BETPROMO_E2E_CONTROL_PORT is not set. */
export const CONTROL_PORT = 4103;
/** What every scripted reply reports it used: a small, real-looking amount. */
export const FAKE_USAGE: Usage = { input_tokens: 1000, output_tokens: 500 };
/** The worker loop's tick: shorter than the real 2 s, so the suite does not wait for it. */
const TICK_MS = 500;
/** The promotions of the local site: two casino offers, each on its own page. */
export const SITE_PROMOS = [
  promo('cash', 'Casino Cashback', 'casino'),
  promo('spins', 'Friday Spins', 'casino'),
] as const;

export interface ModelGate {
  open(): void;
  close(): void;
  /** Resolves at once while open; otherwise when the gate next opens. */
  pass(): Promise<void>;
}

/** Starts open. */
export function modelGate(): ModelGate {
  let opened: Promise<void> | undefined;
  let release: (() => void) | undefined;
  return {
    open: () => {
      release?.();
      opened = undefined;
      release = undefined;
    },
    close: () => {
      if (opened !== undefined) return;
      opened = new Promise((resolve) => {
        release = resolve;
      });
    },
    pass: () => opened ?? Promise.resolve(),
  };
}

export interface FakeModel extends ModelClient {
  /** Calls made so far, and how many of them wait at the gate now. */
  stats(): { readonly calls: number; readonly waiting: number };
}

const NOT_STATED = Object.fromEntries(
  ['attaches_to', 'earned_when', 'effect', 'reward_form'].map((q) => [
    q,
    { value: 'not_stated', evidence: '' },
  ]),
);

/**
 * A scripted model client: each page gets one casino promotion named after its heading (line 1
 * of the numbered page text), as the extraction schema asks for it. Both passes of a page get the
 * same answer, so they agree.
 */
export function fakeModel(gate: ModelGate): FakeModel {
  let calls = 0;
  let waiting = 0;
  return {
    stats: () => ({ calls, waiting }),
    async complete(req: ModelRequest) {
      calls += 1;
      waiting += 1;
      try {
        await gate.pass();
      } finally {
        waiting -= 1;
      }
      const name = /^1\| # (.+)$/m.exec(req.user)?.[1] ?? 'Unknown';
      return {
        ok: true,
        text: JSON.stringify({
          promotions: [
            {
              name,
              raw_lines: [{ from: 1, to: 2 }],
              promotion_fields: '{}',
              components: [{ vertical: 'casino', ...NOT_STATED, fields: '{}' }],
            },
          ],
        }),
        stopReason: 'end_turn',
        model: SCAN_PARSER_MODEL,
        usage: FAKE_USAGE,
      };
    },
  };
}

/** Throws unless `url` names the e2e scan database: this worker never touches another one. */
export function assertScanDatabase(url: string): void {
  let name: string | undefined;
  try {
    name = new URL(url).pathname.replace(/^\//, '');
  } catch {
    name = undefined;
  }
  if (name !== E2E_SCAN_DATABASE) {
    throw new Error(`the e2e scan worker runs only against ${E2E_SCAN_DATABASE}`);
  }
}

/** Real time, with the spacing between requests to the local site cut short. */
const testClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, Math.min(ms, 100))),
};

/** Every host name is refused before a lookup: only address literals (127.0.0.1) are reached. */
const noLookup = (host: string): Promise<readonly string[]> =>
  Promise.reject(new Error(`the e2e scan worker does not look up ${host}`));

async function main(): Promise<void> {
  // The real key is never needed here; make sure nothing could pick it up from the environment.
  delete process.env['ANTHROPIC_API_KEY'];
  const url = databaseUrl();
  assertScanDatabase(url);

  const gate = modelGate();
  const model = fakeModel(gate);
  const site = await startTestSite(SITE_PROMOS);
  const fetcherOptions: FetcherOptions = { allowLocal: true, resolve: noLookup };

  const client = new pg.Client({ connectionString: url });
  const beatClient = new pg.Client({ connectionString: url });
  await client.connect();
  await beatClient.connect();

  let loop: { readonly controller: AbortController; readonly done: Promise<void> } | undefined;
  // False while paused (or closing): a refused start is not tried again.
  let wanted = true;
  let closing = false;
  const start = (): void => {
    if (loop !== undefined || !wanted || closing) return;
    const controller = new AbortController();
    const done = serveLoop({
      client,
      beatClient,
      runDeps: {
        clock: testClock,
        launcher: playwrightLauncher({ allowLocal: true, resolve: noLookup }),
        fetcherOptions,
        model,
        newId: randomUUID,
        tzOffsetMinutes: -new Date().getTimezoneOffset(),
        parserVersion: 'e2e-fake-1',
        // As in serve.ts: the compliance step loads the ruleset with the own rules under the
        // re-check lock, right before it re-checks.
        rulesetFor: currentRuleset,
        uploadsDir: uploadsDir(),
      },
      worker: WORKER_NAME,
      pid: process.pid,
      tickMs: TICK_MS,
      signal: controller.signal,
    }).then(({ refusedBy }) => {
      if (refusedBy === undefined) return;
      // Usually the worker of the previous e2e run, whose heartbeat is still under 15 s old:
      // not started (/health answers 503) and tried again until that heartbeat ages out.
      console.error(
        `e2e scan worker: a worker with pid ${String(refusedBy)} beat recently; trying again`,
      );
      if (loop === current) loop = undefined;
      setTimeout(start, 1000);
    });
    const current = { controller, done };
    loop = current;
  };
  const pause = async (): Promise<void> => {
    wanted = false;
    const current = loop;
    if (current === undefined) return;
    current.controller.abort();
    await current.done;
    loop = undefined;
  };

  const control = createServer((req, res) => {
    const route = `${req.method ?? 'GET'} ${req.url ?? '/'}`;
    const json = (body: unknown): void => {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    };
    const ok = (): void => {
      res.writeHead(204).end();
    };
    switch (route) {
      case 'GET /health':
        // Truthful: this process beats, not merely a row left by an earlier worker process.
        void beatClient
          .query(
            `SELECT 1 FROM worker_heartbeat
              WHERE worker = $1 AND pid = $2 AND seen_at > now() - interval '5 seconds'`,
            [WORKER_NAME, process.pid],
          )
          .then(
            ({ rows }) => rows.length > 0,
            () => false,
          )
          .then((beating) => {
            res
              .writeHead(beating && loop !== undefined ? 200 : 503, {
                'content-type': 'text/plain',
              })
              .end(beating ? 'ok' : 'not beating');
          });
        return;
      case 'GET /site':
        json({ origin: site.origin, manifest: site.manifest() });
        return;
      case 'GET /model':
        json(model.stats());
        return;
      case 'POST /gate/open':
        gate.open();
        ok();
        return;
      case 'POST /gate/close':
        gate.close();
        ok();
        return;
      case 'POST /pause':
        void pause().then(ok);
        return;
      case 'POST /resume':
        wanted = true;
        start();
        ok();
        return;
      default:
        res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    }
  });

  const shutdown = async (): Promise<void> => {
    if (closing) return;
    closing = true;
    gate.open();
    await pause();
    control.close();
    await site.close();
    await client.end();
    await beatClient.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  start();
  const port = Number(process.env['BETPROMO_E2E_CONTROL_PORT'] ?? CONTROL_PORT);
  await new Promise<void>((resolve) => control.listen(port, '127.0.0.1', resolve));
  console.log(
    `e2e scan worker: ${E2E_SCAN_DATABASE}, site ${site.origin}, control http://127.0.0.1:${String(port)}`,
  );
}

// Run only as the entry point (`tsx apps/worker/src/test/serve-fake.ts`), not when its test imports it.
function isEntry(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}
if (isEntry()) await main();
