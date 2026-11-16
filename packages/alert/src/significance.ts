/**
 * Which changes earn an alert (spec stage 16, "alert fatigue is still the real risk"; owner
 * decision D1, 2026-11-16). The policy is data — significance.json — and this module only loads,
 * validates and applies it. A wagering change alerts; a reworded headline does not.
 */
import type { FieldKind } from '@betpromo/domain';
import { FIELD_KIND, FIELD_KINDS, LOGIC_QUESTION_NAMES } from '@betpromo/domain';
import type { DiffItem, PROMOTION_FIELDS } from '@betpromo/identity';
import { z } from 'zod';
import policyFile from './significance.json' with { type: 'json' };

export type Verdict = 'alert' | 'quiet';

export interface SignificancePolicy {
  /** The presence changes, which always alert. Documentation the schema keeps honest. */
  readonly always: readonly DiffItem['kind'][];
  readonly kinds: Readonly<Record<FieldKind, Verdict>>;
  /** Exact field names (`levels`, `logic.*`); they win over `kinds`. */
  readonly fields: Readonly<Record<string, Verdict>>;
}

/** The kind of each promotion-level field (packages/domain/src/schema.ts). */
export const PROMOTION_FIELD_KIND: Readonly<Record<(typeof PROMOTION_FIELDS)[number], FieldKind>> =
  {
    name: 'text',
    terms_url: 'url',
    min_deposit: 'money',
    currency: 'currency',
    new_customers_only: 'boolean',
    country_restrictions: 'text_list',
    starts_on: 'date',
    ends_on: 'date',
  };

const PRESENCE = ['new', 'expired', 'component_added', 'component_removed'] as const;
const verdict = z.enum(['alert', 'quiet']);

/** Keys "fields" may name: every field, `levels`, `logic.*` and each logic question (review M5). */
const FIELD_KEYS: ReadonlySet<string> = new Set([
  ...Object.keys(FIELD_KIND),
  ...Object.keys(PROMOTION_FIELD_KIND),
  'levels',
  'logic.*',
  ...LOGIC_QUESTION_NAMES.map((q) => `logic.${q}`),
]);

const policySchema = z.strictObject({
  always: z
    .array(z.enum(PRESENCE))
    .refine(
      (xs) => xs.length === PRESENCE.length && PRESENCE.every((k) => xs.includes(k)),
      'always must list the four presence changes',
    ),
  kinds: z.strictObject(Object.fromEntries(FIELD_KINDS.map((k) => [k, verdict]))),
  fields: z.record(z.string(), verdict).superRefine((fields, ctx) => {
    for (const key of Object.keys(fields)) {
      if (!FIELD_KEYS.has(key)) {
        ctx.addIssue({ code: 'custom', message: `unknown field "${key}" in the policy's fields` });
      }
    }
  }),
});

export function parsePolicy(input: unknown): SignificancePolicy {
  return policySchema.parse(input) as unknown as SignificancePolicy;
}

export const DEFAULT_POLICY: SignificancePolicy = parsePolicy(policyFile);

/** The kind of a diffed field, or undefined for `levels` / `logic.*`, which have none. */
export function kindOf(field: string): FieldKind | undefined {
  return (
    (FIELD_KIND as Readonly<Record<string, FieldKind>>)[field] ??
    (PROMOTION_FIELD_KIND as Readonly<Record<string, FieldKind>>)[field]
  );
}

export function verdictFor(field: string, policy: SignificancePolicy = DEFAULT_POLICY): Verdict {
  // An exact field wins; a logic question falls back to logic.*.
  const exact =
    policy.fields[field] ?? (field.startsWith('logic.') ? policy.fields['logic.*'] : undefined);
  if (exact !== undefined) return exact;
  const kind = kindOf(field);
  if (kind === undefined) throw new Error(`unknown field "${field}"`);
  return policy.kinds[kind];
}

export function isSignificant(
  item: DiffItem,
  policy: SignificancePolicy = DEFAULT_POLICY,
): boolean {
  return item.kind === 'changed' ? verdictFor(item.field, policy) === 'alert' : true;
}
