'use client';

import type { ParsedPromotion } from '@betpromo/domain';
import type { Assumption, EstimateContext, Figure } from '@betpromo/economics';
import { estimatePromotion, perPlayer, perPlayerValue } from '@betpromo/economics';
import { createContext, useContext } from 'react';
import { InfoTip } from '@/components/ui/info-tip.tsx';
import {
  FIGURE_LABEL,
  MONEY_INFO,
  MONEY_TITLE,
  NOT_MODELLED,
  assumptionText,
  figureText,
  valuePerPlayerLabel,
  notCalculableText,
} from './money-text.ts';
import type { Whose } from './money-text.ts';

/**
 * Opens the line's calculator; absent outside a line page (the /compare drawer), where the card
 * shows its money line without a link.
 */
export const OpenCalculatorContext = createContext<(() => void) | undefined>(undefined);

export const OPEN_CALCULATOR = 'Open calculator';

/**
 * The assumptions the line's calculator holds (user test 8): the cards price with the same RTP,
 * deposits and shares, so a card and the calculator never give two numbers for one offer.
 */
export const MoneyAssumptionsContext = createContext<EstimateContext>({});

const pct = (r: number): string => String(Math.round(r * 1000) / 10);

/** "RTP 94–97%" or "RTP 96%": the RTP a line's figures used, when any did. */
function rtpText(parts: ReturnType<typeof estimatePromotion>): string | undefined {
  const all: Assumption[] = parts.flatMap((p) =>
    [...(p.estimate === undefined ? [] : [p.estimate]), ...p.levels.map((l) => l.estimate)].flatMap(
      (e) => (e.kind === 'estimate' ? e.assumptions : []),
    ),
  );
  const a = all.find((x) => x.id === 'rtp_range' || x.id === 'rtp_exact');
  if (a?.id === 'rtp_exact') return `RTP ${pct(a.rtp)}%`;
  if (a?.id === 'rtp_range') return `RTP ${pct(a.range.low)}–${pct(a.range.high)}%`;
  return undefined;
}

const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

function line(
  promotion: ParsedPromotion,
  whose: Whose,
  context: EstimateContext,
): string | undefined {
  const parts = estimatePromotion(promotion, context);
  const rtp = rtpText(parts);
  const withRtp = (text: string): string => (rtp === undefined ? text : `${text} · ${rtp}`);
  const currency = promotion.currency;
  const value = perPlayerValue(parts);
  // One part with a value: its own figure keeps why it is only an upper bound (a max win cap).
  const single = parts.map(perPlayer).filter((f): f is Figure => f !== undefined);
  const only =
    single.length === 1 && parts.every((p) => p.choice === undefined) ? single[0] : undefined;
  if (value !== undefined && only !== undefined) {
    // A total over deposit levels says it counts every deposit, and at which deposit.
    const total = parts.find((p) => p.total?.figure === only)?.total;
    const basis =
      total?.assumption.id === 'every_deposit'
        ? ` · ${lowerFirst(assumptionText(total.assumption))}`
        : '';
    return withRtp(`${valuePerPlayerLabel(whose)}: ${figureText(only, currency)}${basis}`);
  }
  if (value !== undefined) {
    const figure: Figure = {
      id: 'value_per_player',
      unit: 'money',
      range: value.range,
      ...(value.upTo ? { bound: 'up_to' as const } : {}),
    };
    return withRtp(`${valuePerPlayerLabel(whose)}: ${figureText(figure, currency)}`);
  }
  const estimates = parts.flatMap((p) => [
    ...(p.estimate === undefined ? [] : [p.estimate]),
    ...p.levels.map((l) => l.estimate),
  ]);
  const figures = estimates.flatMap((e) => (e.kind === 'estimate' ? e.figures : []));
  const pool = figures.find((f) => f.id === 'total_cost');
  if (pool !== undefined) {
    const week = figures.find((f) => f.id === 'per_week');
    return `${FIGURE_LABEL.total_cost}: ${figureText(pool, currency)}${
      week === undefined ? '' : ` · ${figureText(week, currency)} per week`
    }`;
  }
  if (figures.some((f) => f.unreliable === true)) {
    return withRtp(`${valuePerPlayerLabel(whose)}: ${NOT_MODELLED}`);
  }
  const first = figures[0];
  if (first !== undefined)
    return withRtp(`${FIGURE_LABEL[first.id]}: ${figureText(first, currency)}`);
  const unpriced = estimates.find((e) => e.kind === 'not_calculable' && e.reason !== 'not_priced');
  return unpriced?.kind === 'not_calculable' ? notCalculableText(unpriced) : undefined;
}

/**
 * One money line on every promotion card (owner request after user test 6, 2026-12-03): what the
 * offer is worth per player, or its prize pool, and a link to the calculator, where every promotion
 * on the line is priced side by side under the same assumptions.
 */
export function MoneySummary({
  promotion,
  whose = 'yours',
}: {
  readonly promotion: ParsedPromotion;
  /** A competitor's card: the value is their cost. */
  readonly whose?: Whose;
}) {
  const open = useContext(OpenCalculatorContext);
  const context = useContext(MoneyAssumptionsContext);
  const text = line(promotion, whose, context);
  if (text === undefined) return null;
  return (
    <div
      data-testid="money-summary"
      className="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-canvas px-4 py-3 text-sm"
    >
      <p className="flex flex-wrap items-center gap-1 text-primary">
        <span className="text-tertiary">{MONEY_TITLE}</span>
        <InfoTip label={MONEY_TITLE} text={MONEY_INFO} />
        <span className="ml-1">{text}</span>
      </p>
      {open === undefined ? null : (
        <button
          type="button"
          data-testid="open-calculator"
          onClick={open}
          className="text-sm font-medium text-accent-text hover:underline"
        >
          {`${OPEN_CALCULATOR} →`}
        </button>
      )}
    </div>
  );
}
