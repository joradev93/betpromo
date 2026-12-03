/**
 * The calculator's table (owner request after user test 6, 2026-12-03): every promotion on the line
 * priced under the same assumptions — one RTP, one player count, one take-up, one average deposit —
 * so the difference to your draft is a fair one. Only the components on the line are priced. What
 * cannot be priced says so (CLAUDE.md rule 7); nothing is filled in.
 */
import type {
  EstimateContext,
  Estimate,
  Figure,
  FigureId,
  PartEstimate,
} from '@betpromo/economics';
import {
  choicesOf,
  estimatePromotion,
  perPlayer,
  perPlayerValue,
  totalFor,
} from '@betpromo/economics';
import {
  ASSUMED,
  FIGURE_LABEL,
  NOT_CALCULABLE_LABEL,
  assumptionText,
  choiceText,
  differenceCell,
  differenceLabel,
  figureText,
  notCalculableText,
  NOT_MODELLED,
  OTHER_CURRENCY,
  trendOf,
} from '@/components/promotion/money-text.ts';
import type { CompareColumn, CompareRow } from './compare-table.ts';
import { joined } from './compare-table.ts';
import { whatIfTotal } from './copy.ts';

export interface MoneyOptions {
  /** One RTP (exact) and one average deposit for every promotion; empty means the typical range. */
  readonly context?: EstimateContext;
  readonly players?: number;
  /** The share of players who take the offer, 0..1; absent means everyone. */
  readonly takeUp?: number;
}

export interface MoneyTable {
  readonly rows: readonly CompareRow[];
  /** A max win cut a value somewhere: the table says what that means. */
  readonly capped: boolean;
  /** Something was wagered or spun: the simple model's limits apply. */
  readonly modelled: boolean;
}

const estimatesOf = (parts: readonly PartEstimate[]): Estimate[] =>
  parts.flatMap((p) => [
    ...(p.estimate === undefined ? [] : [p.estimate]),
    ...p.levels.map((l) => l.estimate),
  ]);

/** A figure's place in the table: its own row, or a level's row ("Level 2 · …"). */
interface Placed {
  readonly key: string;
  readonly label: string;
  readonly figure: Figure;
}

function placed(parts: readonly PartEstimate[]): Placed[] {
  return parts.flatMap((p) => [
    ...(p.estimate?.kind === 'estimate' ? p.estimate.figures : [])
      .filter((f) => f.id !== 'break_even_wagering')
      .map((f) => ({ key: f.id, label: FIGURE_LABEL[f.id], figure: f })),
    ...p.levels.flatMap((l) =>
      (l.estimate.kind === 'estimate' ? l.estimate.figures : [])
        .filter((f) => f.id !== 'break_even_wagering')
        .map((f) => ({
          key: `level.${String(l.level)}.${f.id}`,
          label: `Level ${String(l.level + 1)} · ${FIGURE_LABEL[f.id]}`,
          figure: f,
        })),
    ),
    ...(p.total === undefined
      ? []
      : [
          {
            key: `total.${p.total.assumption.id}`,
            label: assumptionText(p.total.assumption),
            figure: p.total.figure,
          },
        ]),
  ]);
}

const notCalculableOf = (parts: readonly PartEstimate[]): string[] =>
  estimatesOf(parts).flatMap((e) => (e.kind === 'not_calculable' ? [notCalculableText(e)] : []));

