/**
 * The matching ladder (docs/promotion-identity.md, decision 38). Each tier runs only on what the
 * earlier tiers left. Matching is deterministic: records are visited in (position, id) order and
 * observations in page order, whatever order the arrays arrive in.
 */
import type { PromotionRecord } from '@betpromo/domain';
import { anchorKey, sharedAnchorKeys } from './combine.ts';
import { rejected, signatureOf } from './signature.ts';
import { PROVISIONAL_AT, SAME_AT, passesGate, similarity } from './similarity.ts';
import type { Observation } from './types.ts';

export interface MatchPair {
  readonly record: PromotionRecord;
  readonly obs: Observation;
  readonly tier: 1 | 2 | 3;
  readonly score?: number;
  readonly provisional: boolean;
}

export interface MatchOutcome {
  readonly pairs: MatchPair[];
  readonly unmatchedRecords: PromotionRecord[];
  readonly unmatchedObs: Observation[];
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
export const byRecordOrder = (a: PromotionRecord, b: PromotionRecord): number =>
  a.position - b.position || cmp(a.id, b.id);

export function matchPromotions(
  records: readonly PromotionRecord[],
  observations: readonly Observation[],
): MatchOutcome {
  const recs = [...records].sort(byRecordOrder);
  const obs = [...observations].sort((a, b) => a.position - b.position);
  const usedRecords = new Set<PromotionRecord>();
  const usedObs = new Set<Observation>();
  const pairs: MatchPair[] = [];

  const pairBy = (tier: 1 | 2, fits: (r: PromotionRecord, o: Observation) => boolean) => {
    for (const o of obs) {
      if (usedObs.has(o)) continue;
      const r = recs.find((rec) => !usedRecords.has(rec) && !rejected(rec, o) && fits(rec, o));
      if (r === undefined) continue;
      usedRecords.add(r);
      usedObs.add(o);
      pairs.push({ record: r, obs: o, tier, provisional: false });
    }
  };

  // Tier 1: the operator's own identifiers, only those that name one stored promotion.
  const shared = sharedAnchorKeys(recs.map((r) => r.anchors));
  pairBy(1, (r, o) => {
    const mine = new Set(r.anchors.map(anchorKey).filter((k) => !shared.has(k)));
    return o.anchors.some((a) => mine.has(anchorKey(a)));
  });
  // Tier 2: a structural signature this record has matched under before.
  pairBy(2, (r, o) => r.known_fingerprints.includes(signatureOf(o)));

  // Tier 3: similarity over the leftovers, best score first, one-to-one.
  const candidates: { r: PromotionRecord; o: Observation; score: number }[] = [];
  for (const r of recs) {
    if (usedRecords.has(r)) continue;
    for (const o of obs) {
      if (usedObs.has(o) || !passesGate(r, o)) continue;
      const score = similarity(r, o);
      if (score >= PROVISIONAL_AT) candidates.push({ r, o, score });
    }
  }
  candidates.sort(
    (a, b) => b.score - a.score || byRecordOrder(a.r, b.r) || a.o.position - b.o.position,
  );
  for (const { r, o, score } of candidates) {
    if (usedRecords.has(r) || usedObs.has(o)) continue;
    usedRecords.add(r);
    usedObs.add(o);
    pairs.push({ record: r, obs: o, tier: 3, score, provisional: score < SAME_AT });
  }

  // Tier 4: whatever remains is genuinely new or genuinely gone.
  return {
    pairs: pairs.sort((a, b) => a.obs.position - b.obs.position),
    unmatchedRecords: recs.filter((r) => !usedRecords.has(r)),
    unmatchedObs: obs.filter((o) => !usedObs.has(o)),
  };
}
