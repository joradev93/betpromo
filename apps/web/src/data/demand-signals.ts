/**
 * Demand signals (decision 33; spec stage 14, "a click that records 'this user wants Jira' is free
 * product research"). The export dialog shows Open Jira ticket and Send webhook disabled with a
 * "soon" badge; a click on one stores one row here and does nothing else. Relative imports only in
 * this folder: scripts load it.
 */
import type { ClientBase } from 'pg';

/** The export options that are not built yet, by their stored id. */
export const DEMAND_OPTIONS = ['jira', 'webhook'] as const;
export type DemandOption = (typeof DEMAND_OPTIONS)[number];

export const isDemandOption = (value: unknown): value is DemandOption =>
  typeof value === 'string' && (DEMAND_OPTIONS as readonly string[]).includes(value);

/** Records one click on a disabled option. */
export async function recordDemandSignal(
  client: ClientBase,
  option: DemandOption,
  now: Date,
): Promise<void> {
  await client.query(`INSERT INTO demand_signals (option_id, created_at) VALUES ($1, $2)`, [
    option,
    now,
  ]);
}

/** How many clicks each disabled option has had. */
export async function demandCounts(client: ClientBase): Promise<Record<DemandOption, number>> {
  const { rows } = await client.query<{ option_id: DemandOption; n: number }>(
    `SELECT option_id, count(*)::int AS n FROM demand_signals GROUP BY option_id`,
  );
  const counts: Record<DemandOption, number> = { jira: 0, webhook: 0 };
  for (const row of rows) counts[row.option_id] = row.n;
  return counts;
}
