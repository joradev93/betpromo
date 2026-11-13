/**
 * Component schema (decision 26): one strict object per type, generated from the
 * field tables, combined into a discriminated union on `type`.
 *
 * - Strict: an unknown field, or a field that belongs to another type, is rejected.
 * - Every field except `type` and `vertical` is optional; an unstated field is absent.
 * - The vertical must fit the type's group (ratified 2026-11-13, S01 Q2).
 * - `levels` (G2 §3.1, docs/taxonomy-changes.md): several levels of one reward inside one
 *   component. Each level is `condition` plus fields of the component's own type; a field set
 *   in a level must not also be set on the component.
 */
import { z } from 'zod';
import type { PromotionType, TypeGroup, Vertical } from './catalogue.ts';
import { OTHER_TYPE, TYPE_GROUPS, VERTICALS } from './catalogue.ts';
import type { FieldValue } from './field-kinds.ts';
import { fieldSchema } from './field-kinds.ts';
import type { CommonFieldName } from './fields.ts';
import { COMMON_COMPONENT_FIELD_NAMES, FIELD_KIND, TYPE_FIELD_NAMES } from './fields.ts';

/** Which verticals each type group may appear in. */
export const ALLOWED_VERTICALS: Readonly<Record<TypeGroup, readonly Vertical[]>> = {
  cross: VERTICALS,
  sports: ['sports', 'virtuals'],
  casino: ['casino'],
  live_casino: ['live_casino'],
  poker: ['poker'],
  bingo: ['bingo'],
};

function groupOf(type: PromotionType): TypeGroup {
  for (const [group, types] of Object.entries(TYPE_GROUPS)) {
    if ((types as readonly string[]).includes(type)) return group as TypeGroup;
  }
  throw new Error(`Type ${type} is in no group.`);
}

export function allowedVerticals(type: PromotionType): readonly Vertical[] {
  return ALLOWED_VERTICALS[groupOf(type)];
}

type FieldsOf<T extends PromotionType> = (typeof TYPE_FIELD_NAMES)[T][number] | CommonFieldName;

/** Fields that describe the component as a whole and so never appear inside a level. */
const NOT_IN_LEVELS = ['choice_group'] as const;
type LevelFieldsOf<T extends PromotionType> = Exclude<FieldsOf<T>, (typeof NOT_IN_LEVELS)[number]>;

/** One level of a tiered reward: the stated condition plus the values that apply at it. */
export type Level<T extends PromotionType> = { readonly condition: string } & {
  readonly [F in LevelFieldsOf<T>]?: FieldValue<(typeof FIELD_KIND)[F]>;
};

/** A component of type T. Unstated fields are absent (never undefined, never null). */
export type TypedComponent<T extends PromotionType> = {
  readonly type: T;
  readonly vertical: Vertical;
  readonly levels?: readonly Level<T>[];
} & { readonly [F in FieldsOf<T>]?: FieldValue<(typeof FIELD_KIND)[F]> };

export interface OtherComponent {
  readonly type: typeof OTHER_TYPE;
  readonly vertical: Vertical;
  readonly unclassified_wording: string;
  readonly choice_group?: string;
}

export type Component = { [T in PromotionType]: TypedComponent<T> }[PromotionType] | OtherComponent;

function levelSchema(fields: Readonly<Record<string, z.ZodType>>) {
  const shape: Record<string, z.ZodType> = { condition: fieldSchema('text') };
  for (const [name, schema] of Object.entries(fields)) {
    if (!(NOT_IN_LEVELS as readonly string[]).includes(name)) shape[name] = schema;
  }
  return z
    .strictObject(shape)
    .refine((level) => Object.keys(level).length > 1, 'a level needs a value besides condition');
}

/** Levels are alternatives of one reward: each has its own condition and sets the same fields. */
function checkLevelsAlike(levels: readonly Record<string, unknown>[], ctx: z.RefinementCtx): void {
  const keysOf = (level: Record<string, unknown>) => Object.keys(level).sort().join(',');
  const first = levels[0];
  const seen = new Set<unknown>();
  levels.forEach((level, i) => {
    if (seen.has(level['condition'])) {
      ctx.addIssue({
        code: 'custom',
        path: [i, 'condition'],
        message: `two levels have the condition "${String(level['condition'])}"`,
      });
    }
    seen.add(level['condition']);
    if (first !== undefined && keysOf(level) !== keysOf(first)) {
      ctx.addIssue({
        code: 'custom',
        path: [i],
        message: `level sets ${keysOf(level)}; every level must set ${keysOf(first)}`,
      });
    }
  });
}

function strictComponent(type: PromotionType) {
  const names = [...COMMON_COMPONENT_FIELD_NAMES, ...TYPE_FIELD_NAMES[type]];
  const fields: Record<string, z.ZodType> = {};
  // exactOptional: the key may be absent, but never present with the value undefined.
  for (const name of names) fields[name] = fieldSchema(FIELD_KIND[name]).exactOptional();
  return z.strictObject({
    type: z.literal(type),
    vertical: z.enum(allowedVerticals(type) as [Vertical, ...Vertical[]]),
    ...fields,
    levels: z.array(levelSchema(fields)).min(2).superRefine(checkLevelsAlike).exactOptional(),
  });
}

