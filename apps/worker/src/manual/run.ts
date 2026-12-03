/**
 * The manual scan run executor (S10f spec §6.1, §6.3, §6.4). It takes a claimed run and reads its
 * items in run order, one source at a time: the operator's own website, the documents, then the
 * competitors; then it runs the checks (compliance, comparison) and ends the run.
 *
 * - Every model call of the run goes through one budget guard (budget.ts): strict run, month and
 *   call limits; each completed call is added to the run row (`addSpend`).
 * - Steps hold codes and numbers only, never error text: the words live in the web app
 *   (`scan/copy.ts`), where the forbidden-claims and LOG_FORBIDDEN tests cover them.
 * - Stop (`stop_requested`, refreshed before each item and after each scan event, or the worker's
 *   own stop signal) and a limit or no credit (`ScanHalted` from the guard) end the reading: the
 *   source in hand keeps what it read as an incomplete scan (nothing removed, decision 39), the
 *   remaining sources are skipped with the halt reason, and the checks are skipped ('run_ended').
 * - A run that is no longer this worker's (failed as dead by the page, or claimed by another
 *   worker; read with Stop) ends the reading the same way, but nothing more is written to it.
 * - Any other problem stays inside its source: a skipped or failed source never blocks the next.
 *
 * Worker only: it imports the parser, Playwright and the budget guard.
 */
import type { Ruleset } from '@betpromo/compliance';
import type { Vertical } from '@betpromo/domain';
import { SCAN_PARSER_MODEL, activeVerticals } from '@betpromo/domain';
import type { ModelClient } from '@betpromo/parser';
import type { ClientBase } from 'pg';
import { activeRuleCount, recheckStale } from '../../../web/src/data/compliance-store.ts';
import { recheckStaleGenerated } from '../../../web/src/data/generation-store.ts';
import type { RulesetLoader } from '../../../web/src/data/ruleset.ts';
import { withLatestRuleset } from '../../../web/src/data/ruleset.ts';
import type { Workspace } from '../../../web/src/data/workspace.ts';
import { loadWorkspace } from '../../../web/src/data/workspace.ts';
import type { BrowserLauncher } from '../browser-fetcher.ts';
import { fetcherFor, parseEgress } from '../egress.ts';
import type { FetcherOptions } from '../fetch-resource.ts';
import { liveParser, parseReportBox } from '../live-parser.ts';
import { CompetitorBusy } from '../lock.ts';
import type { Clock } from '../pacer.ts';
import { Pacer } from '../pacer.ts';
import type { ScanDeps, ScanTarget } from '../scan.ts';
import { scanAndStore } from '../scan-store.ts';
import { TierFetchers } from '../tiers.ts';
import type { HaltReason } from './budget.ts';
import { budgetedClient } from './budget.ts';
import { readOwnDocument } from './own-documents.ts';
import { debugEntry, parseDebugRecorder, writeParseDebug } from './parse-debug.ts';
import type { SiteSteps } from './scan-steps.ts';
import { siteSteps } from './scan-steps.ts';
import { ownWebsiteTarget, readOwnWebsite } from './own-website.ts';
import type { ItemKey, LearnOutcome, RunRow, StepPhase, StepState } from './store.ts';
import {
  addSpend,
  appendStep,
  finishRun,
  monthSpent,
  recordCall,
  failedPageUrl,
  recordFailure,
  setStepState,
} from './store.ts';

export interface RunDeps {
  readonly clock: Clock;
  readonly launcher: BrowserLauncher;
  readonly fetcherOptions?: FetcherOptions;
  /** The unguarded model client; the run wraps it in the budget guard. */
  readonly model: ModelClient;
  readonly newId: () => string;
  /** The worker's offset east of UTC in minutes (-getTimezoneOffset()): local date and month. */
  readonly tzOffsetMinutes: number;
  /** Part of the D11 key (parser-version.ts). */
  readonly parserVersion: string;
  /**
   * Loads the workspace ruleset (`currentRuleset` in production). Called by the compliance step
   * under the re-check lock, right before it re-checks, never at claim time: own rules saved while
   * the run reads count, and the step never stores results of a ruleset older than a re-check
   * that ran meanwhile. A loader that fails fails that step only; the run still ends.
   */
  readonly rulesetFor: RulesetLoader;
  /** Where uploaded documents are stored. */
  readonly uploadsDir: string;
  /**
   * Where pages that were not read (not_sure, parse_failed) leave their model calls for diagnosis
   * (parse-debug.ts). Absent: nothing is written.
   */
  readonly parseDebugDir?: string;
}

