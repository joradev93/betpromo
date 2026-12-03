/** What a promotion is worth (S10i, docs/superpowers/specs/2026-12-03-money-layer-design.md). */
export { estimateComponent } from './estimate.ts';
export { RTP_RANGES, bonusValue, breakEven, categoryOf } from './maths.ts';
export { estimatePromotion } from './promotion.ts';
export type { LevelEstimate, PartEstimate } from './promotion.ts';
export type {
  LevelContext,
  DepositBasis,
  Assumption,
  Estimate,
  EstimateContext,
  Figure,
  FigureId,
  NotCalculableReason,
  Range,
  RtpCategory,
} from './types.ts';
export {
  KNOB_FIELDS,
  choicesOf,
  differenceOf,
  knobsOf,
  perPlayer,
  perPlayerValue,
  totalFor,
  withChanges,
} from './what-if.ts';
export type { Knob, KnobField } from './what-if.ts';
