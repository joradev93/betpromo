/**
 * Words for the email: field labels, vertical labels, value text by field kind, and the em-dash
 * captions of a side that is not stated (design brief §7a; owner decision D8). Deterministic: no
 * locale or time-zone dependent formatting.
 */
import type { Vertical } from '@betpromo/domain';
import { ROW_NAMES } from '@betpromo/domain';
import type { ChangeLine, Pill } from './changes.ts';
import { kindOf } from './significance.ts';

const words = (s: string): string => s.replace(/_/g, ' ');
const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Human names for the fields an operator meets most (owner, 2026-11-16). A field not listed here
 * falls back to its name in words, so a new field is never unlabelled.
 */
export const FIELD_LABEL: Readonly<Record<string, string>> = {
  // Promotion level
  name: 'Name',
  terms_url: 'Terms link',
  min_deposit: 'Minimum deposit',
  currency: 'Currency',
  new_customers_only: 'New customers only',
  country_restrictions: 'Country restrictions',
  starts_on: 'Start date',
  ends_on: 'End date',
  // Logic answers
  'logic.attaches_to': 'Qualifying activity',
  'logic.earned_when': 'Earning condition',
  'logic.effect': 'Benefit',
  'logic.reward_form': 'Reward form',
  // Components
  wagering_requirement: 'Wagering requirement',
  deposit_wagering_requirement: 'Deposit wagering before the bonus',
  wagering_applies_to: 'Wagering applies to',
  game_contribution: 'Game contribution',
  is_wager_free: 'Wager-free',
  max_win: 'Maximum win',
  min_odds: 'Minimum odds',
  min_odds_per_leg: 'Minimum odds per leg',
  min_legs: 'Minimum legs',
  min_selections: 'Minimum selections',
  min_stake: 'Minimum stake',
  max_stake: 'Maximum stake',
  max_stake_covered: 'Maximum stake covered',
  max_bonus: 'Maximum bonus',
  max_amount: 'Maximum amount',
  max_payout: 'Maximum payout',
  max_refund: 'Maximum refund',
  max_referrals: 'Maximum referrals',
  expiry_days: 'Days to use it',
  refund_expiry_days: 'Days to use the refund',
  duration_days: 'Duration in days',
  eligible_sports: 'Eligible sports',
  eligible_games: 'Eligible games',
  recurrence: 'Repeats',
  recurrence_day: 'Day it repeats',
  match_percent: 'Deposit match',
  cashback_percent: 'Cashback',
  boost_percent: 'Boost',
  rakeback_percent: 'Rakeback',
  discount_percent: 'Discount',
  jackpot_share: 'Jackpot share',
  reward_amount: 'Reward amount',
  reward_value: 'Reward value',
  reward_range: 'Reward range',
  bonus_value: 'Bonus value',
  free_bet_amount: 'Free bet amount',
  spin_value: 'Value per spin',
  spins_count: 'Free spins',
  spins_per_day: 'Free spins per day',
  token_count: 'Tokens',
  qualifying_stake: 'Qualifying stake',
  prize_pool: 'Prize pool',
  places_paid: 'Places paid',
  winners_count: 'Winners',
  entry_cost: 'Entry cost',
  keep_winnings_cap: 'Winnings cap',
  boosted_odds: 'Boosted odds',
  original_odds: 'Original odds',
  legs_lost_covered: 'Lost legs covered',
  basis: 'Cashback basis',
  deposits_covered: 'Deposits covered',
  boost_ladder: 'Boost by legs',
  levels: 'Levels',
  settlement_period: 'Settled',
  payout_frequency: 'Paid out',
  qualifying_period: 'Qualifying period',
  deposit_required: 'Deposit required',
  choice_group: 'Choice group',
};

export function fieldLabel(field: string): string {
  return (
    FIELD_LABEL[field] ??
    capitalise(words(field.startsWith('logic.') ? field.slice('logic.'.length) : field))
  );
}

const VERTICAL_LABEL: Readonly<Record<Vertical, string>> = {
  sports: 'Sports',
  casino: 'Casino',
  live_casino: 'Live casino',
  poker: 'Poker',
  bingo: 'Bingo',
  virtuals: 'Virtuals',
  multi: 'Multi-product',
};

export const verticalLabel = (v: Vertical): string => VERTICAL_LABEL[v];

/** The vertical's label is always written: colour is never the only carrier (brief §5). */
export const pillText = (p: Pill): string => `${verticalLabel(p.vertical)} · ${ROW_NAMES[p.row]}`;

