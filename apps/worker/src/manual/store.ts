/**
 * The manual scan run store (spec §6, §7; db/migrations/0007_manual_scan.sql). Shared by the
 * worker and the web app, so: relative imports only, no Playwright, no @betpromo/parser, no
 * worker index (as `../targets.ts` and `apps/web/src/data/capture.ts`).
 *
 * End reasons are codes, never prose: 'stopped_by_you' | 'run_limit' | 'month_limit' |
 * 'call_limit' | 'no_credit' | 'worker_stopped'. The words live in the web app (`scan/copy.ts`).
 */
import type { ClientBase } from 'pg';
import type { CallRecord } from './budget.ts';
import type { ScanLimits } from './limits.ts';

export type RunStatus = 'learning' | 'queued' | 'running' | 'done' | 'stopped' | 'failed';
export type ItemKey =
  'own-website' | `doc:${string}` | `competitor:${string}` | 'compliance' | 'comparison';
export interface RunItem {
  readonly key: ItemKey;
  readonly learn: boolean;
  /**
   * The item reads one page again (owner request 2026-12-03): the full run whose page it reads
   * and that page's number in the run's reading order. Absent for an ordinary item.
   */
  readonly retry?: { readonly of: number; readonly index: number };
}
export type StepPhase = 'learn' | 'read' | 'check';
export type StepState = 'in_progress' | 'done' | 'skipped' | 'failed';
export interface StepRow {
  readonly id: number;
  readonly itemKey: ItemKey;
  readonly phase: StepPhase;
  readonly kind: string;
  readonly data: Record<string, unknown>;
  readonly state: StepState;
  readonly at: string;
}
export interface RunRow {
  readonly id: number;
  readonly status: RunStatus;
  readonly createdAt: string;
  readonly startedAt?: string;
  readonly finishedAt?: string;
  readonly stopRequested: boolean;
  readonly limits: ScanLimits;
  readonly spentUsd: number;
  readonly modelCalls: number;
  readonly endReason?: string;
  readonly items: readonly RunItem[];
}
export type StartRefusal = 'already_running' | 'month_limit' | 'worker_not_running';
export type LearnOutcome =
  | { kind: 'learned' }
  | { kind: 'failed'; reason: string }
  | { kind: 'skipped'; reason: 'needs_extension' };

interface RunDbRow {
  id: string;
  status: RunStatus;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
  stop_requested: boolean;
  limits: { run_usd: number; month_usd: number; model_calls: number };
  spent_usd: string;
  model_calls: number;
  end_reason: string | null;
}

const RUN_COLUMNS = `id, status, created_at, started_at, finished_at, stop_requested, limits,
  spent_usd, model_calls, end_reason`;

async function toRuns(client: ClientBase, rows: RunDbRow[]): Promise<RunRow[]> {
  if (rows.length === 0) return [];
  const { rows: itemRows } = await client.query<{
    run_id: string;
    item_key: ItemKey;
    learn: boolean;
    retry_of: string | null;
    retry_index: number | null;
  }>(
    `SELECT run_id, item_key, learn, retry_of, retry_index FROM manual_scan_items
     WHERE run_id = ANY($1::bigint[]) ORDER BY run_id, position`,
    [rows.map((r) => r.id)],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    status: r.status,
    createdAt: r.created_at.toISOString(),
    ...(r.started_at ? { startedAt: r.started_at.toISOString() } : {}),
    ...(r.finished_at ? { finishedAt: r.finished_at.toISOString() } : {}),
    stopRequested: r.stop_requested,
    limits: {
      runUsd: r.limits.run_usd,
      monthUsd: r.limits.month_usd,
      modelCalls: r.limits.model_calls,
    },
    spentUsd: Number(r.spent_usd),
    modelCalls: r.model_calls,
    ...(r.end_reason ? { endReason: r.end_reason } : {}),
    items: itemRows
      .filter((i) => i.run_id === r.id)
      .map((i): RunItem => ({
        key: i.item_key,
        learn: i.learn,
        ...(i.retry_of === null || i.retry_index === null
          ? {}
          : { retry: { of: Number(i.retry_of), index: i.retry_index } }),
      })),
  }));
}

function one<T>(rows: readonly T[]): T {
  const row = rows[0];
  if (row === undefined) throw new Error('expected one row');
  return row;
}

