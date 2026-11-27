/**
 * One night of the worker (S08): queue every enabled target in its slot of the night window,
 * then scan each when its slot comes, one after another. Each scan goes to the S04 identity
 * engine; the new state, the resource health, a record of the run and the job's end are stored in
 * one transaction, so a failed write keeps nothing of that scan. One target's failure (no
 * manifest, a crash) fails its job only; the night goes on.
 *
 * The alert built from the diffs is S12. Unattended nightly runs on real sites are S08b.
 */
import type { DiffItem } from '@betpromo/identity';
import { applyScan, inTransaction, loadState, writeState } from '@betpromo/identity';
import type { Parser } from '@betpromo/parser';
import type { ClientBase } from 'pg';
import type { BrowserLauncher } from './browser-fetcher.ts';
import { fetcherFor } from './egress.ts';
import type { FetcherOptions } from './fetch-resource.ts';
import { deleteHealth, loadHealth, saveHealth } from './health.ts';
import type { Clock } from './pacer.ts';
import { Pacer } from './pacer.ts';
import { claimDue, enqueueNight, finishJob, recoverStale } from './queue.ts';
import type { ScanTarget } from './scan.ts';
import { scanCompetitor } from './scan.ts';
import { nightPlan } from './schedule.ts';
import { loadTargets } from './targets.ts';
import { TierFetchers } from './tiers.ts';

export interface NightDeps {
  readonly clock: Clock;
  readonly launcher: BrowserLauncher;
  readonly fetcherOptions?: FetcherOptions;
  /** The parser for one target: it reads only that operator's verticals (rule 8). */
  readonly parserFor: (target: ScanTarget) => Parser;
  readonly newId: () => string;
  /** The worker machine's offset from UTC; the night window is local time. */
  readonly tzOffsetMinutes: number;
  /** Part of the D11 key (parser-version.ts). */
  readonly parserVersion: string;
}

export type NightRun =
  | {
      readonly competitor_id: string;
      readonly outcome: 'complete' | 'incomplete';
      readonly reasons: readonly string[];
      readonly diffs: readonly DiffItem[];
    }
  | {
      readonly competitor_id: string;
      readonly outcome: 'failed';
      readonly error: string;
      readonly diffs: readonly DiffItem[];
    };

const iso = (ms: number): string => new Date(ms).toISOString();

export async function runNight(
  client: ClientBase,
  deps: NightDeps,
  night: string,
): Promise<{ runs: NightRun[] }> {
  const { clock } = deps;
  await recoverStale(client, iso(clock.now()));
  const targets = new Map((await loadTargets(client)).map((t) => [t.competitor_id, t]));
  await enqueueNight(client, night, nightPlan(night, [...targets.keys()], deps.tzOffsetMinutes));

  const runs: NightRun[] = [];
  for (;;) {
    const job = await claimDue(client, iso(clock.now()));
    if (job === undefined) {
      const next = await nextRunAfter(client, night);
      if (next === undefined) break;
      await clock.sleep(Math.max(0, next - clock.now()));
      continue;
    }
    const target = targets.get(job.competitor_id);
    try {
      if (target === undefined) throw new Error(`no enabled scan target ${job.competitor_id}`);
      const run = await scanTarget(client, deps, target, night, job.id);
      runs.push(run);
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      runs.push({ competitor_id: job.competitor_id, outcome: 'failed', error, diffs: [] });
      await finishJob(client, job.id, { ok: false, error });
    }
  }
  return { runs };
}

/** The start time of the night's next queued job, or undefined when none is left. */
async function nextRunAfter(client: ClientBase, night: string): Promise<number | undefined> {
  const { rows } = await client.query<{ run_after: Date }>(
    `SELECT min(run_after) AS run_after FROM scan_jobs WHERE night = $1 AND status = 'queued'`,
    [night],
  );
  const at = rows[0]?.run_after;
  return at === null || at === undefined ? undefined : at.getTime();
}

async function scanTarget(
  client: ClientBase,
  deps: NightDeps,
  target: ScanTarget,
  night: string,
  jobId: number,
): Promise<NightRun> {
  // Read raw: a manifest that no longer validates is scanned as broken (resources go stale),
  // not skipped.
  const { rows } = await client.query<{ manifest: unknown }>(
    'SELECT manifest FROM site_manifests WHERE domain = $1',
    [target.domain],
  );
  if (rows[0] === undefined) throw new Error(`no site manifest for ${target.domain}`);
  const started = iso(deps.clock.now());
  const state = await loadState(client, target.competitor_id);
  const health = await loadHealth(client, target.domain);
  const fetchers = new TierFetchers(
    fetcherFor(target.egress, deps.fetcherOptions),
    deps.launcher,
    new Pacer(deps.clock),
  );
  let out;
  try {
    out = await scanCompetitor(target, rows[0].manifest, state, health, {
      fetchers,
      parser: deps.parserFor(target),
      clock: deps.clock,
      parserVersion: deps.parserVersion,
    });
  } finally {
    await fetchers.close();
  }
  const result = applyScan(state, out.scan, deps.newId);
  await inTransaction(client, async () => {
    await writeState(client, result.state);
    await saveHealth(client, out.health);
    await deleteHealth(client, target.domain, out.removed_health);
    await client.query(
      `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        target.competitor_id,
        night,
        started,
        iso(deps.clock.now()),
        out.report.complete,
        JSON.stringify({ ...out.report, diffs: result.diffs.length }),
      ],
    );
    await finishJob(client, jobId, { ok: true });
  });
  return {
    competitor_id: target.competitor_id,
    outcome: out.report.complete ? 'complete' : 'incomplete',
    reasons: out.report.reasons,
    diffs: result.diffs,
  };
}
