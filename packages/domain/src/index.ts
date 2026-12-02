// Schemas, the logic classification (gate G10), and the single models module.
export { CHAT_MODEL, MODELS, PARSER_MODEL, PRICES, SCAN_PARSER_MODEL, costUsd } from './models.ts';
export type { ModelId, ModelKey, Price, TokenUsage } from './models.ts';

export { MVP_PRODUCTS, PRODUCTS, VERTICALS, activeVerticals } from './catalogue.ts';
export type { Product, Vertical } from './catalogue.ts';

export { FIELD_KINDS, SAMPLE, fieldSchema } from './field-kinds.ts';
export type { FieldKind, FieldValue } from './field-kinds.ts';

export { COMPONENT_FIELD_NAMES, FIELD_KIND } from './fields.ts';
export type { ComponentFieldName, FieldName } from './fields.ts';

export { LOGIC_QUESTIONS, LOGIC_QUESTION_NAMES } from './logic.ts';
export type { Answer, LogicAnswers, LogicQuestion, LogicValue } from './logic.ts';
export { ROWS, ROW_NAMES, rowOf } from './rows.ts';
export type { RowId, RowRule, RuleRowId } from './rows.ts';

export {
  componentSchema,
  deriveVerticals,
  parsePromotion,
  parsedPromotionInputSchema,
} from './schema.ts';
export type { Component, Level, ParsedPromotion } from './schema.ts';

export { listedPromotionSchema, parseListed } from './listed.ts';
export type { ListedPromotion } from './listed.ts';

export type { Anchor, AnchorKind, PromotionRecord, PromotionStatus } from './record.ts';
