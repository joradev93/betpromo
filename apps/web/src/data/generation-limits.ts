/**
 * The operator's generation limits (`generation_limits`, migration 0013; backlog design
 * 2026-12-01, item 2): business limits for the drafts the generator makes. They are not compliance
 * rules and never flag anything; a compliance rule is stronger than a limit. One row; a NULL
 * column is no limit. Validated with the generator's own schema on every read and write. Relative
 * imports only in this folder.
 */
import type { GenerationLimits, LimitConflict } from '@betpromo/generation';
import { limitConflicts, parseLimits } from '@betpromo/generation';
import type { ClientBase } from 'pg';
import { loadOwnPromotions } from './own.ts';
import { loadOwnRules } from './own-rules.ts';

interface Row {
  min_wagering: string | null;
  max_wagering: string | null;
  max_bonus_amount: string | null;
  max_bonus_currency: string | null;
  max_match_percent: string | null;
  max_free_spins: number | null;
}

const num = (v: string | number | null): number | undefined => (v === null ? undefined : Number(v));

function fromRow(row: Row | undefined): GenerationLimits {
  if (row === undefined) return {};
  const amount = num(row.max_bonus_amount);
  const raw: Record<string, unknown> = {
    min_wagering: num(row.min_wagering),
    max_wagering: num(row.max_wagering),
    max_bonus:
      amount === undefined || row.max_bonus_currency === null
        ? undefined
        : { amount, currency: row.max_bonus_currency },
    max_match_percent: num(row.max_match_percent),
    max_free_spins: num(row.max_free_spins),
  };
  return parseLimits(Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined)));
}

/** The saved limits; none at all when nothing was saved. */
export async function loadGenerationLimits(client: ClientBase): Promise<GenerationLimits> {
  const { rows } = await client.query<Row>(
    `SELECT min_wagering, max_wagering, max_bonus_amount, max_bonus_currency, max_match_percent,
            max_free_spins
       FROM generation_limits WHERE id = 'default'`,
  );
  return fromRow(rows[0]);
}

/**
 * Replaces the saved limits with `raw` (a limit left out is cleared). Throws, storing nothing, on
 * limits the generator's schema refuses (not above 0, a lowest wagering above the highest, a
 * currency that is not a three-letter code, a fractional spin count).
 */
export async function saveGenerationLimits(
  client: ClientBase,
  raw: unknown,
  now: Date,
): Promise<GenerationLimits> {
  const limits = parseLimits(raw);
  await client.query(
    `INSERT INTO generation_limits (id, min_wagering, max_wagering, max_bonus_amount,
       max_bonus_currency, max_match_percent, max_free_spins, updated_at)
     VALUES ('default', $1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET
       min_wagering = EXCLUDED.min_wagering,
       max_wagering = EXCLUDED.max_wagering,
       max_bonus_amount = EXCLUDED.max_bonus_amount,
       max_bonus_currency = EXCLUDED.max_bonus_currency,
       max_match_percent = EXCLUDED.max_match_percent,
       max_free_spins = EXCLUDED.max_free_spins,
       updated_at = EXCLUDED.updated_at`,
    [
      limits.min_wagering ?? null,
      limits.max_wagering ?? null,
      limits.max_bonus?.amount ?? null,
      limits.max_bonus?.currency ?? null,
      limits.max_match_percent ?? null,
      limits.max_free_spins ?? null,
      now,
    ],
  );
  return limits;
}

export interface GenerationLimitsView {
  readonly limits: GenerationLimits;
  /** Active own maximum-wagering rules below the lowest wagering: the rule wins, the form warns. */
  readonly conflicts: readonly LimitConflict[];
  /** The currency the operator's own promotions state most, offered for the bonus amount. */
  readonly currency?: string;
  /** The active own maximum-wagering rules, so the form can warn while the operator types. */
  readonly wageringRules: readonly { readonly id: string; readonly max: number }[];
}

/** What the settings form shows: the saved limits, their conflicts with own rules, a currency. */
export async function loadGenerationLimitsView(client: ClientBase): Promise<GenerationLimitsView> {
  const limits = await loadGenerationLimits(client);
  const { rules } = await loadOwnRules(client);
  // The currency most of the operator's own promotions state (ties: alphabetical).
  const currencies = (await loadOwnPromotions(client)).flatMap(({ promotion }) =>
    promotion.currency === undefined ? [] : [promotion.currency],
  );
  const timesStated = (c: string): number => currencies.filter((x) => x === c).length;
  const currency = [...new Set(currencies)].sort(
    (a, b) => timesStated(b) - timesStated(a) || (a < b ? -1 : 1),
  )[0];
  return {
    limits,
    conflicts: limitConflicts(limits, rules),
    ...(currency === undefined ? {} : { currency }),
    wageringRules: rules.flatMap((r) =>
      r.template === 'MAX_WAGERING' && r.status === 'active'
        ? [{ id: r.id, max: r.value.max }]
        : [],
    ),
  };
}