export interface RunOptions {
  /** `${worker}:${pid}`, as the run was claimed; `finishRun` only ends a run it claimed. */
  readonly claimant: string;
  /** The worker's own stop (Ctrl+C): halts the reading as Stop does. */
  readonly stop?: AbortSignal;
}

/**
 * Why a source was skipped, as stored in a `skipped` step's `data.reason`. A halt reason when the
 * reading ended before the source; 'run_ended' for a check after a halt.
 */
export type SkipReason =
  | 'not_learned'
  | 'learning_failed'
  | 'needs_extension'
  | 'not_in_setup'
  | 'busy'
  | 'run_ended'
  | 'no_active_rules'
  | 'no_own_promotions'
  | 'no_competitor_promotions'
  /** A page to read again whose address the run it failed in did not keep. */
  | 'retry_unknown'
  | HaltReason;

/**
 * Runs a claimed run to its end and ends it: 'done', or 'stopped' with the halt reason. An error
 * outside every source (the database went away) fails the run as 'worker_stopped'. When the run
 * was already ended elsewhere (the dead-worker check), it is left as it is.
 */
export async function runManualScan(
  client: ClientBase,
  deps: RunDeps,
  run: RunRow,
  opts: RunOptions,
): Promise<void> {
  const now = (): Date => new Date(deps.clock.now());
  let ended: boolean;
  try {
    const { halted } = await execute(client, deps, run, opts);
    ended = await finishRun(
      client,
      run.id,
      halted === undefined ? 'done' : 'stopped',
      halted,
      now(),
      opts.claimant,
    );
  } catch (error) {
    console.error(`manual scan ${String(run.id)}: the run failed`, error);
    ended = await finishRun(client, run.id, 'failed', 'worker_stopped', now(), opts.claimant).catch(
      (e: unknown) => {
        console.error(`manual scan ${String(run.id)}: cannot end the run`, e);
        return true;
      },
    );
  }
  if (!ended) {
    console.error(
      `manual scan ${String(run.id)}: already ended elsewhere (failed or claimed by another worker); left as it is`,
    );
  }
}

