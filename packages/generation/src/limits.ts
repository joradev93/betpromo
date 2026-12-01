/**
 * The operator's generation limits (backlog design 2026-12-01, item 2): business limits for
 * drafts only. They are not compliance rules and never flag anything; a compliance rule is
 * stronger than a limit (repair.ts applies limits first, then repairs against the rules).
 */
import { fieldSchema } from '@betpromo/domain';
import { z } from 'zod';
import type { GenerationLimits } from './types.ts';

const positive = z.number().positive().finite();

/** The largest spin count a limit may name: the largest value its integer column stores. */
export const MAX_FREE_SPINS = 2_147_483_647;

export const generationLimitsSchema = z
  .strictObject({
    min_wagering: positive.exactOptional(),
    max_wagering: positive.exactOptional(),
    max_bonus: z
      .strictObject({ amount: positive, currency: fieldSchema('currency') })
      .exactOptional(),
    max_match_percent: positive.exactOptional(),
    // At most what the stored integer column holds.
    max_free_spins: z.int().positive().max(MAX_FREE_SPINS).exactOptional(),
  })
  .refine(
    (l) =>
      l.min_wagering === undefined ||
      l.max_wagering === undefined ||
      l.min_wagering <= l.max_wagering,
    {
      message: 'the lowest wagering must not be above the highest wagering',
      path: ['min_wagering'],
    },
  );

/** Validated limits, or a thrown error naming what is wrong. */
export function parseLimits(raw: unknown): GenerationLimits {
  return generationLimitsSchema.parse(raw) as GenerationLimits;
}

/** A limit a rule overrules: the rule wins when drafts are generated. */
export interface LimitConflict {
  readonly limit: 'min_wagering';
  readonly rule_id: string;
  /** The rule's maximum wagering. */
  readonly max: number;
}

/**
 * The active maximum-wagering rules whose maximum is below the lowest wagering: the rule wins, so
 * the settings form warns about each one. Any rule record shape is accepted; only active
 * MAX_WAGERING rules count.
 */
export function limitConflicts(
  limits: GenerationLimits,
  rules: readonly {
    readonly id: string;
    readonly template: string;
    readonly status: string;
    readonly value: unknown;
  }[],
): LimitConflict[] {
  const min = limits.min_wagering;
  if (min === undefined) return [];
  return rules.flatMap((r) => {
    if (r.template !== 'MAX_WAGERING' || r.status !== 'active') return [];
    const max = (r.value as { max?: unknown } | null)?.max;
    return typeof max === 'number' && max < min
      ? [{ limit: 'min_wagering' as const, rule_id: r.id, max }]
      : [];
  });
}
