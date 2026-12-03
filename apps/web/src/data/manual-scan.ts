/**
 * The manual scan's web side (S10f spec §6.1, §6.2, §6.5, §7), server-only: what a run would
 * learn and read, starting it (or the refusal), the learning reports of the browser tab that
 * drives the extension, and the feed the /scan page polls. Every run write goes through the
 * worker's run store, imported by relative path; that file (and `limits.ts`) imports neither
 * Playwright nor the parser. Relative imports only in this folder: scripts load it.
 */
import type { ClientBase } from 'pg';
import type { ScanLimits } from '../../../worker/src/manual/limits.ts';
import { scanLimits } from '../../../worker/src/manual/limits.ts';
import type {
  ItemKey,
  LearnOutcome,
  RunItem,
  RunRow,
  StartRefusal,
  StepRow,
} from '../../../worker/src/manual/store.ts';
import {
  appendStep,
  claimLearningDriver,
  createRun,
  failDeadRuns,
  markLearned,
  monthSpent,
  recentRuns,
  stepsAfter,
  workerAlive,
} from '../../../worker/src/manual/store.ts';
import {
  clearStoredFailure,
  learnedDomains,
  loadCapture,
  storeLearningFailure,
} from './capture.ts';
import { loadWorkspace } from './workspace.ts';

export { claimLearningDriver, requestStop } from '../../../worker/src/manual/store.ts';
export type { LearnOutcome, StartRefusal } from '../../../worker/src/manual/store.ts';

/** No heartbeat within this long: the worker is not running and a start is refused (§6.5). */
const WORKER_RUNNING_MS = 15_000;
/** A running run whose worker has not beaten for this long failed (§6.1). */
const WORKER_DEAD_MS = 60_000;
/** How many ended runs the page lists under the log (§8). */
const RECENT_RUNS = 5;
/** The website source the worker reads (apps/worker/src/manual/run.ts `readWebsite`). */
const WEBSITE_ID = `SELECT id FROM own_sources WHERE kind = 'website' ORDER BY added_at, id LIMIT 1`;

export interface PreviewItem {
  readonly key: ItemKey;
  /** The website's address, the document's file name or the competitor's domain. */
  readonly label: string;
}

/** A site the browser can learn: its run item, the address to open and its domain. */
export interface LearnSite {
  readonly key: ItemKey;
  readonly url: string;
  /** The domain the learning must end on (`settleRun`): the website's host, or the competitor's. */
  readonly domain: string;
}

export interface StartPreview {
  /** The sites this run learns in the browser, in learning order. */
  readonly toLearn: readonly PreviewItem[];
  /** The sources this run reads, in reading order (the checks after them are not listed). */
  readonly toRead: readonly PreviewItem[];
  readonly limits: ScanLimits;
  readonly monthSpent: number;
  readonly workerRunning: boolean;
  /** Set when a start would be refused now. */
  readonly refusal?: StartRefusal;
}

/**
 * A promotion page a full run did not read and no later "read again" run has read since (owner
 * request 2026-12-03): its line keeps a button that reads it again.
 */
export interface NotReadPage {
  readonly itemKey: ItemKey;
  /** The page's number and the page count in the full run's reading order. */
  readonly index: number;
  readonly total: number;
  readonly name?: string;
  /** The last failure code: the full run's, or that of the last run that read it again. */
  readonly failure: string;
}

export interface RunFeed {
  /** The latest run, active or ended; absent before the first run. */
  readonly run?: RunRow;
  /**
   * The full run the latest run belongs to (itself, or the run a "read again" run reads a page
   * of) and its pages still not read. Absent before the first run.
   */
  readonly notRead?: { readonly run: number; readonly pages: readonly NotReadPage[] };
  /** The run's steps after the requested step id, oldest first. */
  readonly steps: readonly StepRow[];
  readonly workerRunning: boolean;
  readonly monthSpent: number;
  /** The last ended runs (done, stopped, failed), newest first. */
  readonly recent: readonly RunRow[];
}

/** Minutes east of UTC of this process's local time, as `monthSpent` takes them. */
function tzOffsetMinutes(now: Date): number {
  return -now.getTimezoneOffset();
}

/**
 * The domain a website is learned under: the host without `www.`, lower case, as the worker's
 * `ownWebsiteTarget` (apps/worker/src/manual/own-website.ts) reads it. That file pulls Playwright,
 * so the web app cannot import it. Undefined for an address that does not parse.
 */
function websiteDomain(url: string): string | undefined {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  return host.startsWith('www.') ? host.slice('www.'.length) : host;
}

