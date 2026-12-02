/**
 * The one write path of chat (decision 32): a typed, structured patch. `applyPatch` is the only
 * function that changes a generated promotion. A patch sets or removes named value fields on the
 * promotion or on one component; it cannot reach the name, the terms text, the logic answers or
 * any free-text field, so no chat reply can ever become promotion content. The result is
 * re-rendered (its terms text follows its fields) and validated against the domain schema.
 */
import type { FieldKind, ParsedPromotion } from '@betpromo/domain';
import { FIELD_KIND, fieldSchema } from '@betpromo/domain';
import { z } from 'zod';
import type { Draft, DraftComponent, FinalizeOptions } from './render.ts';
import { finalize, toDraft } from './render.ts';
import type { At } from './types.ts';

/** Kinds a patch may write: numbers, yes/no and fixed choices. Never free text. */
const PATCHABLE_KINDS: ReadonlySet<FieldKind> = new Set<FieldKind>([
  'money',
  'percent',
  'multiplier',
  'odds',
  'count',
  'boolean',
  'recurrence',
  'wagering_applies_to',
  'cashback_basis',
]);

export const PATCHABLE_COMPONENT_FIELDS: readonly string[] = Object.entries(FIELD_KIND)
  .filter(([, kind]) => PATCHABLE_KINDS.has(kind))
  .map(([field]) => field);

/** The kind of each promotion-level field a patch may write. */
export const PROMOTION_FIELD_KIND = {
  min_deposit: 'money',
  currency: 'currency',
  new_customers_only: 'boolean',
  starts_on: 'date',
  ends_on: 'date',
} as const satisfies Record<string, FieldKind>;

export const PATCHABLE_PROMOTION_FIELDS: readonly string[] = Object.keys(PROMOTION_FIELD_KIND);

const kindAt = (at: At, field: string): FieldKind | undefined =>
  at === 'promotion'
    ? (PROMOTION_FIELD_KIND as Readonly<Record<string, FieldKind>>)[field]
    : PATCHABLE_COMPONENT_FIELDS.includes(field)
      ? (FIELD_KIND as Readonly<Record<string, FieldKind>>)[field]
      : undefined;

const at = z.union([z.literal('promotion'), z.int().min(0)]);

const opSchema = z
  .discriminatedUnion('op', [
    z.strictObject({ op: z.literal('set'), at, field: z.string(), value: z.unknown() }),
    z.strictObject({ op: z.literal('remove'), at, field: z.string() }),
  ])
  .superRefine((op, ctx) => {
    const kind = kindAt(op.at, op.field);
    if (kind === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['field'],
        message: `"${op.field}" cannot be changed by a patch ${op.at === 'promotion' ? 'on the promotion' : 'on a component'}`,
      });
      return;
    }
    if (op.op === 'set') {
      const parsed = fieldSchema(kind).safeParse(op.value);
      if (!parsed.success) {
        ctx.addIssue({
          code: 'custom',
          path: ['value'],
          message: `${op.field}: ${parsed.error.issues[0]?.message ?? 'invalid value'}`,
        });
      }
    }
  });

export const patchSchema = z.strictObject({ ops: z.array(opSchema).min(1) });

export type PatchOp =
  | { readonly op: 'set'; readonly at: At; readonly field: string; readonly value: unknown }
  | { readonly op: 'remove'; readonly at: At; readonly field: string };

export interface Patch {
  readonly ops: readonly PatchOp[];
}

/** Every field a patch touches, as "promotion.min_deposit" or "0.spins_count". */
export function touched(patch: Patch): string[] {
  return patch.ops.map((op) => `${String(op.at)}.${op.field}`);
}

function applyOp(target: Record<string, unknown>, op: PatchOp): Record<string, unknown> {
  if (op.op === 'set') return { ...target, [op.field]: op.value };
  return Object.fromEntries(Object.entries(target).filter(([k]) => k !== op.field));
}

/**
 * The promotion with the patch applied, its terms text rendered again from the patched fields.
 * Throws on a patch that is not well-formed, names a component that does not exist, or would
 * produce a promotion the domain schema rejects; the input is never modified. `options.remove`
 * keeps words a rule repair took out of the generated text out of the text rendered again.
 */
export function applyPatch(
  promotion: ParsedPromotion,
  patch: Patch,
  options: FinalizeOptions = {},
): ParsedPromotion {
  const parsed = patchSchema.parse(patch) as Patch;
  const draft = toDraft(promotion);
  let top: Record<string, unknown> = { ...draft };
  const components = draft.components.map((c) => ({ ...c }) as Record<string, unknown>);
  for (const op of parsed.ops) {
    if (op.at === 'promotion') {
      top = applyOp(top, op);
      continue;
    }
    const component = components[op.at];
    if (component === undefined) {
      throw new Error(`the promotion has no component ${String(op.at + 1)}`);
    }
    components[op.at] = applyOp(component, op);
  }
  return finalize(
    {
      ...top,
      name: draft.name,
      components: components as unknown as DraftComponent[],
    } as Draft,
    options,
  );
}
