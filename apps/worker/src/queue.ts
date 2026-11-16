/**
 * The nightly job queue in Postgres (db/migrations/0004_worker.sql). One job per competitor per
 * night; a job is not started before its run_after. A worker that dies mid-night leaves its job
 * `running`; the next start puts stale claims back in the queue, so no competitor silently misses
 * a night.
 */
import type { ClientBase } from 'pg';
import type { PlannedScan } from './schedule.ts';

/** A claim older than this belongs to a worker that is no longer running. */
export const STALE_CLAIM_MS = 2 * 60 * 60 * 1000;

export interface Job {
  readonly id: number;
  readonly competitor_id: string;
  /** YYYY-MM-DD */
  readonly night: string;
}

export type JobOutcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

/** Adds the night's jobs; a job that already exists for that competitor and night is kept. */
export async function enqueueNight(
  client: ClientBase,
  night: string,
  plan: readonly PlannedScan[],
): Promise<number> {
  let inserted = 0;
  for (const p of plan) {
    const res = await client.query(
      `INSERT INTO scan_jobs (competitor_id, night, run_after, status)
       VALUES ($1, $2, $3, 'queued')
       ON CONFLICT (competitor_id, night) DO NOTHING`,
      [p.competitor_id, night, p.run_after],
    );
    inserted += res.rowCount ?? 0;
  }
  return inserted;
}

/** Claims the oldest due job, or undefined when none is due at `nowIso`. */
export async function claimDue(client: ClientBase, nowIso: string): Promise<Job | undefined> {
  const { rows } = await client.query<{ id: string; competitor_id: string; night: string }>(
    `UPDATE scan_jobs SET status = 'running', claimed_at = $1
     WHERE id = (
       SELECT id FROM scan_jobs
       WHERE status = 'queued' AND run_after <= $1
       ORDER BY run_after, id
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     )
     RETURNING id, competitor_id, to_char(night, 'YYYY-MM-DD') AS night`,
    [nowIso],
  );
  const row = rows[0];
  return row === undefined
    ? undefined
    : { id: Number(row.id), competitor_id: row.competitor_id, night: row.night };
}

export async function finishJob(
  client: ClientBase,
  id: number,
  outcome: JobOutcome,
): Promise<void> {
  await client.query('UPDATE scan_jobs SET status = $2, error = $3 WHERE id = $1', [
    id,
    outcome.ok ? 'done' : 'failed',
    outcome.ok ? null : outcome.error,
  ]);
}

/** Puts jobs claimed more than STALE_CLAIM_MS before `nowIso` back in the queue. */
export async function recoverStale(client: ClientBase, nowIso: string): Promise<number> {
  const res = await client.query(
    `UPDATE scan_jobs SET status = 'queued', claimed_at = NULL
     WHERE status = 'running' AND claimed_at < $1::timestamptz - make_interval(secs => $2)`,
    [nowIso, STALE_CLAIM_MS / 1000],
  );
  return res.rowCount ?? 0;
}