/** 1234567.5 → "1,234,567.5". */
function grouped(n: number): string {
  const [whole = '', fraction] = String(n).split('.');
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction === undefined ? withCommas : `${withCommas}.${fraction}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-31" → "31 Dec 2026", read as written (no time zone involved). */
function dateText(iso: string): string {
  const [y, m, d] = iso.split('-');
  const month = MONTHS[Number(m) - 1];
  if (y === undefined || d === undefined || month === undefined) return iso;
  return `${String(Number(d))} ${month} ${y}`;
}

/** At least two decimals, never fewer than stated: 1.5 → "1.50", 1.505 → "1.505" (no rounding). */
function oddsText(n: number): string {
  const [whole = '', fraction = ''] = String(n).split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}

const money = (n: number, currency?: string): string =>
  currency === undefined ? grouped(n) : `${grouped(n)} ${currency}`;

const isObject = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** "deposit match 100%, maximum bonus 100 AMD": each field by its human name and its own kind. */
function fieldsText(fields: Readonly<Record<string, unknown>>, currency?: string): string {
  return Object.entries(fields)
    .map(([k, v]) => `${fieldLabel(k).toLowerCase()} ${valueText(k, v, currency)}`)
    .join(', ');
}

/** Any other structured value in human words; never "[object Object]" (Review Focus 4). */
function structured(value: unknown, currency?: string): string {
  if (Array.isArray(value)) return value.map((v) => structured(v, currency)).join('; ');
  if (isObject(value)) return fieldsText(value, currency);
  return String(value);
}

/** "label: the rest", or the label alone when nothing else is stated. */
const labelled = (label: string, rest: string): string =>
  rest === '' ? label : `${label}: ${rest}`;

function without(o: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
}

export function valueText(field: string, value: unknown, currency?: string): string {
  if (field.startsWith('logic.')) return words(String(value));
  const kind = kindOf(field);
  switch (kind) {
    case 'multiplier':
      return `${String(value)}x`;
    case 'percent':
      return `${String(value)}%`;
    case 'money':
      return typeof value === 'number' ? money(value, currency) : String(value);
    case 'odds':
      return typeof value === 'number' ? oddsText(value) : String(value);
    case 'count':
      // A number of days says so: "7 days", never a bare "7" (third user test, 2026-12-02).
      if (field.endsWith('_days') && typeof value === 'number') {
        return `${String(value)} ${value === 1 ? 'day' : 'days'}`;
      }
      return String(value);
    case 'boolean':
      return value === true ? 'Yes' : value === false ? 'No' : String(value);
    case 'date':
      return dateText(String(value));
    case 'recurrence':
    case 'payout_form':
    case 'wagering_applies_to':
    case 'cashback_basis':
      return words(String(value));
    case 'text_list':
      return Array.isArray(value) ? value.map(String).join(', ') : String(value);
    case 'contribution_map':
      return Object.entries(value as Record<string, number>)
        .map(([game, share]) => `${game} ${String(share)}%`)
        .join(', ');
    case 'boost_ladder':
      return (value as readonly { legs: number; boost_percent: number }[])
        .map((step) => `${String(step.legs)} legs: ${String(step.boost_percent)}%`)
        .join('; ');
    case 'deposit_tiers':
      return (value as readonly Record<string, unknown>[])
        .map((tier) =>
          labelled(
            `deposit ${String(tier['deposit_number'])}`,
            fieldsText(without(tier, 'deposit_number'), currency),
          ),
        )
        .join('; ');
    case 'money_range': {
      const { min, max } = value as { min?: number; max?: number };
      if (min !== undefined && max !== undefined) {
        return `${grouped(min)} – ${money(max, currency)}`;
      }
      if (max !== undefined) return `up to ${money(max, currency)}`;
      return `from ${money(min as number, currency)}`;
    }
    case 'text':
    case 'currency':
    case 'url':
      return String(value);
    default:
      if (field === 'levels' && Array.isArray(value)) {
        return value
          .map((level: unknown) =>
            isObject(level)
              ? labelled(
                  String(level['condition']),
                  fieldsText(without(level, 'condition'), currency),
                )
              : String(level),
          )
          .join('; ');
      }
      return structured(value, currency);
  }
}

export interface SideText {
  readonly text: string;
  readonly caption?: string;
}

/** A side the page does not state is an em-dash with its reason (D8); never a zero. */
export function sideText(
  line: Extract<ChangeLine, { kind: 'field' }>,
  side: 'from' | 'to',
  currency?: string,
): SideText {
  if (line[side] === undefined) {
    return { text: '—', caption: side === 'from' ? 'not stated before' : 'no longer stated' };
  }
  return { text: valueText(line.field, line[side], currency) };
}

/** "2026-11-16T02:00:00.000Z" → "16 Nov 2026, 02:00 UTC". */
export function scanTimeText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`not a timestamp: ${iso}`);
  const pad = (n: number): string => String(n).padStart(2, '0');
  const day = `${String(d.getUTCDate())} ${MONTHS[d.getUTCMonth()] ?? ''} ${String(d.getUTCFullYear())}`;
  return `${day}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}
