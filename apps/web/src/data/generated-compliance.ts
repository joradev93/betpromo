/**
 * The compliance result a generated promotion is shown with (S10c screens 15 and 16): the stored
 * result, only while the store does not mark it stale (made under another ruleset version or other
 * jurisdictions than today's, or before the promotion's last edit; generation-store.ts). A stale
 * or missing result is shown as not checked yet, never as the current one (CLAUDE.md rule 7).
 * Relative imports only in this folder.
 */
import type { ComplianceReport } from '@betpromo/compliance';
import type { StoredCompliance } from './generation-store.ts';

/** The report to show, or undefined when there is no current one. */
export function shownCompliance(
  stored: StoredCompliance | undefined,
): ComplianceReport | undefined {
  return stored === undefined || stored.stale ? undefined : stored.report;
}
