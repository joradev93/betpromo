/**
 * The one write path of chat (decision 32): a typed, structured patch. `applyPatch` is the only
 * function that changes a generated promotion. A patch sets or removes named value fields on the
 * promotion, on one component, or in one level of a component; it cannot reach the name, the terms text, the logic answers or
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

/**
 * The one text value a patch may write: eligible games, a short list of names (owner decision
 * 2026-12-02, after the third user test). The agent loop also checks that each name is the
 * operator's own words (`agent/own-words.ts`). Every other text field stays out of reach.
 */
export const GAMES_FIELD = 'eligible_games';
export const MAX_GAMES = 20;
export const MAX_GAME_NAME = 60;
const gamesSchema = z.array(z.string().trim().min(1).max(MAX_GAME_NAME)).min(1).max(MAX_GAMES);

export const PATCHABLE_COMPONENT_FIELDS: readonly string[] = [
  ...Object.entries(FIELD_KIND)
    .filter(([, kind]) => PATCHABLE_KINDS.has(kind))
    .map(([field]) => field),
  GAMES_FIELD,
];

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
/** The level of a component whose values are stated as levels (0 is the first). */
const level = z.int().min(0).exactOptional();

const opSchema = z
  .discriminatedUnion('op', [
    z.strictObject({ op: z.literal('set'), at, level, field: z.string(), value: z.unknown() }),
    z.strictObject({ op: z.literal('remove'), at, level, field: z.string() }),
  ])
  .superRefine((op, ctx) => {
    if (op.level !== undefined && op.at === 'promotion') {
      ctx.addIssue({
        code: 'custom',
        path: ['level'],
        message: 'a level belongs to a component, not to the promotion',
      });
      return;
    }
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
      const parsed = (op.field === GAMES_FIELD ? gamesSchema : fieldSchema(kind)).safeParse(
        op.value,
      );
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
  | {
      readonly op: 'set';
      readonly at: At;
      readonly level?: number;
      readonly field: string;
      readonly value: unknown;
    }
  | { readonly op: 'remove'; readonly at: At; readonly level?: number; readonly field: string };

export interface Patch {
  readonly ops: readonly PatchOp[];
}

/** Every field a patch touches, as "promotion.min_deposit", "0.spins_count" or "0.levels.1.match_percent". */
export function touched(patch: Patch): string[] {
  return patch.ops.map((op) =>
    op.level === undefined
      ? `${String(op.at)}.${op.field}`
      : `${String(op.at)}.levels.${String(op.level)}.${op.field}`,
  );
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
    if (op.level === undefined) {
      components[op.at] = applyOp(component, op);
      continue;
    }
    const levels = component['levels'];
    const target = Array.isArray(levels)
      ? (levels[op.level] as Record<string, unknown> | undefined)
      : undefined;
    if (target === undefined) {
      throw new Error(`component ${String(op.at + 1)} has no level ${String(op.level + 1)}`);
    }
    components[op.at] = {
      ...component,
      levels: (levels as Record<string, unknown>[]).map((l, i) =>
        i === op.level ? applyOp(target, op) : l,
      ),
    };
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
