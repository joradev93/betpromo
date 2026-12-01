/**
 * The S10f suite's database (`betpromo_e2e_scan`), its seeds and the test-only scan worker's
 * controls. The scan server (port 3103) and the worker (apps/worker/src/test/serve-fake.ts) both
 * read this database; it belongs to S10f only, so a reset may empty every table.
 *
 * Projects are written by onboarding's own `createProject` (through the S10d seed's
 * `writeProject`). A learned site is S07's `saveManifest` with the worker's local test site as its
 * manifest, stored under the competitor's domain: the worker reads that site on 127.0.0.1 with a
 * scripted model, never a real site and never the Claude API. Test data only.
 */
import { parseManifest, saveManifest } from '@betpromo/manifest';
import pg from 'pg';
import { E2E_SCAN_DATABASE, e2eDatabaseUrl } from '../../db/e2e.ts';
import type { ItemKey } from '../../apps/worker/src/manual/store.ts';
import { createRun, requestStop } from '../../apps/worker/src/manual/store.ts';
import { writeProject } from '../s10d/seed.ts';
import { LIMITS, SCAN_UPLOADS, WORKER_CONTROL_URL } from './server.ts';

/** Never emptied: the migrations, and the worker's heartbeat (else "not running" for a moment). */
const KEPT = ['schema_migrations', 'worker_heartbeat'] as const;
/** Kept by a seed as well: the signed-up owner stays signed in. */
const ACCOUNT = ['users', 'sessions'] as const;

export async function withScanDatabase<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl(E2E_SCAN_DATABASE) });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function emptyTables(client: pg.ClientBase, keep: readonly string[]): Promise<void> {
  const { rows } = await client.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT (tablename = ANY($1))`,
    [keep],
  );
  if (rows.length === 0) return;
  await client.query(
    `TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
}

// ---------------------------------------------------------------------------------------------
// The worker's controls (serve-fake.ts)

async function control(method: 'GET' | 'POST', path: string): Promise<Response> {
  const res = await fetch(`${WORKER_CONTROL_URL}${path}`, { method });
  if (!res.ok) throw new Error(`e2e scan worker: ${method} ${path} answered ${String(res.status)}`);
  return res;
}

export const worker = {
  /** Model calls wait (`false`) or go through (`true`). */
  gate: async (open: boolean): Promise<void> => {
    await control('POST', open ? '/gate/open' : '/gate/close');
  },
  model: async (): Promise<{ calls: number; waiting: number }> =>
    (await control('GET', '/model')).json() as Promise<{ calls: number; waiting: number }>,
  /** Ends the worker loop: no heartbeat, no claim. Only while no run is in hand. */
  pause: async (): Promise<void> => {
    await control('POST', '/pause');
  },
  resume: async (): Promise<void> => {
    await control('POST', '/resume');
  },
  site: async (): Promise<{ origin: string; manifest: Record<string, unknown> }> =>
    (await control('GET', '/site')).json() as Promise<{
      origin: string;
      manifest: Record<string, unknown>;
    }>,
};

/**
 * Waits until the worker beats (its /health checks its own heartbeat row, not a row left by an
 * earlier worker process).
 */
