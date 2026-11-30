/**
 * The screen rules of S10b, pure: what counts as history, a competitor's status, a vertical's
 * presence, whether a stored compliance result still holds, and the Changes 7d KPI.
 */
import type { Presence, VerticalCounts } from '@betpromo/compare';
import type { Vertical } from '@betpromo/domain';
import { STALE_AFTER_HOURS } from './config.ts';

/** A competitor has history from its second complete scan (spec "History rule"). */
export function hasHistory(completeScans: number): boolean {
  return completeScans >= 2;
}

/**
 * `latest` is the competitor's latest scan, complete or not. An incomplete latest scan reads
 * stale even when earlier scans were complete (Review Focus 1).
 */
export function competitorStatus(
  latest: { readonly finished_at: string; readonly complete: boolean } | undefined,
  now: Date,
): 'active' | 'stale' | 'not_scanned' {
  if (latest === undefined) return 'not_scanned';
  if (!latest.complete) return 'stale';
  const age = now.getTime() - new Date(latest.finished_at).getTime();
  return age > STALE_AFTER_HOURS * 3_600_000 ? 'stale' : 'active';
}

/**
 * Presence comes from the latest complete scan only. A vertical the target does not read, or a
 * scan that did not count it, is `not_scanned`. Zero promotions is `absent` only when no item of
 * unknown vertical could hide one; otherwise `unknown`, never "no casino".
 */
export function presenceOf(
  latestComplete: VerticalCounts | undefined,
  vertical: Vertical,
  targetVerticals: readonly Vertical[],
): Presence {
  if (latestComplete === undefined || !targetVerticals.includes(vertical)) return 'not_scanned';
  const count = latestComplete.by_vertical[vertical];
  if (count === undefined) return 'not_scanned';
  if (count > 0) return 'present';
  return latestComplete.unknown > 0 ? 'unknown' : 'absent';
}

/**
 * A stored result holds only for today's ruleset version, the same jurisdictions (as sets), and the
 * promotion as it was checked: an edit after `checked_at` makes the result stale. The same test
 * runs in SQL in `recheckStale` (compliance-store.ts).
 *
 * G5 follow-up, not handled: a rule whose `effective_from` falls after the result's `observed_on`
 * changes the outcome without changing the ruleset hash, the jurisdictions or the promotion.
 */
export function isResultCurrent(
  stored: {
    readonly ruleset_version: string;
    readonly jurisdictions: readonly string[];
    readonly checked_at: Date;
    readonly promotion_updated_at: Date;
  },
  current: { readonly version: string; readonly jurisdictions: readonly string[] },
): boolean {
  if (stored.ruleset_version !== current.version) return false;
  if (stored.checked_at.getTime() < stored.promotion_updated_at.getTime()) return false;
  const a = new Set(stored.jurisdictions);
  const b = new Set(current.jurisdictions);
  return a.size === b.size && [...a].every((j) => b.has(j));
}

/**
 * Changes 7d counts only competitors with history. With none, `value` is absent: the screen shows
 * an em-dash, never a zero (CLAUDE.md rule 6).
 */
export function changesKpi(
  perCompetitor: readonly { readonly hasHistory: boolean; readonly changed: number }[],
): { readonly value?: number; readonly withHistory: number; readonly total: number } {
  const counted = perCompetitor.filter((c) => c.hasHistory);
  const total = perCompetitor.length;
  if (counted.length === 0) return { withHistory: counted.length, total };
  const value = counted.reduce((sum, c) => sum + c.changed, 0);
  return { value, withHistory: counted.length, total };
}