async function inTransaction<T>(client: ClientBase, fn: () => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    const out = await fn();
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

/**
 * Creates a run. The workspace row is locked first, as removing a competitor does
 * (apps/web/src/data/settings.ts), so a run is never created between that removal's busy check
 * and its delete: it is created before (and the removal is refused) or after (and the gone
 * competitor's item is skipped as not in setup).
 */
export async function createRun(
  client: ClientBase,
  input: { items: readonly RunItem[]; limits: ScanLimits; now: Date },
): Promise<{ id: number } | { refused: 'already_running' }> {
  const status: RunStatus = input.items.some((i) => i.learn) ? 'learning' : 'queued';
  try {
    return await inTransaction(client, async () => {
      await client.query(`SELECT 1 FROM workspace WHERE id = 'default' FOR UPDATE`);
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO manual_scans (status, created_at, limits) VALUES ($1, $2, $3) RETURNING id`,
        [
          status,
          input.now,
          JSON.stringify({
            run_usd: input.limits.runUsd,
            month_usd: input.limits.monthUsd,
            model_calls: input.limits.modelCalls,
          }),
        ],
      );
      const id = one(rows).id;
      for (const [position, item] of input.items.entries()) {
        await client.query(
          `INSERT INTO manual_scan_items (run_id, item_key, position, learn, retry_of, retry_index)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, item.key, position, item.learn, item.retry?.of ?? null, item.retry?.index ?? null],
        );
      }
      return { id: Number(id) };
    });
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === '23505' && e.constraint === 'manual_scans_one_active')
      return { refused: 'already_running' };
    throw err;
  }
}

export async function latestRun(client: ClientBase): Promise<RunRow | undefined> {
  return (await recentRuns(client, 1))[0];
}

export async function recentRuns(client: ClientBase, limit: number): Promise<RunRow[]> {
  const { rows } = await client.query<RunDbRow>(
    `SELECT ${RUN_COLUMNS} FROM manual_scans ORDER BY id DESC LIMIT $1`,
    [limit],
  );
  return toRuns(client, rows);
}

export async function stepsAfter(
  client: ClientBase,
  runId: number,
  afterId: number,
): Promise<StepRow[]> {
  const { rows } = await client.query<{
    id: string;
    item_key: ItemKey;
    phase: StepPhase;
    kind: string;
    data: Record<string, unknown>;
    state: StepState;
    at: Date;
  }>(
    `SELECT id, item_key, phase, kind, data, state, at FROM manual_scan_steps
     WHERE run_id = $1 AND id > $2 ORDER BY id`,
    [runId, afterId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    itemKey: r.item_key,
    phase: r.phase,
    kind: r.kind,
    data: r.data,
    state: r.state,
    at: r.at.toISOString(),
  }));
}

export async function appendStep(
  client: ClientBase,
  runId: number,
  step: Omit<StepRow, 'id' | 'at'>,
  now: Date,
): Promise<number> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO manual_scan_steps (run_id, item_key, phase, kind, data, state, at)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [runId, step.itemKey, step.phase, step.kind, JSON.stringify(step.data), step.state, now],
  );
  return Number(one(rows).id);
}

export async function setStepState(
  client: ClientBase,
  stepId: number,
  state: StepState,
  data?: Record<string, unknown>,
): Promise<void> {
  if (data === undefined) {
    await client.query(`UPDATE manual_scan_steps SET state = $2 WHERE id = $1`, [stepId, state]);
  } else {
    await client.query(`UPDATE manual_scan_steps SET state = $2, data = $3 WHERE id = $1`, [
      stepId,
      state,
      JSON.stringify(data),
    ]);
  }
}

/**
 * Stop (spec §6.1): learning and queued end at once; running only raises `stop_requested`, the
 * worker ends the run itself. A finished run is left alone.
 */
export async function requestStop(client: ClientBase, runId: number): Promise<void> {
  await client.query(
    `UPDATE manual_scans
     SET status = CASE WHEN status IN ('learning','queued') THEN 'stopped' ELSE status END,
         end_reason = CASE WHEN status IN ('learning','queued') THEN 'stopped_by_you' ELSE end_reason END,
         finished_at = CASE WHEN status IN ('learning','queued') THEN now() ELSE finished_at END,
         stop_requested = true
     WHERE id = $1 AND status IN ('learning','queued','running')`,
    [runId],
  );
}

/**
 * Stores one learning outcome as a step and, in the same transaction, moves the run to `queued`
 * when every item to learn has an outcome. A no-op when the run is no longer `learning`, and when
 * the item already has an outcome (a report the page retried): the first outcome stands.
 */