interface PlannedItem extends RunItem {
  readonly label?: string;
}

/**
 * The run's items in reading order (§6.2, §6.3): the own website (when a website source exists),
 * each document, each listed competitor (as `loadCapture` lists them), then the two checks. A site
 * is learned when it has an address and its domain is not learned for the operator's verticals
 * (`learnedDomains`); a site without an address cannot be learned and the worker skips it as not
 * learned.
 */
async function planItems(client: ClientBase): Promise<PlannedItem[]> {
  const capture = await loadCapture(client);
  const items: PlannedItem[] = [];
  const { rows: websites } = await client.query<{ ref: string; name: string }>(
    `SELECT ref, name FROM own_sources WHERE id = (${WEBSITE_ID})`,
  );
  const site = websites[0];
  if (site !== undefined) {
    const domain = websiteDomain(site.ref);
    const verticals = (await loadWorkspace(client))?.verticals ?? [];
    items.push({
      key: 'own-website',
      label: site.name,
      learn:
        domain !== undefined && !(await learnedDomains(client, [domain], verticals)).has(domain),
    });
  }
  for (const source of capture.sources) {
    if (source.kind === 'document')
      items.push({ key: `doc:${source.id}`, label: source.name, learn: false });
  }
  for (const c of capture.competitors) {
    items.push({
      key: `competitor:${c.id}`,
      label: c.domain,
      learn: c.url !== undefined && !c.learned,
    });
  }
  items.push({ key: 'compliance', learn: false }, { key: 'comparison', learn: false });
  return items;
}

async function activeRunExists(client: ClientBase): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM manual_scans WHERE status IN ('learning','queued','running') LIMIT 1`,
  );
  return rows.length > 0;
}

const count = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;

/** The full run a run belongs to: the run a "read again" item reads a page of, or the run itself. */
function fullRunOf(run: RunRow): number {
  return run.items.find((i) => i.retry !== undefined)?.retry?.of ?? run.id;
}

/**
 * The pages of `run`'s full run still not read: each failed promotion page of the full run, unless
 * the last "read again" run of it read the page. A page whose last attempt failed again keeps that
 * attempt's failure; one being read now, or one whose attempt ended without reading (a stop), keeps
 * the failure it had.
 */
async function notReadPages(
  client: ClientBase,
  run: RunRow,
): Promise<{ run: number; pages: NotReadPage[] }> {
  const full = fullRunOf(run);
  const { rows: failed } = await client.query<{ item_key: ItemKey; data: Record<string, unknown> }>(
    `SELECT item_key, data FROM manual_scan_steps
      WHERE run_id = $1 AND kind = 'item_started' AND state = 'failed'
        AND data ->> 'end' = 'item_failed'
      ORDER BY id`,
    [full],
  );
  const pages = new Map<string, NotReadPage>();
  const at = (itemKey: string, index: number): string => `${itemKey}#${String(index)}`;
  for (const r of failed) {
    const index = count(r.data['index']);
    const total = count(r.data['total']);
    if (index === undefined || index === 0 || total === undefined) continue;
    const name = r.data['name'];
    pages.set(at(r.item_key, index), {
      itemKey: r.item_key,
      index,
      total,
      ...(typeof name === 'string' && name !== '' ? { name } : {}),
      failure: String(r.data['failure']),
    });
  }
  // The "read again" runs of the full run, oldest first: the last attempt of a page decides.
  const { rows: attempts } = await client.query<{
    item_key: ItemKey;
    retry_index: number;
    state: string | null;
    data: Record<string, unknown> | null;
  }>(
    `SELECT i.item_key, i.retry_index, s.state, s.data
       FROM manual_scan_items i
       LEFT JOIN LATERAL (
         SELECT state, data FROM manual_scan_steps
          WHERE run_id = i.run_id AND item_key = i.item_key AND kind = 'item_started'
          ORDER BY id DESC LIMIT 1
       ) s ON true
      WHERE i.retry_of = $1
      ORDER BY i.run_id`,
    [full],
  );
  for (const a of attempts) {
    const key = at(a.item_key, a.retry_index);
    const page = pages.get(key);
    if (page === undefined) continue;
    if (a.state === 'done') pages.delete(key);
    else if (a.state === 'failed' && a.data?.['end'] === 'item_failed') {
      pages.set(key, { ...page, failure: String(a.data['failure']) });
    }
  }
  return { run: full, pages: [...pages.values()] };
}

/**
 * Starts a run that reads one page of a full run again (a "Not read" line's button, owner request
 * 2026-12-03), or says why not (§6.5). Only a page the full run did not read can be read again.
 * The run reads that page, then checks and compares as every run does.
 */