/** A field set in a level must not also be set on the component: that would be two values. */
/**
 * Cross-field checks run with `when: isRecord`, so they also run on input that failed the base
 * schema and every problem is reported in one pass. They therefore read unchecked input.
 */
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const runOnObjects = { when: (payload: { value: unknown }) => isRecord(payload.value) };

function checkLevelsAgainstComponent(component: unknown, ctx: z.RefinementCtx): void {
  if (!isRecord(component) || !Array.isArray(component['levels'])) return;
  component['levels'].forEach((level: unknown, i) => {
    if (!isRecord(level)) return;
    for (const field of Object.keys(level)) {
      if (field !== 'condition' && field in component) {
        ctx.addIssue({
          code: 'custom',
          path: ['levels', i, field],
          message: `${field} is set both on the component and in a level`,
        });
      }
    }
  });
}

const otherComponent = z.strictObject({
  type: z.literal(OTHER_TYPE),
  vertical: z.enum(VERTICALS),
  unclassified_wording: fieldSchema('text'),
  choice_group: fieldSchema(FIELD_KIND.choice_group).exactOptional(),
});

const variants = (Object.keys(TYPE_FIELD_NAMES) as PromotionType[]).map(strictComponent);

export const componentSchema = z
  .discriminatedUnion('type', [otherComponent, ...variants])
  .superRefine(checkLevelsAgainstComponent, runOnObjects) as unknown as z.ZodType<Component>;

/**
 * choice_group (G2 §2.3): components the customer chooses between share a label. Labels are
 * canonical, "A", "B", … in order of first appearance, and each one is used at least twice,
 * so the same offer always gets the same labels.
 */
/** Compares only valid dates; an invalid date is already reported by the base schema. */
function checkDateOrder(start: unknown, end: unknown, ctx: z.RefinementCtx): void {
  const date = fieldSchema('date');
  if (!date.safeParse(start).success || !date.safeParse(end).success) return;
  // YYYY-MM-DD strings sort in date order.
  if ((end as string) < (start as string)) {
    ctx.addIssue({
      code: 'custom',
      path: ['ends_on'],
      message: `ends_on ${String(end)} is before starts_on ${String(start)}`,
    });
  }
}

const MAX_CHOICE_GROUPS = 26;

function checkChoiceGroups(components: unknown, ctx: z.RefinementCtx): void {
  if (!Array.isArray(components)) return;
  const counts = new Map<string, number>();
  components.forEach((component: unknown, i) => {
    const label = isRecord(component) ? component['choice_group'] : undefined;
    // A missing or non-text label is not a choice; the base schema reports a wrong type.
    if (typeof label !== 'string') return;
    if (!counts.has(label)) {
      if (counts.size === MAX_CHOICE_GROUPS) {
        ctx.addIssue({
          code: 'custom',
          path: ['components', i, 'choice_group'],
          message: `choice_group "${label}": at most ${MAX_CHOICE_GROUPS} choice groups (A to Z)`,
        });
      }
      const expected = String.fromCharCode(65 + counts.size);
      if (counts.size < MAX_CHOICE_GROUPS && label !== expected) {
        ctx.addIssue({
          code: 'custom',
          path: ['components', i, 'choice_group'],
          message: `choice_group "${label}" should be "${expected}": labels run A, B, … in order`,
        });
      }
    }
    counts.set(label, (counts.get(label) ?? 0) + 1);
  });
  for (const [label, count] of counts) {
    if (count < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['components'],
        message: `choice_group "${label}" is used by one component; a choice needs two or more`,
      });
    }
  }
}

/**
 * Promotion-level input (decision 26). Strict: `verticals` is not accepted as input,
 * because it is derived from the components. `starts_on` / `ends_on` (G2 item D) are the
 * stated promotion period, date only.
 */
export const parsedPromotionInputSchema = z
  .strictObject({
    name: fieldSchema('text'),
    raw_text: fieldSchema('text'),
    components: z.array(componentSchema).min(1),
    terms_url: fieldSchema('url').exactOptional(),
    min_deposit: fieldSchema('money').exactOptional(),
    currency: fieldSchema('currency').exactOptional(),
    new_customers_only: fieldSchema('boolean').exactOptional(),
    country_restrictions: fieldSchema('text_list').exactOptional(),
    starts_on: fieldSchema('date').exactOptional(),
    ends_on: fieldSchema('date').exactOptional(),
  })
  .superRefine((promotion: unknown, ctx) => {
    if (!isRecord(promotion)) return;
    checkDateOrder(promotion['starts_on'], promotion['ends_on'], ctx);
    checkChoiceGroups(promotion['components'], ctx);
  }, runOnObjects);

type PromotionInput = z.infer<typeof parsedPromotionInputSchema>;

/** A parsed promotion: no id, no timestamps. `verticals` is derived, never stated. */
export type ParsedPromotion = PromotionInput & { readonly verticals: readonly Vertical[] };

/** The distinct component verticals, in VERTICALS order. */
export function deriveVerticals(components: readonly Component[]): Vertical[] {
  const present = new Set(components.map((c) => c.vertical));
  return VERTICALS.filter((v) => present.has(v));
}

/** Validates a promotion and adds its derived verticals. Throws ZodError on invalid input. */
export function parsePromotion(input: unknown): ParsedPromotion {
  const promotion = parsedPromotionInputSchema.parse(input);
  return { ...promotion, verticals: deriveVerticals(promotion.components) };
}
