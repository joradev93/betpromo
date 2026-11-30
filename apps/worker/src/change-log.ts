/**
 * What the night run records besides the new state: the change log rows of one scan and the
 * per-vertical counts of its report (S10b). Pure; record-scan.ts stores the results.
 */
import type { VerticalCounts } from '@betpromo/compare';
import type { Vertical } from '@betpromo/domain';
import type {
  CompetitorState,
  DiffItem,
  Observation,
  ProvisionalMatch,
  ScanResult,
} from '@betpromo/identity';

export interface StoredChange {
  readonly promotion_id: string;
  /** The promotion's name when the change was made; stays readable after the record is gone. */
  readonly name: string;
  readonly diff: DiffItem;
  readonly provisional?: Pick<ProvisionalMatch, 'signature' | 'score'>;
}

/** The competitor's first scan: nothing was stored before, so nothing counts as a change (D2). */
export function isBaseline(before: CompetitorState): boolean {
  return before.pages.length === 0;
}

export function changeRows(result: ScanResult): StoredChange[] {
  const names = new Map(result.state.promotions.map((r) => [r.id, r.name]));
  const provisional = new Map(result.provisional.map((p) => [p.promotion_id, p]));
  return result.diffs.map((diff) => {
    const name = 'name' in diff ? diff.name : names.get(diff.promotion_id);
    if (name === undefined) throw new Error(`no name for promotion ${diff.promotion_id}`);
    const match = provisional.get(diff.promotion_id);
    return {
      promotion_id: diff.promotion_id,
      name,
      diff,
      ...(match === undefined
        ? {}
        : { provisional: { signature: match.signature, score: match.score } }),
    };
  });
}

/**
 * Promotions read per active vertical. A `multi` promotion counts in every active vertical; a
 * list card whose own page was not read counts as unknown.
 */
export function verticalCounts(
  observations: readonly Observation[],
  verticals: readonly Vertical[],
): VerticalCounts {
  const by_vertical: Partial<Record<Vertical, number>> = {};
  for (const vertical of verticals) {
    by_vertical[vertical] = observations.filter((o) =>
      o.promotion?.components.some((c) => c.vertical === vertical || c.vertical === 'multi'),
    ).length;
  }
  return { by_vertical, unknown: observations.filter((o) => o.promotion === undefined).length };
}
