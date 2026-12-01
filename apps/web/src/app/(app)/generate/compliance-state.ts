/**
 * One generated promotion's compliance in a few numbers, for the result table and the panel
 * heading. A rule that was not assessed is counted apart and never as checked (CLAUDE.md rule 7);
 * with no rule in play at all the state is `unchecked`, never clean; with no current result (none
 * stored, or the stored one is stale) it is `not_checked`.
 */
import type { ComplianceReport } from '@betpromo/compliance';

export type ComplianceState =
  | { readonly kind: 'not_checked' }
  | { readonly kind: 'unchecked' }
  | {
      readonly kind: 'breach';
      readonly hard: number;
      readonly soft: number;
      readonly notAssessed: number;
      readonly licencesNotAssessed: number;
    }
  | {
      readonly kind: 'clear';
      readonly checked: number;
      readonly notAssessed: number;
      readonly licencesNotAssessed: number;
    };

/**
 * `jurisdictions` are the licences the operator holds: each one whose coverage in the report is
 * not complete (or missing) is counted as not assessed, so a clean count never hides a licence
 * nobody checked.
 */
export function complianceState(
  report: ComplianceReport | undefined,
  jurisdictions: readonly string[],
): ComplianceState {
  if (report === undefined) return { kind: 'not_checked' };
  // `results` holds one result per rule in play: none means no rule was run at all.
  if (report.results.length === 0) return { kind: 'unchecked' };
  const count = (pred: (r: ComplianceReport['results'][number]) => boolean) =>
    report.results.filter(pred).length;
  const notAssessed = count((r) => r.outcome === 'not_assessed');
  const hard = count((r) => r.outcome === 'breach' && r.severity === 'hard');
  const soft = count((r) => r.outcome === 'breach' && r.severity === 'soft');
  const covered = new Set(
    report.coverage.filter((c) => c.status === 'covered').map((c) => c.jurisdiction),
  );
  const licencesNotAssessed = new Set(jurisdictions.filter((j) => !covered.has(j))).size;
  if (hard + soft > 0) return { kind: 'breach', hard, soft, notAssessed, licencesNotAssessed };
  return {
    kind: 'clear',
    checked: count((r) => r.outcome === 'no_breach'),
    notAssessed,
    licencesNotAssessed,
  };
}

/** The rule ids whose outcome differs between two reports (added or removed rules count too). */
export function changedRules(
  before: ComplianceReport | undefined,
  after: ComplianceReport | undefined,
): string[] {
  const was = new Map((before?.results ?? []).map((r) => [r.rule_id, r.outcome]));
  const now = new Map((after?.results ?? []).map((r) => [r.rule_id, r.outcome]));
  const ids = [...new Set([...was.keys(), ...now.keys()])];
  return ids.filter((id) => was.get(id) !== now.get(id)).sort();
}