export async function markLearned(
  client: ClientBase,
  runId: number,
  itemKey: ItemKey,
  outcome: LearnOutcome,
  now: Date,
): Promise<RunStatus> {
  return inTransaction(client, async () => {
    const { rows } = await client.query<{ status: RunStatus }>(
      `SELECT status FROM manual_scans WHERE id = $1 FOR UPDATE`,
      [runId],
    );
    const current = rows[0]?.status;
    if (current === undefined) throw new Error(`no manual scan ${runId}`);
    if (current !== 'learning') return current;
    const { rows: settled } = await client.query(
      `SELECT 1 FROM manual_scan_steps
        WHERE run_id = $1 AND item_key = $2 AND kind = 'learn_outcome' LIMIT 1`,
      [runId, itemKey],
    );
    if (settled.length > 0) return current;
    const state: StepState =
      outcome.kind === 'learned' ? 'done' : outcome.kind === 'failed' ? 'failed' : 'skipped';
    await appendStep(
      client,
      runId,
      { itemKey, phase: 'learn', kind: 'learn_outcome', data: outcome, state },
      now,
    );
    const { rows: open } = await client.query(
      `SELECT 1 FROM manual_scan_items i
       WHERE i.run_id = $1 AND i.learn AND NOT EXISTS (
         SELECT 1 FROM manual_scan_steps s
         WHERE s.run_id = i.run_id AND s.item_key = i.item_key AND s.kind = 'learn_outcome')
       LIMIT 1`,
      [runId],
    );
    if (open.length > 0) return 'learning';
    await client.query(`UPDATE manual_scans SET status = 'queued' WHERE id = $1`, [runId]);
    return 'queued';
  });
}

/** `claimant` is `${worker}:${pid}`; `failDeadRuns` matches it against the heartbeats. */
export async function claimQueued(
  client: ClientBase,
  now: Date,
  claimant: string,
): Promise<RunRow | undefined> {
  const run = await inTransaction(client, async () => {
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM manual_scans WHERE status = 'queued'
       ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    if (rows.length === 0) return undefined;
    const { rows: claimed } = await client.query<RunDbRow>(
      `UPDATE manual_scans SET status = 'running', started_at = $2, claimed_by = $3 WHERE id = $1
       RETURNING ${RUN_COLUMNS}`,
      [one(rows).id, now, claimant],
    );
    return claimed;
  });
  return run === undefined ? undefined : (await toRuns(client, run))[0];
}

/**
 * Ends a run, only while it is still `running` and claimed by `claimant`. False means the run was
 * already failed (dead-worker check) or belongs to another worker: it is left as it is.
 */
export async function finishRun(
  client: ClientBase,
  runId: number,
  status: 'done' | 'stopped' | 'failed',
  endReason: string | undefined,
  now: Date,
  claimant: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE manual_scans SET status = $2, end_reason = $3, finished_at = $4
     WHERE id = $1 AND status = 'running' AND claimed_by = $5`,
    [runId, status, endReason ?? null, now, claimant],
  );
  return (rowCount ?? 0) > 0;
}

export async function addSpend(
  client: ClientBase,
  runId: number,
  usd: number,
  calls: number,
): Promise<void> {
  await client.query(
    `UPDATE manual_scans SET spent_usd = spent_usd + $2, model_calls = model_calls + $3
     WHERE id = $1`,
    [runId, usd, calls],
  );
}

/** One model call of a run, for the call log (manual_scan_calls; worker only). */
export async function recordCall(
  client: ClientBase,
  runId: number,
  itemKey: ItemKey,
  call: CallRecord,
  costUsd: number,
  at: Date,
): Promise<void> {
  const u = call.usage;
  await client.query(
    `INSERT INTO manual_scan_calls (run_id, item_key, at, model, input_tokens, output_tokens,
       cache_read_tokens, cache_write_tokens, cost_usd, worst_case, status, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      runId,
      itemKey,
      at,
      call.model,
      u?.input_tokens ?? null,
      u?.output_tokens ?? null,
      u?.cache_read_input_tokens ?? null,
      u?.cache_creation_input_tokens ?? null,
      costUsd,
      call.worstCase,
      call.status ?? null,
      call.error ?? null,
    ],
  );
}

