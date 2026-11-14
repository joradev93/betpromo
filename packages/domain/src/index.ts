// Schemas, the 43 promotion types, and the single models module.
export { MODELS, PARSER_MODEL, PRICES, costUsd } from './models.ts';
export type { ModelId, ModelKey, Price, TokenUsage } from './models.ts';

export {
  OTHER_TYPE,
  PRODUCTS,
  PROMOTION_TYPES,
  TYPE_GROUPS,
  VERTICALS,
  activeTypes,
} from './catalogue.ts';
export type { ComponentType, Product, PromotionType, TypeGroup, Vertical } from './catalogue.ts';

export { FIELD_KINDS, SAMPLE, fieldSchema } from './field-kinds.ts';
export type { FieldKind, FieldValue } from './field-kinds.ts';

export {
  COMMON_COMPONENT_FIELDS,
  COMMON_COMPONENT_FIELD_NAMES,
  FIELD_KIND,
  TYPE_FIELDS,
  TYPE_FIELD_NAMES,
} from './fields.ts';
export type { CommonFieldName, FieldName } from './fields.ts';

export {
  ALLOWED_VERTICALS,
  allowedVerticals,
  componentSchema,
  deriveVerticals,
  parsePromotion,
  parsedPromotionInputSchema,
} from './schema.ts';
export type {
  Component,
  Level,
  OtherComponent,
  ParsedPromotion,
  TypedComponent,
} from './schema.ts';

export type { PromotionRecord } from './record.ts';