/** The local calendar date of `ms`, YYYY-MM-DD: the competitor scan's `night`, compliance's today. */
export function localDate(ms: number, tzOffsetMinutes: number): string {
  return new Date(ms + tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

/** One source or check of the run; `site` is its scan's step writer, once a scan started. */
interface Item {
  readonly key: ItemKey;
  readonly phase: StepPhase;
  /** Reads one page again (RunItem.retry). */
  readonly retry?: { readonly of: number; readonly index: number };
  site?: SiteSteps;
}

type ReadKey = Exclude<ItemKey, 'compliance' | 'comparison'>;

async function execute(
  client: ClientBase,
  deps: RunDeps,
  run: RunRow,
  opts: RunOptions,
): Promise<{ halted?: HaltReason }> {
  const now = (): Date => new Date(deps.clock.now());
  const today = localDate(deps.clock.now(), deps.tzOffsetMinutes);
  const workspace = await loadWorkspace(client);
  const learned = await learnOutcomes(client, run.id);

  // The month's spend before this run: the run's own spend so far is not "before" (0 at claim).
  // The run counts in the month it was started in (created_at), as monthSpent sums it, also when
  // the worker reads it after midnight at the month's end.
  const monthBefore =
    (await monthSpent(client, new Date(run.createdAt), deps.tzOffsetMinutes)) - run.spentUsd;
  // The source in hand, for the call log: every model call is made while one source is read.
  let current: ItemKey = run.items[0]?.key ?? 'own-website';
  // The model calls of the page being read, for the parse debug log (parse-debug.ts).
  const debug = parseDebugRecorder();
  let debugName: string | undefined;
  const model = budgetedClient(
    deps.model,
    {
      limits: run.limits,
      monthSpentBefore: Math.max(0, monthBefore),
      record: async (usd, call) => {
        await addSpend(client, run.id, usd, 1);
        // The call log is diagnosis: a failed write never fails the call or the run.
        await recordCall(client, run.id, current, call, usd, now()).catch((error: unknown) => {
          console.error(`manual scan ${String(run.id)}: cannot store a call`, error);
        });
      },
    },
    SCAN_PARSER_MODEL,
  );

  let stopRequested = run.stopRequested;
  // The run is no longer this worker's: the page failed it as dead (failDeadRuns) or another worker
  // holds it. Reading stops and nothing more is written to it; its end reason stays as set there.
  let lost = false;
  const refreshStop = async (): Promise<void> => {
    const { rows } = await client.query<{
      stop_requested: boolean;
      status: string;
      claimed_by: string | null;
    }>('SELECT stop_requested, status, claimed_by FROM manual_scans WHERE id = $1', [run.id]);
    const row = rows[0];
    stopRequested = row?.stop_requested === true;
    if (!lost && (row?.status !== 'running' || row.claimed_by !== opts.claimant)) {
      lost = true;
      console.error(
        `manual scan ${String(run.id)}: the run was ended elsewhere or claimed by another worker; reading stops`,
      );
    }
  };
  /** Synchronous, as `ScanDeps.halt`: the cached flags, refreshed by the async event handler. */
  const halt = (): HaltReason | undefined =>
    lost ? 'run_lost' : stopRequested || opts.stop?.aborted === true ? 'stopped_by_you' : undefined;

  const step = async (
    item: Item,
    kind: string,
    state: StepState,
    data: Record<string, unknown>,
  ): Promise<number> =>
    lost
      ? 0
      : appendStep(
          client,
          run.id,
          { itemKey: item.key, phase: item.phase, kind, data, state },
          now(),
        );
  const skip = (item: Item, reason: SkipReason): Promise<number> =>
    step(item, 'skipped', 'skipped', { reason });

  // Each source's reading. Returns the halt that ended it, if any.
  const readWebsite = async (item: Item): Promise<HaltReason | undefined> => {
    const { rows } = await client.query<{ id: string; ref: string }>(
      `SELECT id, ref FROM own_sources WHERE kind = 'website' ORDER BY added_at, id LIMIT 1`,
    );
    const source = rows[0];
    if (workspace === undefined || source === undefined) {
      await skip(item, 'not_in_setup');
      return undefined;
    }
    if (await skippedByLearning(item)) return undefined;
    const target = ownWebsiteTarget(workspace, source.ref);
    if (!(await hasManifest(client, target.domain))) {
      await skip(item, 'not_learned');
      return undefined;
    }
    const only = await retryPage(item);
    if (only === null) return undefined;
    const scan = scanDeps(item, target, only);
    const fetchers = new TierFetchers(
      fetcherFor(target.egress, deps.fetcherOptions),
      deps.launcher,
      new Pacer(deps.clock),
    );
    try {
      const out = await readOwnWebsite(
        client,
        { ...scan.deps, fetchers, newId: deps.newId },
        target,
        source.id,
      );
      await scan.applied(out.complete);
      return out.halted;
    } catch (error) {
      if (!(error instanceof CompetitorBusy)) throw error;
      await skip(item, 'busy');
      return undefined;
    } finally {
      await fetchers.close();
    }
  };

  const readDocument = async (item: Item, id: string): Promise<HaltReason | undefined> => {
    const { rows } = await client.query<{ ref: string; name: string; added_at: Date }>(
      `SELECT ref, name, added_at FROM own_sources WHERE id = $1 AND kind = 'document'`,
      [id],
    );
    const source = rows[0];
    if (workspace === undefined || source === undefined) {
      await skip(item, 'not_in_setup');
      return undefined;
    }
    const out = await readOwnDocument(
      client,
      { id, ref: source.ref, name: source.name, addedAt: source.added_at.toISOString() },
      {
        client: model,
        verticals: activeVerticals(workspace.products),
        uploadsDir: deps.uploadsDir,
      },
      now(),
    );
    switch (out.kind) {
      case 'read':
        await step(item, 'document_read', 'done', { promotions: out.promotions });
        return undefined;
      case 'already_read':
        await step(item, 'already_read', 'done', { readAt: out.readAt });
        return undefined;
      case 'failed':
        // The reason may name a file or a library: the console only, never the page.
        console.error(`manual scan ${String(run.id)}: ${item.key} not read: ${out.reason}`);
        await step(item, 'document_read', 'failed', { failure: 'read_failed' });
        return undefined;
      case 'halted':
        await skip(item, out.reason);
        return out.reason;
    }
  };

  const readCompetitor = async (item: Item, id: string): Promise<HaltReason | undefined> => {
    const target =
      workspace === undefined ? undefined : (await listedTargets(client, workspace)).get(id);
    if (target === undefined) {
      await skip(item, 'not_in_setup');
      return undefined;
    }
    if (await skippedByLearning(item)) return undefined;
    if (!(await hasManifest(client, target.domain))) {
      await skip(item, 'not_learned');
      return undefined;
    }
    const only = await retryPage(item);
    if (only === null) return undefined;
    const scan = scanDeps(item, target, only);
    try {
      const out = await scanAndStore(
        client,
        {
          launcher: deps.launcher,
          ...(deps.fetcherOptions === undefined ? {} : { fetcherOptions: deps.fetcherOptions }),
          newId: deps.newId,
          ...scan.deps,
        },
        target,
        { night: today, manualScanId: run.id },
      );
      await scan.applied(out.outcome === 'complete');
      return out.halted;
    } catch (error) {
      if (!(error instanceof CompetitorBusy)) throw error;
      await skip(item, 'busy');
      return undefined;
    }
  };

  /**
   * The page a retry item reads again: undefined for an ordinary item, null (the item skipped) when
   * the run the page failed in kept no address for it.
   */
  const retryPage = async (item: Item): Promise<string | undefined | null> => {
    if (item.retry === undefined) return undefined;
    const url = await failedPageUrl(client, item.retry.of, item.key, item.retry.index);
    if (url !== undefined) return url;
    await skip(item, 'retry_unknown');
    return null;
  };

  /** Skips a site whose learning in this run failed or was skipped (spec §6.2). */
  const skippedByLearning = async (item: Item): Promise<boolean> => {
    const outcome = learned.get(item.key);
    if (outcome?.kind === 'failed') {
      await skip(item, 'learning_failed');
      return true;
    }
    if (outcome?.kind === 'skipped') {
      await skip(item, 'needs_extension');
      return true;
    }
    return false;
  };

  /** The scan hooks of one site: its events become steps (scan-steps.ts), Stop is re-read. */
  const scanDeps = (
    item: Item,
    target: ScanTarget,
    only: string | undefined,
  ): {
    deps: Pick<
      ScanDeps,
      'parser' | 'clock' | 'parserVersion' | 'onProgress' | 'halt' | 'takeReport' | 'only'
    >;
    applied: (complete: boolean) => Promise<void>;
  } => {
    const box = parseReportBox();
    const site = siteSteps({
      add: (kind, state, data) => step(item, kind, state, data),
      set: async (id, state, data) => {
        if (!lost) await setStepState(client, id, state, data);
      },
    });
    item.site = site;
    return {
      deps: {
        parser: liveParser(target, {
          client: debug.wrap(model),
          capturedAt: today,
          onReport: box.onReport,
        }),
        clock: deps.clock,
        parserVersion: deps.parserVersion,
        onProgress: async (e) => {
          if (e.kind === 'item_started') {
            debug.reset();
            debugName = e.name;
          }
          await site.onProgress(e);
          if (
            e.kind === 'item_failed' &&
            (e.failure === 'not_sure' || e.failure === 'parse_failed') &&
            deps.parseDebugDir !== undefined
          ) {
            const page = {
              runId: run.id,
              itemKey: item.key,
              index: e.index,
              ...(debugName === undefined ? {} : { name: debugName }),
              failure: e.failure,
              detail: e.detail ?? '',
            };
            // Diagnosis only: a failed write never fails the page or the run.
            await writeParseDebug(deps.parseDebugDir, debugEntry(page, debug.calls(), now())).catch(
              (error: unknown) => {
                console.error(
                  `manual scan ${String(run.id)}: cannot write the parse debug log`,
                  error,
                );
              },
            );
          }
          if (e.kind === 'item_failed' && e.detail !== undefined && !lost) {
            const failure = {
              index: e.index,
              code: e.failure,
              reason: e.detail,
              ...(e.url === undefined ? {} : { url: e.url }),
            };
            await recordFailure(client, run.id, item.key, failure, now()).catch(
              (error: unknown) => {
                console.error(`manual scan ${String(run.id)}: cannot store a failure`, error);
              },
            );
          }
          await refreshStop();
        },
        halt,
        takeReport: box.take,
        ...(only === undefined ? {} : { only }),
      },
      applied: (complete) => site.applied(complete),
    };
  };

  const compliance = async (item: Item): Promise<void> => {
    const jurisdictions = workspace?.jurisdictions ?? [];
    const outcome =
      workspace === undefined
        ? undefined
        : await withLatestRuleset(
            client,
            async (ruleset: Ruleset) => {
              if (activeRuleCount(ruleset, jurisdictions) === 0) return undefined;
              const own = await recheckStale(client, { ruleset, today });
              // Generated promotions are judged by the same ruleset, so they are re-checked
              // under the same lock (no model call: mechanical rules only).
              await recheckStaleGenerated(client, { ruleset, today, now: now() });
              return own;
            },
            deps.rulesetFor,
          );
    if (outcome === undefined) {
      await step(item, 'compliance', 'skipped', { reason: 'no_active_rules' });
      return;
    }
    await step(item, 'compliance', 'done', { checked: outcome.checked });
  };

  const comparison = async (item: Item): Promise<void> => {
    const own = await client.query('SELECT 1 FROM own_promotions LIMIT 1');
    if (own.rows.length === 0) {
      await step(item, 'comparison', 'skipped', { reason: 'no_own_promotions' });
      return;
    }
    const listed =
      workspace === undefined ? [] : [...(await listedTargets(client, workspace)).keys()];
    const verticals: readonly Vertical[] = workspace?.verticals ?? [];
    const theirs = await client.query(
      `SELECT 1 FROM competitor_promotions p
        WHERE p.status = 'active' AND p.competitor_id = ANY($1::text[])
          AND p.promotion IS NOT NULL
          AND EXISTS (SELECT 1 FROM jsonb_array_elements(p.promotion -> 'components') c
                       WHERE c ->> 'vertical' = 'multi' OR c ->> 'vertical' = ANY($2::text[]))
        LIMIT 1`,
      [listed, verticals],
    );
    if (theirs.rows.length === 0) {
      await step(item, 'comparison', 'skipped', { reason: 'no_competitor_promotions' });
      return;
    }
    await step(item, 'comparison', 'done', {});
  };

  /** Runs one source or check; an unexpected error fails that one only (logged, code stored). */
  const isolated = async (
    item: Item,
    fn: () => Promise<HaltReason | undefined>,
  ): Promise<HaltReason | undefined> => {
    try {
      return await fn();
    } catch (error) {
      console.error(`manual scan ${String(run.id)}: ${item.key} failed`, error);
      try {
        // A page step left in progress would claim work that is not happening.
        await item.site?.abandon();
        await step(item, item.phase === 'check' ? 'check_failed' : 'source_failed', 'failed', {
          failure: 'internal',
        });
      } catch (writeError) {
        console.error(`manual scan ${String(run.id)}: cannot store the failure`, writeError);
      }
      return undefined;
    }
  };

  const readSource = (item: Item, key: ReadKey): Promise<HaltReason | undefined> => {
    if (key === 'own-website') return readWebsite(item);
    if (key.startsWith('doc:')) return readDocument(item, key.slice('doc:'.length));
    return readCompetitor(item, key.slice('competitor:'.length));
  };

  let halted: HaltReason | undefined;
  for (const { key, retry } of run.items) {
    current = key;
    if (key === 'compliance' || key === 'comparison') {
      const item: Item = { key, phase: 'check' };
      if (halted !== undefined) {
        await step(item, key, 'skipped', { reason: 'run_ended' });
        continue;
      }
      await isolated(item, async () => {
        await (key === 'compliance' ? compliance(item) : comparison(item));
        return undefined;
      });
      continue;
    }
    const item: Item = { key, phase: 'read', ...(retry === undefined ? {} : { retry }) };
    if (halted === undefined) {
      await refreshStop();
      halted = halt();
    }
    if (halted !== undefined) {
      await skip(item, halted);
      continue;
    }
    halted = await isolated(item, () => readSource(item, key));
  }
  return halted === undefined ? {} : { halted };
}

/** The learning outcome of each item learned in this run (the last one stored per item). */
async function learnOutcomes(
  client: ClientBase,
  runId: number,
): Promise<Map<ItemKey, LearnOutcome>> {
  const { rows } = await client.query<{ item_key: ItemKey; data: LearnOutcome }>(
    `SELECT item_key, data FROM manual_scan_steps
      WHERE run_id = $1 AND kind = 'learn_outcome' ORDER BY id`,
    [runId],
  );
  return new Map(rows.map((r) => [r.item_key, r.data]));
}

async function hasManifest(client: ClientBase, domain: string): Promise<boolean> {
  const { rows } = await client.query('SELECT 1 FROM site_manifests WHERE domain = $1', [domain]);
  return rows.length > 0;
}

/**
 * The competitors as the screens list them now (enabled, by domain, at most the workspace limit),
 * by id. Read again for every competitor, so one disabled after the start is not read (Review
 * Focus 5).
 */
async function listedTargets(
  client: ClientBase,
  workspace: Workspace,
): Promise<Map<string, ScanTarget>> {
  const { rows } = await client.query<{
    competitor_id: string;
    domain: string;
    active_verticals: Vertical[];
    egress: unknown;
  }>(
    `SELECT competitor_id, domain, active_verticals, egress FROM scan_targets
      WHERE enabled
      ORDER BY domain COLLATE "C", competitor_id COLLATE "C"
      LIMIT $1`,
    [workspace.competitorLimit],
  );
  return new Map(
    rows.map((r) => [
      r.competitor_id,
      {
        competitor_id: r.competitor_id,
        domain: r.domain,
        active_verticals: r.active_verticals,
        egress: parseEgress(r.egress),
      },
    ]),
  );
}
