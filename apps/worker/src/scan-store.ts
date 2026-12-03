/**
 * Scan one competitor and store the result (S08, shared with the S10f manual run, spec §6.3 step
 * 3): under the competitor's lock (lock.ts), the scan goes to the S04 identity engine; the new
 * state, the resource health, the record of the run and, for a night job, the job's end are stored
 * in one transaction, so a failed write keeps nothing of that scan.
 *
 * A busy lock throws `CompetitorBusy` before anything is read or stored. A missing manifest throws
 * too. A halted scan (Stop, a limit) is stored like any incomplete scan: what was read is applied,
 * nothing is removed (decision 39).
 */
import { applyScan, inTransaction, loadState, writeState } from '@betpromo/identity';
import type { Parser } from '@betpromo/parser';
import type { ClientBase } from 'pg';
import type { BrowserLauncher } from './browser-fetcher.ts';
import { fetcherFor } from './egress.ts';
import type { FetcherOptions } from './fetch-resource.ts';
import { deleteHealth, loadHealth, saveHealth } from './health.ts';
import { CompetitorBusy, withCompetitorLock } from './lock.ts';
import type { HaltReason } from './manual/budget.ts';
import type { NightRun } from './night.ts';
import type { Clock } from './pacer.ts';
import { Pacer } from './pacer.ts';
import { finishJob } from './queue.ts';
import { recordScan } from './record-scan.ts';
import type { ScanDeps, ScanTarget } from './scan.ts';
import { scanCompetitor } from './scan.ts';
import { TierFetchers } from './tiers.ts';

export interface StoreDeps {
  readonly clock: Clock;
  readonly launcher: BrowserLauncher;
  readonly fetcherOptions?: FetcherOptions;
  /** The parser for this target: it reads only the target's verticals (rule 8). */
  readonly parser: Parser;
  readonly newId: () => string;
  /** Part of the D11 key (parser-version.ts). */
  readonly parserVersion: string;
  readonly onProgress?: ScanDeps['onProgress'];
  readonly halt?: ScanDeps['halt'];
  readonly takeReport?: ScanDeps['takeReport'];
  readonly only?: ScanDeps['only'];
}

export interface StoreOptions {
  /** The night the scan is recorded under, YYYY-MM-DD (a manual run: the worker's local date). */
  readonly night: string;
  /** The night job to finish in the same transaction; absent for a manual scan. */
  readonly jobId?: number;
  /** The manual run (`manual_scans.id`) to record the scan under; absent for a night scan. */
  readonly manualScanId?: number;
}

const iso = (ms: number): string => new Date(ms).toISOString();

export async function scanAndStore(
  client: ClientBase,
  deps: StoreDeps,
  target: ScanTarget,
  opts: StoreOptions,
): Promise<NightRun & { readonly halted?: HaltReason }> {
  const locked = await withCompetitorLock(client, target.competitor_id, () =>
    scanAndStoreLocked(client, deps, target, opts),
  );
  if (!locked.ok) throw new CompetitorBusy(target.competitor_id);
  return locked.value;
}

async function scanAndStoreLocked(
  client: ClientBase,
  deps: StoreDeps,
  target: ScanTarget,
  opts: StoreOptions,
): Promise<NightRun & { readonly halted?: HaltReason }> {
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
      parser: deps.parser,
      clock: deps.clock,
      parserVersion: deps.parserVersion,
      ...(deps.onProgress === undefined ? {} : { onProgress: deps.onProgress }),
      ...(deps.halt === undefined ? {} : { halt: deps.halt }),
      ...(deps.takeReport === undefined ? {} : { takeReport: deps.takeReport }),
      ...(deps.only === undefined ? {} : { only: deps.only }),
    });
  } finally {
    await fetchers.close();
  }
  const result = applyScan(state, out.scan, deps.newId);
  await inTransaction(client, async () => {
    await writeState(client, result.state);
    await saveHealth(client, out.health);
    await deleteHealth(client, target.domain, out.removed_health);
    const finished = iso(deps.clock.now());
    await recordScan(client, {
      competitorId: target.competitor_id,
      night: opts.night,
      startedAt: started,
      finishedAt: finished,
      report: out.report,
      verticals: target.active_verticals,
      before: state,
      scan: out.scan,
      result,
      ...(opts.manualScanId === undefined ? {} : { manualScanId: opts.manualScanId }),
    });
    if (opts.jobId !== undefined) await finishJob(client, opts.jobId, { ok: true });
  });
  return {
    competitor_id: target.competitor_id,
    outcome: out.report.complete ? 'complete' : 'incomplete',
    reasons: out.report.reasons,
    diffs: result.diffs,
    ...(out.report.halted === undefined ? {} : { halted: out.report.halted }),
  };
}
