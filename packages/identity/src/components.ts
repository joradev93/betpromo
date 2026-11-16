/**
 * Component identity inside a matched promotion (docs/promotion-identity.md): match on row and
 * vertical; on a collision, the most equal field values, then order; an unclassified component
 * pairs with a same-vertical one whose row is now known; the rest are removed or added.
 */
import type { Component } from '@betpromo/domain';
import { rowOf } from '@betpromo/domain';
import { componentKey } from './signature.ts';
import { stableStringify } from './stable-json.ts';

export interface ComponentMatch {
  /** [old index, new index], in new-index order. */
  readonly pairs: [number, number][];
  readonly added: number[];
  readonly removed: number[];
}

export function matchComponents(
  before: readonly Component[],
  after: readonly Component[],
): ComponentMatch {
  const usedOld = new Set<number>();
  const pairs: [number, number][] = [];
  const pairEach = (fits: (a: Component, b: Component) => boolean) => {
    after.forEach((b, j) => {
      if (pairs.some(([, nj]) => nj === j)) return;
      let best: number | undefined;
      let bestScore = -1;
      before.forEach((a, i) => {
        if (usedOld.has(i) || !fits(a, b)) return;
        const score = equalValues(a, b);
        if (score > bestScore) {
          best = i;
          bestScore = score;
        }
      });
      if (best === undefined) return;
      usedOld.add(best);
      pairs.push([best, j]);
    });
  };
  pairEach((a, b) => componentKey(a) === componentKey(b));
  pairEach(
    (a, b) =>
      a.vertical === b.vertical &&
      (rowOf(a.logic) === 'unclassified' || rowOf(b.logic) === 'unclassified'),
  );
  pairs.sort(([, a], [, b]) => a - b);
  return {
    pairs,
    added: after.map((_, j) => j).filter((j) => !pairs.some(([, nj]) => nj === j)),
    removed: before.map((_, i) => i).filter((i) => !usedOld.has(i)),
  };
}

/** How many stated values (fields and logic answers) two components share. */
function equalValues(a: Component, b: Component): number {
  const items = (c: Component): string[] => [
    ...Object.entries(c)
      .filter(([f]) => f !== 'logic' && f !== 'vertical')
      .map(([f, v]) => `${f}=${stableStringify(v)}`),
    ...Object.entries(c.logic).map(([q, answer]) => `logic.${q}=${String(answer?.value)}`),
  ];
  const mine = new Set(items(a));
  return items(b).filter((x) => mine.has(x)).length;
}