export async function startRetryRun(
  client: ClientBase,
  now: Date,
  page: { readonly run: number; readonly itemKey: ItemKey; readonly index: number },
): Promise<{ id: number } | { refused: StartRefusal }> {
  const runs = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM manual_scan_steps s
      WHERE s.run_id = $1 AND s.item_key = $2 AND s.kind = 'item_started' AND s.state = 'failed'
        AND (s.data ->> 'index')::int = $3
        AND NOT EXISTS (SELECT 1 FROM manual_scan_items i
                         WHERE i.run_id = $1 AND i.retry_of IS NOT NULL)`,
    [page.run, page.itemKey, page.index],
  );
  const found = runs.rows[0]?.n;
  if (found === undefined || found === 0) {
    throw new Error(
      `page ${String(page.index)} of ${page.itemKey} was not a failed page of run ${String(page.run)}`,
    );
  }
  const limits = scanLimits();
  const { refusal } = await refusalNow(client, now, limits);
  if (refusal !== undefined) return { refused: refusal };
  const items: RunItem[] = [
    { key: page.itemKey, learn: false, retry: { of: page.run, index: page.index } },
    { key: 'compliance', learn: false },
    { key: 'comparison', learn: false },
  ];
  return createRun(client, { items, limits, now });
}

/** The refusal of a start now, in the order of §6.5: worker, month limit, active run. */
async function refusalNow(
  client: ClientBase,
  now: Date,
  limits: ScanLimits,
): Promise<{ workerRunning: boolean; spent: number; refusal?: StartRefusal }> {
  const workerRunning = await workerAlive(client, now, WORKER_RUNNING_MS);
  const spent = await monthSpent(client, now, tzOffsetMinutes(now));
  const refusal: StartRefusal | undefined = !workerRunning
    ? 'worker_not_running'
    : spent >= limits.monthUsd
      ? 'month_limit'
      : (await activeRunExists(client))
        ? 'already_running'
        : undefined;
  return { workerRunning, spent, ...(refusal === undefined ? {} : { refusal }) };
}

/** What a run started now would learn and read, the limits, the month's spend, and any refusal. */
export async function startPreview(client: ClientBase, now: Date): Promise<StartPreview> {
  const limits = scanLimits();
  const items = await planItems(client);
  const { workerRunning, spent, refusal } = await refusalNow(client, now, limits);
  const listed = (filter: (i: PlannedItem) => boolean): PreviewItem[] =>
    items.flatMap((i) =>
      i.label !== undefined && filter(i) ? [{ key: i.key, label: i.label }] : [],
    );
  return {
    toLearn: listed((i) => i.learn),
    toRead: listed(() => true),
    limits,
    monthSpent: spent,
    workerRunning,
    ...(refusal === undefined ? {} : { refusal }),
  };
}

/**
 * Starts a run, or says why not (§6.5). The run stores the limits it started with. Two starts at
 * once: the store's one-active-run index refuses the second as `already_running`.
 */
export async function startRun(
  client: ClientBase,
  now: Date,
): Promise<{ id: number } | { refused: StartRefusal }> {
  const limits = scanLimits();
  const { refusal } = await refusalNow(client, now, limits);
  if (refusal !== undefined) return { refused: refusal };
  const items = (await planItems(client)).map(({ key, learn }) => ({ key, learn }));
  return createRun(client, { items, limits, now });
}

/**
 * Every site the browser could learn, by run item key (§6.2): the own website (from its stored
 * address) and each listed competitor with a stored promotions page. The /scan page hands these to
 * the learning driver; the run's own items say which of them this run learns.
 */
export async function learnSites(client: ClientBase): Promise<LearnSite[]> {
  const capture = await loadCapture(client);
  const sites: LearnSite[] = [];
  const { rows } = await client.query<{ ref: string }>(
    `SELECT ref FROM own_sources WHERE id = (${WEBSITE_ID})`,
  );
  const website = rows[0];
  const domain = website === undefined ? undefined : websiteDomain(website.ref);
  if (website !== undefined && domain !== undefined) {
    sites.push({ key: 'own-website', url: website.ref, domain });
  }
  for (const c of capture.competitors) {
    if (c.url !== undefined)
      sites.push({ key: `competitor:${c.id}`, url: c.url, domain: c.domain });
  }
  return sites;
}

/** The item must be one this run learns; anything else is a bad report. */
async function assertLearnItem(client: ClientBase, runId: number, itemKey: string): Promise<void> {
  const { rows } = await client.query<{ learn: boolean }>(
    'SELECT learn FROM manual_scan_items WHERE run_id = $1 AND item_key = $2',
    [runId, itemKey],
  );
  if (rows[0]?.learn !== true) throw new Error(`${itemKey} is not learned in run ${String(runId)}`);
}

/**
 * The driving tab's log of one site so far (§6.2). `lines` is the extension's whole log; only the
 * lines beyond those already stored for the item are appended, as `recon_line` steps. Another tab
 * that does not hold the lease gets `driver: false` and writes nothing. The run row stays locked
 * from the lease to the commit, so two reports of the same tab never store a line twice.
 */
export async function storeLearningProgress(
  client: ClientBase,
  runId: number,
  itemKey: string,
  tabId: string,
  lines: readonly string[],
  now: Date,
): Promise<{ driver: boolean }> {
  await assertLearnItem(client, runId, itemKey);
  await client.query('BEGIN');
  try {
    if (!(await claimLearningDriver(client, runId, tabId, now))) {
      await client.query('COMMIT');
      return { driver: false };
    }
    const { rows } = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM manual_scan_steps
        WHERE run_id = $1 AND item_key = $2 AND kind = 'recon_line'`,
      [runId, itemKey],
    );
    const stored = rows[0]?.n;
    if (stored === undefined) throw new Error('count returned no row');
    for (const text of lines.slice(stored)) {
      await appendStep(
        client,
        runId,
        {
          itemKey: itemKey as ItemKey,
          phase: 'learn',
          kind: 'recon_line',
          data: { text },
          state: 'done',
        },
        now,
      );
    }
    await client.query('COMMIT');
    return { driver: true };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

