/**
 * The money section of a chat turn (S10i, user test 8, 2026-12-03): the same estimates the
 * promotion cards show, from `@betpromo/economics` at the line's typical RTP range, so the chat
 * quotes those numbers instead of working out its own with other assumptions. Plain data, no
 * model; what cannot be priced says why.
 */
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import type { Estimate, Figure } from '@betpromo/economics';
import { RTP_RANGES, categoryOf, estimatePromotion } from '@betpromo/economics';

const rounded = (n: number): number => Math.round(n * 100) / 100;

function figure(f: Figure): Record<string, unknown> {
  return {
    id: f.id,
    unit: f.unit,
    low: rounded(f.range.low),
    high: rounded(f.range.high),
    ...(f.bound === undefined ? {} : { bound: f.bound }),
    ...(f.note === undefined ? {} : { note: f.note }),
    ...(f.unreliable === true ? { not_modelled: true } : {}),
  };
}

function estimate(e: Estimate): Record<string, unknown> {
  return e.kind === 'estimate'
    ? { figures: e.figures.map(figure), assumptions: e.assumptions }
    : { not_calculable: e.reason, ...(e.missing === undefined ? {} : { missing: e.missing }) };
}

/**
 * One promotion's estimates, part by part (1 is the first part), level by level. Also the money
 * part of a change tool's result, so a what-if question gets the cards' figures (2026-12-04).
 */
export function moneyOf(ref: string, promotion: ParsedPromotion): Record<string, unknown> {
  return {
    ref,
    currency: promotion.currency,
    parts: estimatePromotion(promotion).map((p) => ({
      part: p.at + 1,
      ...(p.choice === undefined ? {} : { choice_group: p.choice }),
      ...(p.estimate === undefined ? {} : estimate(p.estimate)),
      ...(p.levels.length === 0
        ? {}
        : {
            levels: p.levels.map((l) => ({
              level: l.level + 1,
              condition: l.condition,
              ...estimate(l.estimate),
            })),
          }),
      ...(p.total === undefined
        ? {}
        : { total: { ...figure(p.total.figure), assumption: p.total.assumption } }),
    })),
  };
}

/** The section: the RTP range used, then each offer's estimates by its ref. */
export function moneySection(
  vertical: Vertical,
  offers: readonly {
    readonly ref?: string;
    readonly competitor?: string;
    readonly promotion: ParsedPromotion;
  }[],
): Record<string, unknown> {
  return {
    rtp: RTP_RANGES[categoryOf(vertical)],
    offers: offers.map((o) => moneyOf(o.ref ?? o.competitor ?? o.promotion.name, o.promotion)),
  };
}
