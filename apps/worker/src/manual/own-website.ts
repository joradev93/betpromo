/**
 * The operator's own website in a manual run (S10f spec §6.3 step 1). It is scanned like a
 * competitor, through the S04 identity engine under the reserved id `own-website`, so each own
 * promotion keeps one id across runs (CLAUDE.md rule 5). It is not a competitor: it never gets a
 * `scan_targets` row (saveTarget refuses ids without the `c-` prefix), and `recordScan` is never
 * called, so there is no `scan_runs` or `promotion_changes` row (those are competitor history).
 *
 * After the scan, `own_promotions` rows with source 'website' are made to match the identity
 * records that have a promotion. An incomplete scan removes nothing (decision 39), so the mirror
 * deletes only rows whose record the identity engine itself removed.
 *
 * Worker only: it imports the parser and Playwright paths through scan.ts, so the web app must not
 * import it.
 */
import type { CompetitorState } from '@betpromo/identity';
import {
  applyScan,
  inTransaction,
  loadState,
  stableStringify,
  writeState,
} from '@betpromo/identity';
import type { ClientBase } from 'pg';
import type { Workspace } from '../../../web/src/data/workspace.ts';
import { deleteHealth, loadHealth, saveHealth } from '../health.ts';
import { CompetitorBusy, withCompetitorLock } from '../lock.ts';
import type { ScanDeps, ScanTarget } from '../scan.ts';
import { scanCompetitor } from '../scan.ts';
import type { HaltReason } from './budget.ts';

/** The identity engine's competitor id for the operator's own website (reserved, no `c-`). */
export const OWN_WEBSITE_ID = 'own-website';

export interface OwnWebsiteDeps extends ScanDeps {
  readonly newId: () => string;
}

/** The scan target of the own website: its domain, the workspace's verticals, direct egress. */
export function ownWebsiteTarget(workspace: Workspace, websiteUrl: string): ScanTarget {
  const host = new URL(websiteUrl).hostname.toLowerCase();
  return {
    competitor_id: OWN_WEBSITE_ID,
    domain: host.startsWith('www.') ? host.slice('www.'.length) : host,
    active_verticals: workspace.verticals,
    egress: { kind: 'direct' },
  };
}

/**
 * Scan the own website and store the identity state, the resource health and the own_promotions
 * mirror in one transaction. `websiteSourceId` is the website's `own_sources.id`, stored as the
 * `source_ref` of its own_promotions rows (as a document's rows carry its source id). A busy lock
 * throws `CompetitorBusy` before anything is read; a missing site manifest throws too (the website
 * is not learned).
 */
export async function readOwnWebsite(
  client: ClientBase,
  deps: OwnWebsiteDeps,
  target: ScanTarget,
  websiteSourceId: string,
): Promise<{ complete: boolean; halted?: HaltReason }> {
  const locked = await withCompetitorLock(client, OWN_WEBSITE_ID, () =>
    readLocked(client, deps, target, websiteSourceId),
  );
  if (!locked.ok) throw new CompetitorBusy(OWN_WEBSITE_ID);
  return locked.value;
}

async function readLocked(
  client: ClientBase,
  deps: OwnWebsiteDeps,
  target: ScanTarget,
  websiteSourceId: string,
): Promise<{ complete: boolean; halted?: HaltReason }> {
  // Read raw: a manifest that no longer validates is scanned as broken, as for a competitor.
  const { rows } = await client.query<{ manifest: unknown }>(
    'SELECT manifest FROM site_manifests WHERE domain = $1',
    [target.domain],
  );
  if (rows[0] === undefined) throw new Error(`no site manifest for ${target.domain}`);
  const state = await loadState(client, OWN_WEBSITE_ID);
  const health = await loadHealth(client, target.domain);
  const out = await scanCompetitor(target, rows[0].manifest, state, health, {
    fetchers: deps.fetchers,
    parser: deps.parser,
    clock: deps.clock,
    parserVersion: deps.parserVersion,
    ...(deps.onProgress === undefined ? {} : { onProgress: deps.onProgress }),
    ...(deps.halt === undefined ? {} : { halt: deps.halt }),
    ...(deps.takeReport === undefined ? {} : { takeReport: deps.takeReport }),
    ...(deps.only === undefined ? {} : { only: deps.only }),
  });
  const result = applyScan(state, out.scan, deps.newId);
  await inTransaction(client, async () => {
    await writeState(client, result.state);
    await saveHealth(client, out.health);
    await deleteHealth(client, target.domain, out.removed_health);
    await mirrorOwnWebsite(client, result.state, new Date(deps.clock.now()), websiteSourceId);
  });
  return {
    complete: out.report.complete,
    ...(out.report.halted === undefined ? {} : { halted: out.report.halted }),
  };
}

/**
 * Make `own_promotions` (source 'website') match the identity records that have a promotion: the
 * row id is the record id, `source_ref` the website's `own_sources.id`; a new record is inserted, a changed promotion updates `promotion` and
 * `updated_at`, an unchanged one is not written. Only rows whose record the identity state no
 * longer has are deleted. Runs inside the caller's transaction.
 */
export async function mirrorOwnWebsite(
  client: ClientBase,
  state: CompetitorState,
  now: Date,
  websiteSourceId: string,
): Promise<{ inserted: number; updated: number; deleted: number }> {
  const { rows } = await client.query<{ id: string; promotion: unknown }>(
    `SELECT id, promotion FROM own_promotions WHERE source = 'website'`,
  );
  const stored = new Map(rows.map((r) => [r.id, stableStringify(r.promotion)]));
  let inserted = 0;
  let updated = 0;
  for (const record of state.promotions) {
    if (record.promotion === undefined) continue;
    const json = stableStringify(record.promotion);
    const before = stored.get(record.id);
    if (before === undefined) {
      await client.query(
        `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
         VALUES ($1, 'website', $2, $3, $4, $4)`,
        [record.id, websiteSourceId, json, now],
      );
      inserted += 1;
    } else if (before !== json) {
      await client.query(
        `UPDATE own_promotions SET promotion = $2, updated_at = $3
          WHERE id = $1 AND source = 'website'`,
        [record.id, json, now],
      );
      updated += 1;
    }
  }
  const kept = state.promotions.map((p) => p.id);
  const deleted = await client.query(
    `DELETE FROM own_promotions WHERE source = 'website' AND NOT (id = ANY($1::text[]))`,
    [kept],
  );
  return { inserted, updated, deleted: deleted.rowCount ?? 0 };
}
