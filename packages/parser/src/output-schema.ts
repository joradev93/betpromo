/**
 * The JSON Schema the model's answer must follow (structured outputs). Structured outputs allow
 * at most 24 optional parameters, so the schema is a small envelope with every property
 * required. Each component answers the four logic questions (gate G10) as {value, evidence},
 * with "not_stated" when the page does not say; its value fields travel as one JSON object
 * written as text. The promotion's wording is not copied: raw_lines gives its line ranges on the
 * numbered page and code builds raw_text (design 2026-11-15). The validation gate decodes the
 * texts and the domain schema checks every value.
 */
import { LOGIC_QUESTIONS, LOGIC_QUESTION_NAMES, VERTICALS } from '@betpromo/domain';

type Json = Record<string, unknown>;

/** The answer to a question the page does not state; the gate leaves it out. */
export const NOT_STATED = 'not_stated';

/** One logic answer as the model returns it. */
export interface ModelAnswer {
  readonly value: string;
  readonly evidence: string;
}

/** A promotion as the model returns it, before the validation gate. */
export interface ModelPromotion {
  readonly name: string;
  /** Where the promotion's wording is on the numbered page; code copies it as raw_text. */
  readonly raw_lines: readonly { readonly from: number; readonly to: number }[];
  /** JSON object text with the promotion-level fields the page states; "{}" when none. */
  readonly promotion_fields: string;
  readonly components: readonly ({
    readonly vertical: string;
    /** JSON object text with the component's stated value fields; "{}" when none. */
    readonly fields: string;
  } & Record<(typeof LOGIC_QUESTION_NAMES)[number], ModelAnswer>)[];
}

/** Every property required, nothing else allowed. */
const object = (properties: Json): Json => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

/**
 * Every vertical is offered, not only the operator's: a component outside the operator's products
 * must be labelled honestly so the gate can drop it (CLAUDE.md rule 8). Restricting the enum would
 * push the model to relabel it as an active vertical or `multi`, and it would leak through.
 */
export function outputJsonSchema(): Json {
  const answers = Object.fromEntries(
    LOGIC_QUESTION_NAMES.map((q) => [
      q,
      object({
        value: { type: 'string', enum: [...LOGIC_QUESTIONS[q], NOT_STATED] },
        evidence: { type: 'string' },
      }),
    ]),
  );
  const component = object({
    vertical: { type: 'string', enum: [...VERTICALS] },
    ...answers,
    fields: { type: 'string' },
  });
  const promotion = object({
    name: { type: 'string' },
    raw_lines: {
      type: 'array',
      items: object({ from: { type: 'integer' }, to: { type: 'integer' } }),
    },
    promotion_fields: { type: 'string' },
    components: { type: 'array', items: component },
  });
  return object({ promotions: { type: 'array', items: promotion } });
}
