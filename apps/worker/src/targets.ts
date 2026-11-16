/**
 * Scan targets (db/migrations/0004_worker.sql): the competitors the worker scans every night, with
 * the operator's active verticals and the egress per competitor. Onboarding (S10d) writes them.
 */
import type { Vertical } from '@betpromo/domain';
import type { ClientBase } from 'pg';
import { parseEgress } from './egress.ts';
import type { ScanTarget } from './scan.ts';

export async function saveTarget(
  client: ClientBase,
  target: ScanTarget,
  enabled = true,
): Promise<void> {
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals, egress, enabled)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (competitor_id) DO UPDATE
       SET domain = EXCLUDED.domain, active_verticals = EXCLUDED.active_verticals,
           egress = EXCLUDED.egress, enabled = EXCLUDED.enabled`,
    [
      target.competitor_id,
      target.domain,
      JSON.stringify(target.active_verticals),
      JSON.stringify(parseEgress(target.egress)),
      enabled,
    ],
  );
}

/** The enabled targets, by competitor id. */
export async function loadTargets(client: ClientBase): Promise<ScanTarget[]> {
  const { rows } = await client.query<{
    competitor_id: string;
    domain: string;
    active_verticals: Vertical[];
    egress: unknown;
  }>(
    `SELECT competitor_id, domain, active_verticals, egress FROM scan_targets
     WHERE enabled ORDER BY competitor_id`,
  );
  return rows.map((r) => ({
    competitor_id: r.competitor_id,
    domain: r.domain,
    active_verticals: r.active_verticals,
    egress: parseEgress(r.egress),
  }));
}
