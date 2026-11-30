/**
 * Stored compliance results of the operator's own promotions, as the screens read them. Competitor
 * promotions never have a result (decision "Compliance scope", 2026-11-27). A result made under
 * another ruleset version or other jurisdictions, or before the promotion's last edit, is
 * `not_checked`: its old report is not returned, so it can show neither as flags nor as passed.
 */
import type { ComplianceReport } from '@betpromo/compliance';
import type { ClientBase } from 'pg';
import type { OwnPromotion } from './own.ts';
import { loadOwnPromotions } from './own.ts';
import { isResultCurrent } from './rules.ts';
import type { Workspace } from './workspace.ts';

export interface OwnCompliance {
  readonly promotion: OwnPromotion;
  readonly state: 'current' | 'not_checked';
  readonly report?: ComplianceReport;
}

/**
 * An own promotion that was not fully assessed (CLAUDE.md rule 7): no current result, a held
 * jurisdiction its report did not cover (`not_covered` or `partial`), or a rule it could not
 * assess. Jurisdictions the operator does not hold (the internal set) do not count.
 */
function isNotAssessed(item: OwnCompliance, held: ReadonlySet<string>): boolean {
  const report = item.report;
  if (item.state === 'not_checked' || report === undefined) return true;
  return (
    report.coverage.some((c) => held.has(c.jurisdiction) && c.status !== 'covered') ||
    report.results.some((r) => r.outcome === 'not_assessed')
  );
}

/**
 * Every own promotion with its current result, if any. `flags` counts breaches in current reports;
 * `notAssessed` counts the promotions not fully assessed, so a zero `flags` never reads as passed.
 */
export async function loadCompliance(
  client: ClientBase,
  workspace: Workspace,
  version: string,
): Promise<{
  readonly items: readonly OwnCompliance[];
  readonly flags: number;
  readonly notAssessed: number;
}> {
  const promotions = await loadOwnPromotions(client);
  const { rows } = await client.query<{
    promotion_id: string;
    ruleset_version: string;
    jurisdictions: string[];
    report: ComplianceReport;
    checked_at: Date;
    promotion_updated_at: Date;
  }>(
    `SELECT r.promotion_id, r.ruleset_version, r.jurisdictions, r.report, r.checked_at,
            p.updated_at AS promotion_updated_at
       FROM compliance_results r JOIN own_promotions p ON p.id = r.promotion_id`,
  );
  const stored = new Map(rows.map((row) => [row.promotion_id, row]));
  const current = { version, jurisdictions: workspace.jurisdictions };
  const items = promotions.map((promotion): OwnCompliance => {
    const result = stored.get(promotion.id);
    return result !== undefined && isResultCurrent(result, current)
      ? { promotion, state: 'current', report: result.report }
      : { promotion, state: 'not_checked' };
  });
  const flags = items
    .flatMap((item) => item.report?.results ?? [])
    .filter((result) => result.outcome === 'breach').length;
  const held = new Set(workspace.jurisdictions);
  const notAssessed = items.filter((item) => isNotAssessed(item, held)).length;
  return { items, flags, notAssessed };
}
