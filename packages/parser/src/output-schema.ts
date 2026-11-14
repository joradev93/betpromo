/**
 * The JSON Schema the model's answer must follow (structured outputs). Structured outputs allow
 * at most 24 optional parameters, so the schema is a small envelope with every property
 * required: the type and vertical are enums, and each promotion's and component's stated fields
 * travel as one JSON object written as text. The validation gate decodes those texts and the
 * domain Zod schema checks every value (S03 design 6).
 */
import type { ComponentType, FieldName, PromotionType } from '@betpromo/domain';
import {
  COMMON_COMPONENT_FIELD_NAMES,
  OTHER_TYPE,
  TYPE_FIELD_NAMES,
  VERTICALS,
} from '@betpromo/domain';

type Json = Record<string, unknown>;

/** A promotion as the model returns it, before the validation gate. */
export interface ModelPromotion {
  readonly name: string;
  readonly raw_text: string;
  /** JSON object text with the promotion-level fields the page states; "{}" when none. */
  readonly promotion_fields: string;
  readonly components: readonly {
    readonly type: string;
    readonly vertical: string;
    /** JSON object text with the component's stated fields; "{}" when none. */
    readonly fields: string;
  }[];
}

/** Every property required, nothing else allowed. */
const object = (properties: Json): Json => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

/** Common fields first, then the type's own, each once, in a stable order. */
export function fieldsOf(type: PromotionType): FieldName[] {
  const own = [...TYPE_FIELD_NAMES[type]].sort();
  return [...new Set<FieldName>([...COMMON_COMPONENT_FIELD_NAMES, ...own])];
}

export function outputJsonSchema(types: ReadonlySet<ComponentType>): Json {
  const typeEnum: string[] = [...types].filter((t) => t !== OTHER_TYPE).sort();
  if (types.has(OTHER_TYPE)) typeEnum.push(OTHER_TYPE);
  const component = object({
    type: { type: 'string', enum: typeEnum },
    vertical: { type: 'string', enum: [...VERTICALS] },
    fields: { type: 'string' },
  });
  const promotion = object({
    name: { type: 'string' },
    raw_text: { type: 'string' },
    promotion_fields: { type: 'string' },
    components: { type: 'array', items: component },
  });
  return object({ promotions: { type: 'array', items: promotion } });
}
