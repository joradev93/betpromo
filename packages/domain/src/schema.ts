/**
 * Component schema (decision 26): one strict object per type, generated from the
 * field tables, combined into a discriminated union on `type`.
 *
 * - Strict: an unknown field, or a field that belongs to another type, is rejected.
 * - Every field except `type` and `vertical` is optional; an unstated field is absent.
 * - The vertical must fit the type's group (ratified 2026-11-13, S01 Q2).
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

/** A component of type T. Unstated fields are absent (never undefined, never null). */
export type TypedComponent<T extends PromotionType> = {
  readonly type: T;
  readonly vertical: Vertical;
} & { readonly [F in FieldsOf<T>]?: FieldValue<(typeof FIELD_KIND)[F]> };

export interface OtherComponent {
  readonly type: typeof OTHER_TYPE;
  readonly vertical: Vertical;
  readonly unclassified_wording: string;
}

export type Component = { [T in PromotionType]: TypedComponent<T> }[PromotionType] | OtherComponent;

function strictComponent(type: PromotionType) {
  const names = [...COMMON_COMPONENT_FIELD_NAMES, ...TYPE_FIELD_NAMES[type]];
  const shape: Record<string, z.ZodType> = {
    type: z.literal(type),
    vertical: z.enum(allowedVerticals(type) as [Vertical, ...Vertical[]]),
  };
  // exactOptional: the key may be absent, but never present with the value undefined.
  for (const name of names) shape[name] = fieldSchema(FIELD_KIND[name]).exactOptional();
  return z.strictObject(shape);
}

const otherComponent = z.strictObject({
  type: z.literal(OTHER_TYPE),
  vertical: z.enum(VERTICALS),
  unclassified_wording: fieldSchema('text'),
});

const variants = (Object.keys(TYPE_FIELD_NAMES) as PromotionType[]).map(strictComponent);

export const componentSchema = z.discriminatedUnion('type', [
  otherComponent,
  ...variants,
]) as unknown as z.ZodType<Component>;

/**
 * Promotion-level input (decision 26). Strict: `verticals` is not accepted as input,
 * because it is derived from the components.
 */
export const parsedPromotionInputSchema = z.strictObject({
  name: fieldSchema('text'),
  raw_text: fieldSchema('text'),
  components: z.array(componentSchema).min(1),
  terms_url: fieldSchema('url').exactOptional(),
  min_deposit: fieldSchema('money').exactOptional(),
  currency: fieldSchema('currency').exactOptional(),
  new_customers_only: fieldSchema('boolean').exactOptional(),
  country_restrictions: fieldSchema('text_list').exactOptional(),
});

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