/**
 * The end of one site's learning (§6.2), from the driving tab. A failure's reason must already be
 * plain words (`failureText`): it is stored where S10d stores it (`competitor_learning`, or the
 * website's `own_sources` row) and on the run's step. Learned clears a stored failure. Skipped (no
 * extension) stores nothing on the site. Then the run moves to `queued` once every site to learn
 * has an outcome. A tab that does not hold the lease gets `driver: false` and writes nothing.
 */
export async function storeLearningOutcome(
  client: ClientBase,
  runId: number,
  itemKey: string,
  tabId: string,
  outcome: LearnOutcome,
  now: Date,
): Promise<{ driver: boolean }> {
  await assertLearnItem(client, runId, itemKey);
  if (!(await claimLearningDriver(client, runId, tabId, now))) return { driver: false };
  if (itemKey === 'own-website') {
    if (outcome.kind === 'failed') {
      await client.query(
        `UPDATE own_sources SET last_failure = $1, last_attempt_at = $2 WHERE id = (${WEBSITE_ID})`,
        [outcome.reason, now],
      );
    } else if (outcome.kind === 'learned') {
      await client.query(`UPDATE own_sources SET last_failure = NULL WHERE id = (${WEBSITE_ID})`);
    }
  } else if (itemKey.startsWith('competitor:')) {
    // A competitor deleted meanwhile has no learning row: the run still moves on.
    const competitorId = itemKey.slice('competitor:'.length);
    if (outcome.kind === 'failed') {
      await storeLearningFailure(client, competitorId, outcome.reason, now);
    } else if (outcome.kind === 'learned') {
      await clearStoredFailure(client, competitorId);
    }
  }
  await markLearned(client, runId, itemKey as ItemKey, outcome, now);
  return { driver: true };
}

/**
 * What the /scan page polls (§7): the latest run, its steps after `afterStepId`, the worker state,
 * the month's spend and the last ended runs. A running run whose worker stopped beating is failed
 * first, so it ends even while no worker runs (§6.1).
 */
export async function runFeed(
  client: ClientBase,
  afterStepId: number,
  now: Date,
): Promise<RunFeed> {
  await failDeadRuns(client, now, WORKER_DEAD_MS);
  // At most one run is active and it is the newest, so the last RECENT_RUNS + 1 rows hold the
  // last RECENT_RUNS ended ones.
  const runs = await recentRuns(client, RECENT_RUNS + 1);
  const run = runs[0];
  return {
    ...(run === undefined ? {} : { run, notRead: await notReadPages(client, run) }),
    steps: run === undefined ? [] : await stepsAfter(client, run.id, afterStepId),
    workerRunning: await workerAlive(client, now, WORKER_RUNNING_MS),
    monthSpent: await monthSpent(client, now, tzOffsetMinutes(now)),
    recent: runs
      .filter((r) => r.status === 'done' || r.status === 'stopped' || r.status === 'failed')
      .slice(0, RECENT_RUNS),
  };
}