export function moneyTable(columns: readonly CompareColumn[], options: MoneyOptions): MoneyTable {
  const context = options.context ?? {};
  const parts = columns.map((c) =>
    estimatePromotion(c.promotion, context).filter((p) => c.onLine.includes(p.at)),
  );
  const places = parts.map(placed);
  const order: { key: string; label: string }[] = [];
  for (const list of places) {
    for (const p of list) {
      if (!order.some((o) => o.key === p.key)) order.push({ key: p.key, label: p.label });
    }
  }
  const base = columns[0];
  // Each value against the first column's (your draft, else you): neutral arrows, never a verdict.
  const trends = (figures: readonly (Figure | undefined)[]): CompareRow['trend'] => {
    const list = figures.map((f, i) =>
      i === 0 || base === undefined
        ? undefined
        : trendOf(
            figures[0],
            f,
            { base: base.promotion.currency, other: columns[i]?.promotion.currency },
            base.party,
          ),
    );
    return list.some((t) => t !== undefined) ? list : undefined;
  };
  const rows: CompareRow[] = order.map((o) => {
    const found = places.map((list) => list.filter((p) => p.key === o.key));
    // A row compares only where each column has one value for it.
    const one = found.map((list) => (list.length === 1 ? list[0]?.figure : undefined));
    const trend = trends(one);
    return {
      key: `money.${o.key}`,
      section: 'money',
      label: o.label,
      cells: columns.map((c, i) =>
        joined((found[i] ?? []).map((p) => figureText(p.figure, c.promotion.currency))),
      ),
      ...(trend === undefined ? {} : { trend }),
    };
  });

  // The player picks one of a choice group: what the best is worth.
  const choices = parts.map((list, i) =>
    choicesOf(list).map((c) => choiceText(c.at, c.best, columns[i]?.promotion.currency)),
  );
  if (choices.some((list) => list.length > 0)) {
    rows.push({
      key: 'money.choice',
      section: 'money',
      label: 'Player picks one',
      cells: choices.map((list) => joined(list)),
    });
  }

  const players = options.players;
  if (players !== undefined && players > 0) {
    const totals = columns.map((_, i): Figure | undefined => {
      const total = totalFor(parts[i] ?? [], players, options.takeUp ?? 1);
      return total === undefined
        ? undefined
        : {
            id: 'total_cost',
            unit: 'money',
            range: total.range,
            ...(total.upTo ? { bound: 'up_to' as const } : {}),
          };
    });
    const trend = trends(totals);
    rows.push({
      key: 'money.players',
      section: 'money',
      label: whatIfTotal(
        players,
        options.takeUp === undefined ? undefined : Math.round(options.takeUp * 100),
      ),
      cells: columns.map((c, i) => {
        const total = totals[i];
        if (total !== undefined) return figureText(total, c.promotion.currency);
        // No total because the simple model cannot price a part: say so (user test 7).
        return (parts[i] ?? []).some((p) => perPlayer(p)?.unreliable === true)
          ? NOT_MODELLED
          : undefined;
      }),
      ...(trend === undefined ? {} : { trend }),
    });
  }

  // How much more or less each promotion is worth than the first column (your draft, else you).
  const baseValue = parts[0] === undefined ? undefined : perPlayerValue(parts[0]);
  if (base !== undefined && baseValue !== undefined && columns.length > 1) {
    rows.push({
      key: 'money.difference',
      section: 'money',
      label: differenceLabel(base.party),
      cells: columns.map((c, i) => {
        if (i === 0) return undefined;
        const value = parts[i] === undefined ? undefined : perPlayerValue(parts[i]);
        if (value === undefined) return undefined;
        if (c.promotion.currency !== base.promotion.currency) return OTHER_CURRENCY;
        return differenceCell(baseValue, value, c.promotion.currency);
      }),
    });
  }

  // The wagering at which a bonus is worth 0 depends only on the RTP: one row.
  const breakEven = parts.map((list, i) =>
    joined(
      estimatesOf(list).flatMap((e) =>
        e.kind === 'estimate'
          ? e.figures
              .filter((f) => f.id === ('break_even_wagering' as FigureId))
              .map((f) => figureText(f, columns[i]?.promotion.currency))
          : [],
      ),
    ),
  );
  if (breakEven.some((c) => c !== undefined)) {
    rows.push({
      key: 'money.break_even_wagering',
      section: 'money',
      label: FIGURE_LABEL.break_even_wagering,
      cells: breakEven,
    });
  }

  const unpriced = parts.map(notCalculableOf);
  if (unpriced.some((list) => list.length > 0)) {
    rows.push({
      key: 'money.not_calculable',
      section: 'money',
      label: NOT_CALCULABLE_LABEL,
      cells: unpriced.map((list) => joined(list)),
    });
  }
  if (rows.length > 0) {
    rows.push({
      key: 'money.assumptions',
      section: 'money',
      label: ASSUMED,
      cells: parts.map((list) => {
        const words = [
          ...new Set(
            estimatesOf(list).flatMap((e) =>
              e.kind === 'estimate' ? e.assumptions.map(assumptionText) : [],
            ),
          ),
        ];
        return words.length === 0 ? undefined : words.join(' · ');
      }),
    });
  }

  const all = parts.flatMap(estimatesOf);
  return {
    rows,
    capped: places.some((list) => list.some((p) => p.figure.note === 'capped')),
    modelled: all.some(
      (e) =>
        e.kind === 'estimate' &&
        e.assumptions.some((a) => a.id === 'rtp_range' || a.id === 'rtp_exact'),
    ),
  };
}
