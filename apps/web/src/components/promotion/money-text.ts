/**
 * The words and numbers of the money layer (S10i, spec §7). Figures are estimates: each shows the
 * assumptions it used, an upper bound says so, and nothing is shown as `0` that is not known.
 */
import { fieldLabel } from '@betpromo/alert/format';
import type {
  Assumption,
  DepositBasis,
  Estimate,
  Figure,
  FigureId,
  NotCalculableReason,
  Range,
} from '@betpromo/economics';
import { RTP_RANGES } from '@betpromo/economics';

export const MONEY_TITLE = 'Money (estimate)';
/** The money line's info tooltip (owner request, 2026-12-03): what the figure is and how it is made. */
export const MONEY_INFO =
  'What one player takes from the offer on average, so what it costs you. For a bonus: bonus × (1 − wagering × house edge), where house edge = 1 − RTP (slots 94–97%). Wagering is taken on the bonus unless the terms say otherwise. A simple model: it ignores busting, volatility and max-bet rules. The calculator shows every level and lets you try your own numbers.';
export const MODEL_LIMITS = 'Simple model: ignores busting, volatility and max-bet rules.';
export const NOT_MODELLED = 'not modelled: wagering at or above break-even';
/** The one-line insight when the max win cuts the value (user test 6). */
export const CAPPED_NOTE =
  'The max win limits this offer: more spins or a bigger bonus add headline, not cost.';
export const NOT_CALCULABLE_LABEL = 'Not calculable';
export const ASSUMED = 'Assumed';

export const FIGURE_LABEL: Readonly<Record<FigureId, string>> = {
  headline: 'Headline',
  value_per_player: 'Value per player',
  value_at_min_deposit: 'Value at the minimum deposit',
  value_at_avg_deposit: 'Value at your average deposit',
  value_at_max_bonus: 'Value at the full bonus',
  break_even_wagering: 'Wagering at which the simple model gives 0 (real cost stays above 0)',
  value_per_100: 'Value per 100 of the basis',
  total_cost: 'Total cost',
  per_paid_place: 'Average prize per paid place',
  per_day: 'Per day',
  per_week: 'Cost per week',
  reward_range: 'Per reward',
};

/** Whole units from 10 up; two decimals below, so 9.6 in spins reads "9.60". */
function amount(n: number): string {
  const [whole = '', fraction] = (
    Math.abs(n) >= 10 ? Math.round(n).toString() : n.toFixed(2)
  ).split('.');
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction === undefined ? withCommas : `${withCommas}.${fraction}`;
}

const withCurrency = (s: string, currency: string | undefined): string =>
  currency === undefined ? s : `${s} ${currency}`;

const same = (f: Figure): boolean => Math.abs(f.range.high - f.range.low) < 0.005;

const NOTE: Readonly<Record<NonNullable<Figure['note']>, string>> = {
  wagering_not_stated: 'wagering not stated',
  capped: 'capped by max win',
  not_modelled: 'not modelled at the lower RTP',
  below_min_deposit: 'below the minimum deposit',
};

/** One figure as the card and the table show it. */
export function figureText(figure: Figure, currency: string | undefined): string {
  if (figure.unreliable === true) return NOT_MODELLED;
  if (figure.note === 'below_min_deposit') return BELOW_MIN_DEPOSIT;
  if (figure.unit === 'multiplier') {
    const low = `${String(Math.round(figure.range.low))}x`;
    const high = `${String(Math.round(figure.range.high))}x`;
    return low === high ? low : `${low} – ${high}`;
  }
  const value = same(figure)
    ? withCurrency(amount(figure.range.high), currency)
    : withCurrency(`${amount(figure.range.low)} – ${amount(figure.range.high)}`, currency);
  if (figure.bound === 'up_to') {
    const high = withCurrency(amount(figure.range.high), currency);
    return `up to ${high}${figure.note === undefined ? '' : ` (${NOTE[figure.note]})`}`;
  }
  if (figure.bound === 'from') return `from ${value}`;
  return value;
}