/** Why a page of a run was not read, for diagnosis (manual_scan_failures; worker only). */
export async function recordFailure(
  client: ClientBase,
  runId: number,
  itemKey: ItemKey,
  failure: {
    readonly index: number;
    readonly code: string;
    readonly reason: string;
    /** The page that was not read, so a later run can read it again. */
    readonly url?: string;
  },
  at: Date,
): Promise<void> {
  await client.query(
    `INSERT INTO manual_scan_failures (run_id, item_key, page_index, failure, reason, at, page_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [runId, itemKey, failure.index, failure.code, failure.reason, at, failure.url ?? null],
  );
}

/**
 * The address of the page a run did not read, by its number in that run's reading order: the page
 * a retry item reads again. The last failure stored for it; undefined when none is stored.
 */
export async function failedPageUrl(
  client: ClientBase,
  runId: number,
  itemKey: ItemKey,
  index: number,
): Promise<string | undefined> {
  const { rows } = await client.query<{ page_url: string | null }>(
    `SELECT page_url FROM manual_scan_failures
      WHERE run_id = $1 AND item_key = $2 AND page_index = $3
      ORDER BY id DESC LIMIT 1`,
    [runId, itemKey, index],
  );
  return rows[0]?.page_url ?? undefined;
}

/**
 * Spend of the manual runs created in the local calendar month of `now`. `tzOffsetMinutes` is the
 * local offset east of UTC (+04:00 is 240), the opposite sign of `Date.getTimezoneOffset()`.
 */
export async function monthSpent(
  client: ClientBase,
  now: Date,
  tzOffsetMinutes: number,
): Promise<number> {
  const offsetMs = tzOffsetMinutes * 60_000;
  const local = new Date(now.getTime() + offsetMs);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const from = new Date(Date.UTC(y, m, 1) - offsetMs);
  const to = new Date(Date.UTC(y, m + 1, 1) - offsetMs);
  const { rows } = await client.query<{ total: string }>(
    `SELECT COALESCE(sum(spent_usd), 0) AS total FROM manual_scans
     WHERE created_at >= $1 AND created_at < $2`,
    [from, to],
  );
  return Number(one(rows).total);
}

export async function heartbeat(
  client: ClientBase,
  worker: string,
  pid: number,
  now: Date,
): Promise<void> {
  await client.query(
    `INSERT INTO worker_heartbeat (worker, pid, seen_at) VALUES ($1, $2, $3)
     ON CONFLICT (worker) DO UPDATE SET pid = EXCLUDED.pid, seen_at = EXCLUDED.seen_at`,
    [worker, pid, now],
  );
}

/**
 * Removes this process's heartbeat row on a clean stop, so a worker started right after it is not
 * refused as a second live process (`otherWorkerAlive`). Only the row of this pid: a row another
 * process has taken over is left alone.
 */
export async function clearHeartbeat(
  client: ClientBase,
  worker: string,
  pid: number,
): Promise<void> {
  await client.query(`DELETE FROM worker_heartbeat WHERE worker = $1 AND pid = $2`, [worker, pid]);
}

export async function workerAlive(
  client: ClientBase,
  now: Date,
  withinMs: number,
): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM worker_heartbeat WHERE seen_at >= $1 LIMIT 1`,
    [new Date(now.getTime() - withinMs)],
  );
  return rows.length > 0;
}

/**
 * The pid of another live process of the same worker name, or undefined. `worker_heartbeat` has one
 * row per worker name: a second process would take the row over every beat, then fail the first
 * one's live run as dead and claim another run whose budget guard never sees the first one's
 * spend. So a worker refuses to start while the row names another pid seen within `withinMs`.
 */
export async function otherWorkerAlive(
  client: ClientBase,
  worker: string,
  pid: number,
  now: Date,
  withinMs: number,
): Promise<number | undefined> {
  const { rows } = await client.query<{ pid: number }>(
    `SELECT pid FROM worker_heartbeat WHERE worker = $1 AND pid <> $2 AND seen_at >= $3`,
    [worker, pid, new Date(now.getTime() - withinMs)],
  );
  return rows[0]?.pid;
}

/**
 * A `running` run whose claiming worker (`worker:pid`) has no heartbeat for `deadAfterMs` fails
 * ('worker_stopped'); a restarted worker has a new pid, so its heartbeat never saves the old run. It is not
 * restarted (spec §6.1). A `queued` run is untouched: no money was spent yet.
 */
export async function failDeadRuns(
  client: ClientBase,
  now: Date,
  deadAfterMs: number,
): Promise<number> {
  const { rowCount } = await client.query(
    `UPDATE manual_scans SET status = 'failed', end_reason = 'worker_stopped', finished_at = $1
     WHERE status = 'running'
       AND NOT EXISTS (
         SELECT 1 FROM worker_heartbeat h
         WHERE h.worker || ':' || h.pid = manual_scans.claimed_by AND h.seen_at >= $2)`,
    [now, new Date(now.getTime() - deadAfterMs)],
  );
  return rowCount ?? 0;
}

/**
 * The learning-driver lease (spec §6.2): one browser tab drives learning. The tab takes the lease
 * when there is no driver, it is the driver, or the driver was last seen more than `leaseMs` ago —
 * and only while the run is `learning`: after Stop no tab may start another site.
 */
export async function claimLearningDriver(
  client: ClientBase,
  runId: number,
  tabId: string,
  now: Date,
  leaseMs = 5000,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE manual_scans SET driver_tab = $2, driver_seen_at = $3
     WHERE id = $1 AND status = 'learning'
       AND (driver_tab IS NULL OR driver_tab = $2 OR driver_seen_at < $4)
     RETURNING id`,
    [runId, tabId, now, new Date(now.getTime() - leaseMs)],
  );
  return (rowCount ?? 0) > 0;
}
