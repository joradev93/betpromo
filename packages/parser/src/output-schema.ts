/**
 * The JSON Schema the model's answer must follow (structured outputs). Structured outputs allow
 * at most 24 optional parameters, so the schema is a small envelope with every property
 * required. Each component answers the four logic questions (gate G10) as {value, evidence},
 * with "not_stated" when the page does not say; its value fields travel as one JSON object
 * written as text. The validation gate decodes the texts and the domain schema checks every value.
 */
import type { Vertical } from '@betpromo/domain';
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
  readonly raw_text: string;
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

export function outputJsonSchema(verticals: ReadonlySet<Vertical>): Json {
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
    vertical: { type: 'string', enum: VERTICALS.filter((v) => verticals.has(v)) },
    ...answers,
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
