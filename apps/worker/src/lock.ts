/**
 * One scan of a competitor at a time (S10f §6.5): a session-level Postgres advisory lock on
 * hashtext('scan:' || competitor_id), held for one competitor's scan by the manual run and by the
 * night run. Taken with pg_try_advisory_lock, so a busy competitor is refused at once, never
 * waited for. The lock belongs to the session of `client`: a second scan on the same session is
 * not refused (advisory locks are re-entrant), so each worker scans on its own connection.
 */
import type { ClientBase } from 'pg';

/** The refusal text when another session scans the competitor (night job error, manual skip). */
export const COMPETITOR_BUSY = 'a scan of this site is already running';

export class CompetitorBusy extends Error {
  constructor(readonly competitorId: string) {
    super(COMPETITOR_BUSY);
    this.name = 'CompetitorBusy';
  }
}

export async function withCompetitorLock<T>(
  client: ClientBase,
  competitorId: string,
  fn: () => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; busy: true }> {
  const { rows } = await client.query<{ locked: boolean }>(
    `SELECT pg_try_advisory_lock(hashtext('scan:' || $1)) AS locked`,
    [competitorId],
  );
  if (rows[0]?.locked !== true) return { ok: false, busy: true };
  const unlock = (): Promise<unknown> =>
    client.query(`SELECT pg_advisory_unlock(hashtext('scan:' || $1))`, [competitorId]);
  let value: T;
  try {
    value = await fn();
  } catch (error) {
    // The scan's own error is the one to report; a lost session releases its locks anyway.
    await unlock().catch(() => undefined);
    throw error;
  }
  await unlock();
  return { ok: true, value };
}