/** Whose cost a card's value is (user test 7: a competitor's card said "your cost"). */
export type Whose = 'yours' | 'theirs';
export const valuePerPlayerLabel = (whose: Whose): string =>
  `${FIGURE_LABEL.value_per_player} (${whose === 'yours' ? 'your' : 'their'} cost)`;

/** A level the average deposit does not reach: computed, not filler (CLAUDE.md rule 2). */
export const BELOW_MIN_DEPOSIT = 'nothing: your average deposit is below the minimum deposit';

const rangeText = (low: number, high: number, currency: string | undefined): string =>
  Math.abs(high - low) < 0.005
    ? withCurrency(amount(high), currency)
    : withCurrency(`${amount(low)} – ${amount(high)}`, currency);

const signed = (n: number): string => (n < 0 ? `−${amount(-n)}` : `+${amount(n)}`);

/**
 * How a value compares with the first column's (owner decision, 2026-12-03: neutral arrows, never
 * red or green: more is dearer for the operator and better for the player at once).
 */
export interface Trend {
  readonly direction: 'up' | 'down' | 'same';
  readonly text: string;
}

/**
 * The trend of one value against the base value of the same row: only two plain money values in
 * the same currency compare; an upper bound, a value not modelled or a crossing range says nothing.
 */
export function trendOf(
  base: Figure | undefined,
  other: Figure | undefined,
  currency: { readonly base?: string | undefined; readonly other?: string | undefined },
  party: string,
): Trend | undefined {
  if (base === undefined || other === undefined) return undefined;
  if (base.unit !== 'money' || other.unit !== 'money') return undefined;
  if (base.bound !== undefined || other.bound !== undefined) return undefined;
  if (base.unreliable === true || other.unreliable === true) return undefined;
  // Two levels neither side pays at this deposit: nothing to compare.
  if (base.note === 'below_min_deposit' && other.note === 'below_min_deposit') return undefined;
  if (currency.base !== currency.other) return undefined;
  const low = other.range.low - base.range.low;
  const high = other.range.high - base.range.high;
  const d = { low: Math.min(low, high), high: Math.max(low, high) };
  if (Math.abs(d.low) < 0.5 && Math.abs(d.high) < 0.5) {
    return { direction: 'same', text: `the same as ${party}` };
  }
  if (d.low >= 0) {
    return {
      direction: 'up',
      text: `${rangeText(d.low, d.high, currency.other)} more than ${party}`,
    };
  }
  if (d.high <= 0) {
    return {
      direction: 'down',
      text: `${rangeText(-d.high, -d.low, currency.other)} less than ${party}`,
    };
  }
  return undefined;
}

/** How much more or less an offer is worth than the base, per player, in plain words. */
export function differenceText(range: Range, currency: string | undefined): string {
  const { low, high } = range;
  if (Math.abs(low) < 0.5 && Math.abs(high) < 0.5) return 'the same';
  if (low >= 0) return `${rangeText(low, high, currency)} more per player`;
  if (high <= 0) return `${rangeText(-high, -low, currency)} less per player`;
  return `about the same (${withCurrency(`${signed(low)} to ${signed(high)}`, currency)})`;
}

/** The player picks one of a choice group: the best is what it can cost at most. */
export function choiceText(
  at: readonly number[],
  best: Figure,
  currency: string | undefined,
): string {
  const parts = at.map((i) => String(i + 1)).join(', ');
  return `The player picks one of ${parts}: worth up to ${withCurrency(amount(best.range.high), currency)}`;
}

export const NOT_COMPARABLE = 'not comparable: both values are only upper bounds';

interface Value {
  readonly range: Range;
  readonly upTo: boolean;
}

/**
 * The difference cell: exact against exact gives a range; when one value is only an upper bound (a
 * max win cap, wagering not stated) only one side of the difference is sure, and that is what is
 * said; two upper bounds are not compared.
 */
