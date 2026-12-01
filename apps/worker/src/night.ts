/**
 * One night of the worker (S08): queue every enabled target in its slot of the night window,
 * then scan each when its slot comes, one after another. Each scan goes to the S04 identity
 * engine; the new state, the resource health, a record of the run and the job's end are stored in
 * one transaction, so a failed write keeps nothing of that scan (scan-store.ts, shared with the
 * manual run). One target's failure (no manifest, a crash, a competitor another session is
 * scanning) fails its job only; the night goes on.
 *
 * The alert built from the diffs is S12. Unattended nightly runs on real sites are S08b.
 */
import type { DiffItem } from '@betpromo/identity';
import type { Parser } from '@betpromo/parser';
import type { ClientBase } from 'pg';
import type { BrowserLauncher } from './browser-fetcher.ts';
import type { FetcherOptions } from './fetch-resource.ts';
import type { Clock } from './pacer.ts';
import { claimDue, enqueueNight, finishJob, recoverStale } from './queue.ts';
import type { ScanTarget } from './scan.ts';
import { scanAndStore } from './scan-store.ts';
import { nightPlan } from './schedule.ts';
import { loadTargets } from './targets.ts';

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
      const run = await scanAndStore(
        client,
        {
          clock: deps.clock,
          launcher: deps.launcher,
          ...(deps.fetcherOptions === undefined ? {} : { fetcherOptions: deps.fetcherOptions }),
          parser: deps.parserFor(target),
          newId: deps.newId,
          parserVersion: deps.parserVersion,
        },
        target,
        { night, jobId: job.id },
      );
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