export async function waitForWorker(): Promise<void> {
  const until = Date.now() + 30_000;
  for (;;) {
    const res = await fetch(`${WORKER_CONTROL_URL}/health`).catch(() => undefined);
    if (res?.ok === true) return;
    if (Date.now() > until) throw new Error('the e2e scan worker is not beating');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** The worker looks not running: its heartbeat row is gone (pause it first). */
export async function clearHeartbeat(): Promise<void> {
  await withScanDatabase((client) => client.query('DELETE FROM worker_heartbeat'));
}

/**
 * Ends any run a failed test left active, so a seed never empties tables under a run: the model
 * gate opens, a learning or queued run ends at once, a running one is asked to stop and the worker
 * ends it after its page.
 */
async function settleActiveRuns(): Promise<void> {
  await worker.gate(true);
  const until = Date.now() + 30_000;
  for (;;) {
    const active = await withScanDatabase(async (client) => {
      const { rows } = await client.query<{ id: number }>(
        `SELECT id FROM manual_scans WHERE status IN ('learning','queued','running')`,
      );
      for (const r of rows) await requestStop(client, Number(r.id));
      return rows.length;
    });
    if (active === 0) return;
    if (Date.now() > until) throw new Error('a run is still active after 30 s');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** No account, no session, no project: sign-up is open again. */
export async function resetScanDatabase(): Promise<void> {
  await settleActiveRuns();
  await withScanDatabase((client) => emptyTables(client, KEPT));
}

// ---------------------------------------------------------------------------------------------
// Projects

export interface ScanCompetitor {
  /** The promotions page as the operator typed it; the domain is taken from it. */
  readonly url: string;
  /** A site manifest is stored: the worker's local site under this competitor's domain. */
  readonly learned?: true;
}

export interface ScanProject {
  readonly website?: string;
  /** Text documents, staged and promoted as an upload is. */
  readonly documents?: readonly string[];
  readonly competitors?: readonly ScanCompetitor[];
}

export const domainOf = (url: string): string => new URL(url).hostname.replace(/^www\./, '');

/** Stores the worker's local site as `domain`'s manifest, as the extension's post would. */
export async function learnSite(domain: string): Promise<void> {
  const { manifest } = await worker.site();
  await withScanDatabase(async (client) => {
    await saveManifest(client, parseManifest({ ...manifest, domain }), new Date().toISOString());
  });
}

/**
 * Replaces everything but the account with this project: casino and live casino, UKGC, the given
 * website, documents and competitors; learned competitors get the local site's manifest. No run.
 */
export async function seedScanProject(project: ScanProject): Promise<void> {
  await settleActiveRuns();
  await withScanDatabase(async (client) => {
    await emptyTables(client, [...KEPT, ...ACCOUNT]);
    await writeProject(client, SCAN_UPLOADS, {
      ...(project.website === undefined ? {} : { website: project.website }),
      ...(project.documents === undefined ? {} : { documents: project.documents }),
      competitors: (project.competitors ?? []).map((c) => ({ url: c.url })),
    });
  });
  for (const c of project.competitors ?? []) {
    if (c.learned === true) await learnSite(domainOf(c.url));
  }
}

/** An earlier run this month that ended and spent `spentUsd` (the month's spend so far). */
export async function seedEarlierRun(spentUsd: number): Promise<void> {
  await withScanDatabase(async (client) => {
    await client.query(
      `INSERT INTO manual_scans (status, created_at, started_at, finished_at, limits, spent_usd)
       VALUES ('done', now(), now(), now(), $1, $2)`,
      [
        JSON.stringify({
          run_usd: LIMITS.runUsd,
          month_usd: LIMITS.monthUsd,
          model_calls: LIMITS.modelCalls,
        }),
        spentUsd,
      ],
    );
  });
}

/**
 * A queued run of the listed competitors and the checks, written by the run store as a start with
 * nothing to learn writes it (the page's start refuses while the worker is not running).
 */
export async function queueRun(): Promise<number> {
  return withScanDatabase(async (client) => {
    const { rows } = await client.query<{ competitor_id: string }>(
      `SELECT competitor_id FROM scan_targets ORDER BY domain COLLATE "C"`,
    );
    const items: ItemKey[] = [
      ...rows.map((r): ItemKey => `competitor:${r.competitor_id}`),
      'compliance',
      'comparison',
    ];
    const created = await createRun(client, {
      items: items.map((key) => ({ key, learn: false })),
      limits: LIMITS,
      now: new Date(),
    });
    if (!('id' in created)) throw new Error(`run not created: ${created.refused}`);
    return created.id;
  });
}

// ---------------------------------------------------------------------------------------------
// Reads

export interface StoredRun {
  readonly status: string;
  readonly endReason: string | null;
  readonly spentUsd: number;
  readonly modelCalls: number;
}

export async function runCount(): Promise<number> {
  return withScanDatabase(async (client) => {
    const { rows } = await client.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM manual_scans',
    );
    return rows[0]?.n ?? -1;
  });
}

/** The newest run as stored. */
export async function latestRun(): Promise<StoredRun> {
  return withScanDatabase(async (client) => {
    const { rows } = await client.query<{
      status: string;
      end_reason: string | null;
      spent_usd: string;
      model_calls: number;
    }>(
      `SELECT status, end_reason, spent_usd, model_calls FROM manual_scans ORDER BY id DESC LIMIT 1`,
    );
    const r = rows[0];
    if (r === undefined) throw new Error('no run stored');
    return {
      status: r.status,
      endReason: r.end_reason,
      spentUsd: Number(r.spent_usd),
      modelCalls: r.model_calls,
    };
  });
}

/** The stored learning failure of the competitor with this domain; null when none. */
export async function learningFailure(domain: string): Promise<string | null> {
  return withScanDatabase(async (client) => {
    const { rows } = await client.query<{ last_failure: string | null }>(
      `SELECT l.last_failure FROM competitor_learning l
         JOIN scan_targets t ON t.competitor_id = l.competitor_id
        WHERE t.domain = $1`,
      [domain],
    );
    const [row] = rows;
    if (row === undefined) throw new Error(`no learning row for ${domain}`);
    return row.last_failure;
  });
}

/** How many reading steps of the newest run are stored as done (none may be, before its event). */
export async function doneReadSteps(): Promise<number> {
  return withScanDatabase(async (client) => {
    const { rows } = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM manual_scan_steps
        WHERE run_id = (SELECT max(id) FROM manual_scans) AND phase <> 'learn' AND state = 'done'`,
    );
    return rows[0]?.n ?? -1;
  });
}