export function differenceCell(base: Value, other: Value, currency: string | undefined): string {
  if (!base.upTo && !other.upTo) {
    const a = other.range.low - base.range.low;
    const b = other.range.high - base.range.high;
    return differenceText({ low: Math.min(a, b), high: Math.max(a, b) }, currency);
  }
  if (base.upTo && other.upTo) return NOT_COMPARABLE;
  if (base.upTo) {
    // The base is at most its high end: the other is at least (other.low − base.high) more.
    const least = other.range.low - base.range.high;
    return least >= 0
      ? `at least ${withCurrency(amount(least), currency)} more per player`
      : `up to ${withCurrency(amount(-least), currency)} less per player`;
  }
  // The other is at most its high end: it is at most (other.high − base.low) more.
  const most = other.range.high - base.range.low;
  return most > 0
    ? `up to ${withCurrency(amount(most), currency)} more per player`
    : `at least ${withCurrency(amount(-most), currency)} less per player`;
}
export const OTHER_CURRENCY = 'different currency';
export const differenceLabel = (party: string): string => `Difference vs ${party}`;

const percent = (r: number): string => `${String(Math.round(r * 1000) / 10)}`;

export function assumptionText(a: Assumption): string {
  switch (a.id) {
    case 'rtp_range': {
      const typical = RTP_RANGES[a.category];
      const own = a.range.low !== typical.low || a.range.high !== typical.high;
      return `At RTP ${percent(a.range.low)}–${percent(a.range.high)}%${
        own ? '' : ` (${a.category === 'slots' ? 'slots' : 'live casino'}, typical)`
      }`;
    }
    case 'rtp_exact':
      return `At RTP ${percent(a.rtp)}%`;
    case 'contribution_full':
      return 'Every bet counts 100% towards wagering (not stated)';
    case 'wagering_basis_assumed':
      return 'Wagering counted on the bonus (basis not stated)';
    case 'wagering_not_stated':
      return 'Wagering not stated: the upper bound is shown';
    case 'every_deposit':
      return a.shares === true
        ? `${EVERY_DEPOSIT[a.at]}, each level for the share of players who make it`
        : EVERY_DEPOSIT[a.at];
    case 'stated_prizes':
      return 'Sum of the stated prizes';
    case 'deposit_wagering':
      return `The deposit is wagered ${String(a.times)}x before the bonus: its expected loss is taken off`;
  }
}

/** A total over deposit levels, with the deposit each level was priced at. */
const EVERY_DEPOSIT: Readonly<Record<DepositBasis, string>> = {
  avg_deposit: 'If the player makes every deposit, each at your average deposit',
  max_bonus: 'If the player makes every deposit, each for the full bonus',
  min_deposit: 'If the player makes every deposit, each at its minimum deposit',
  mixed:
    'If the player makes every deposit, each for the full bonus, or at its minimum deposit where no maximum bonus is stated',
  stated: 'If the player makes every deposit',
};

const REASON: Readonly<Record<NotCalculableReason, string>> = {
  missing_terms: 'terms not stated',
  odds_unknown: 'the odds are not published',
  completion_unknown: 'how many players finish is unknown',
  free_text: 'the reward is stated only as text',
  no_contribution: 'these games do not count towards wagering',
  not_priced: 'this kind of offer is not priced',
};

/** Missing terms in plain words (user test 6: "cashback, cashback basis" read badly). */
const MISSING: Readonly<Record<string, string>> = {
  cashback_percent: 'the cashback %',
  basis: 'what it is paid on (losses, stakes or deposits)',
  spins_count: 'the number of spins',
  spin_value: 'the value per spin',
  prize_pool: 'the prize pool',
  max_bonus: 'the maximum bonus',
  min_deposit: 'the minimum deposit',
  match_percent: 'the match %',
  reward_amount: 'the reward amount',
  reward_range: 'the reward range',
};

const missingWords = (field: string): string =>
  MISSING[field] ?? `the ${fieldLabel(field).toLowerCase()}`;

export function notCalculableText(e: Estimate & { readonly kind: 'not_calculable' }): string {
  const missing = e.missing ?? [];
  if (e.reason === 'missing_terms' && missing.length > 0) {
    const words = missing.map(missingWords);
    const list =
      words.length === 1
        ? (words[0] ?? '')
        : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
    return `Not calculable: ${list} ${words.length === 1 ? 'is' : 'are'} not stated`;
  }
  return `Not calculable: ${REASON[e.reason]}`;
}
