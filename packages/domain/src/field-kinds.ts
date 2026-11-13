/**
 * Field kinds: the value shapes every promotion and component field is built from.
 *
 * CLAUDE.md rule 2: populate only what the source states. So every kind rejects filler
 * (null, "", [], {}) and nothing is coerced: a number that arrives as text ("35", "£100")
 * is an error, never converted. Absence is expressed by leaving the key out.
 */
import { z } from 'zod';

export const FIELD_KINDS = [
  'money',
  'percent',
  'multiplier',
  'odds',
  'count',
  'boolean',
  'text',
  'text_list',
  'currency',
  'url',
  'date',
  'recurrence',
  'payout_form',
  'wagering_applies_to',
  'cashback_basis',
  'contribution_map',
  'money_range',
  'deposit_tiers',
  'boost_ladder',
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

// z.number() in Zod 4 already rejects NaN and ±Infinity.
const money = z.number().min(0);
const percent = z.number().min(0);
const multiplier = z.number().min(0);
const odds = z.number().gt(1);
const count = z.int().min(0);

const text = z
  .string()
  .min(1)
  .refine((s) => s.trim() === s && s.length > 0, 'text must be non-empty and trimmed');

const textList = z
  .array(text)
  .min(1)
  .refine((xs) => new Set(xs).size === xs.length, 'list items must be unique');

const currency = z.string().regex(/^[A-Z]{3}$/, 'ISO 4217 code, e.g. GBP');

const url = z.string().refine((s) => {
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}, 'absolute http(s) URL');

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'not a real calendar date');

const contributionMap = z
  .record(text, z.number().min(0).max(100))
  .refine((m) => Object.keys(m).length > 0, 'contribution map must not be empty');

const moneyRange = z
  .strictObject({ min: money.exactOptional(), max: money.exactOptional() })
  .refine((r) => r.min !== undefined || r.max !== undefined, 'range needs min or max')
  .refine(
    (r) => r.min === undefined || r.max === undefined || r.min <= r.max,
    'range min must not exceed max',
  );

const depositTiers = z
  .array(
    z.strictObject({
      deposit_number: z.int().min(1),
      match_percent: percent.exactOptional(),
      max_bonus: money.exactOptional(),
    }),
  )
  .min(1);

const boostLadder = z
  .array(z.strictObject({ legs: z.int().min(1), boost_percent: percent }))
  .min(1);

const SCHEMAS = {
  money,
  percent,
  multiplier,
  odds,
  count,
  boolean: z.boolean(),
  text,
  text_list: textList,
  currency,
  url,
  date,
  recurrence: z.enum(['daily', 'weekly', 'monthly', 'one_time']),
  payout_form: z.enum(['cash', 'bonus', 'free_bet', 'free_spins', 'physical']),
  wagering_applies_to: z.enum(['bonus', 'deposit_and_bonus', 'winnings', 'none']),
  cashback_basis: z.enum(['net_loss', 'deposit', 'stake']),
  contribution_map: contributionMap,
  money_range: moneyRange,
  deposit_tiers: depositTiers,
  boost_ladder: boostLadder,
} as const satisfies Record<FieldKind, z.ZodType>;

export type FieldValue<K extends FieldKind> = z.infer<(typeof SCHEMAS)[K]>;

export function fieldSchema<K extends FieldKind>(kind: K): (typeof SCHEMAS)[K] {
  return SCHEMAS[kind];
}

/** One valid value per kind. Used by tests that exercise every field of every type. */
export const SAMPLE: { readonly [K in FieldKind]: FieldValue<K> } = {
  money: 100,
  percent: 50,
  multiplier: 35,
  odds: 1.5,
  count: 7,
  boolean: true,
  text: 'sample',
  text_list: ['slots', 'roulette'],
  currency: 'GBP',
  url: 'https://example.com/terms',
  date: '2026-12-24',
  recurrence: 'weekly',
  payout_form: 'free_bet',
  wagering_applies_to: 'bonus',
  cashback_basis: 'net_loss',
  contribution_map: { slots: 100, table_games: 10 },
  money_range: { min: 1, max: 500 },
  deposit_tiers: [
    { deposit_number: 1, match_percent: 100, max_bonus: 100 },
    { deposit_number: 2, match_percent: 50 },
  ],
  boost_ladder: [
    { legs: 4, boost_percent: 5 },
    { legs: 5, boost_percent: 10 },
  ],
};
