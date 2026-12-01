/**
 * Compliance results for the operator's own promotions (decision "Compliance scope", 2026-11-27).
 * Competitor promotions never come through here. A result is stale when it was made under another
 * ruleset version or other jurisdictions than today's, or before the promotion's last edit
 * (`checked_at < own_promotions.updated_at`), the same test as `isResultCurrent` in rules.ts.
 *
 * G5 follow-up, not handled: a rule whose `effective_from` falls after the stored `observed_on`
 * would change the outcome, but nothing here marks such a result stale. No `@/` imports: scripts/compliance/recheck.ts
 * loads this file by relative path.
 */
import type { ComplianceReport, JudgeFactory, Ruleset } from '@betpromo/compliance';
import { INTERNAL, checkPromotion, rulesetVersion } from '@betpromo/compliance';
import type { ClientBase } from 'pg';
import { parseStoredPromotion } from './own.ts';

export interface ComplianceDeps {
  readonly ruleset: Ruleset;
  /** Today, YYYY-MM-DD: the day the promotion counts as observed. */
  readonly today: string;
  readonly judge?: JudgeFactory;
}

/**
 * The form `compliance_results.jurisdictions` is stored and compared in: a set, as a sorted list
 * without repeats, so the same jurisdictions in another order are not a stale result (the same
 * rule as `isResultCurrent` in rules.ts).
 */
function asStored(jurisdictions: readonly string[]): string[] {
  return [...new Set(jurisdictions)].sort();
}

/**
 * How many rules a check would run for these jurisdictions: the active rules of the jurisdictions
 * held plus the operator's own active rules, the same selection as `checkPromotion`. 0 means a
 * check would assess nothing (UKGC and MGA stay pending until gate G5), so it is reported as not
 * checked, never as done (CLAUDE.md rule 7; S10f §6.3 step 4).
 */
export function activeRuleCount(ruleset: Ruleset, jurisdictions: readonly string[]): number {
  const held = new Set(jurisdictions.filter((j) => j !== INTERNAL));
  return ruleset.rules.filter(
    (r) => r.status === 'active' && (r.jurisdiction === INTERNAL || held.has(r.jurisdiction)),
  ).length;
}

async function workspaceJurisdictions(client: ClientBase): Promise<string[] | undefined> {
  const { rows } = await client.query<{ jurisdictions: string[] }>(
    `SELECT jurisdictions FROM workspace WHERE id = 'default'`,
  );
  return rows[0]?.jurisdictions;
}

async function checkWith(
  client: ClientBase,
  promotionId: string,
  jurisdictions: readonly string[],
  deps: ComplianceDeps,
): Promise<ComplianceReport> {
  const { rows } = await client.query<{ promotion: unknown }>(
    `SELECT promotion FROM own_promotions WHERE id = $1`,
    [promotionId],
  );
  const row = rows[0];
  if (row === undefined) throw new Error(`own promotion ${promotionId} not found`);
  const report = await checkPromotion({
    promotion: parseStoredPromotion(row.promotion),
    observedOn: deps.today,
    jurisdictions,
    ruleset: deps.ruleset,
    ...(deps.judge === undefined ? {} : { judge: deps.judge }),
  });
  await client.query(
    `INSERT INTO compliance_results
       (promotion_id, observed_on, ruleset_version, jurisdictions, report, checked_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (promotion_id) DO UPDATE SET
       observed_on = EXCLUDED.observed_on,
       ruleset_version = EXCLUDED.ruleset_version,
       jurisdictions = EXCLUDED.jurisdictions,
       report = EXCLUDED.report,
       checked_at = EXCLUDED.checked_at`,
    [
      promotionId,
      deps.today,
      rulesetVersion(deps.ruleset),
      JSON.stringify(asStored(jurisdictions)),
      JSON.stringify(report),
    ],
  );
  return report;
}

/** Checks one own promotion against the workspace's jurisdictions and stores the result. */
export async function checkOwnPromotion(
  client: ClientBase,
  promotionId: string,
  deps: ComplianceDeps,
): Promise<ComplianceReport> {
  const jurisdictions = await workspaceJurisdictions(client);
  if (jurisdictions === undefined) throw new Error('no workspace: set up the operator first');
  return checkWith(client, promotionId, jurisdictions, deps);
}

/**
 * Re-checks every own promotion with no result, or whose result is from another ruleset or
 * jurisdictions, or older than the promotion's last edit.
 */
export async function recheckStale(
  client: ClientBase,
  deps: ComplianceDeps,
): Promise<{ readonly checked: number }> {
  const jurisdictions = await workspaceJurisdictions(client);
  if (jurisdictions === undefined) return { checked: 0 };
  const { rows } = await client.query<{ id: string }>(
    `SELECT p.id FROM own_promotions p
       LEFT JOIN compliance_results r ON r.promotion_id = p.id
      WHERE r.promotion_id IS NULL
         OR r.ruleset_version <> $1
         OR r.jurisdictions IS DISTINCT FROM $2::jsonb
         OR r.checked_at < p.updated_at
      ORDER BY p.id`,
    [rulesetVersion(deps.ruleset), JSON.stringify(asStored(jurisdictions))],
  );
  for (const { id } of rows) await checkWith(client, id, jurisdictions, deps);
  return { checked: rows.length };
}
