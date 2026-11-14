/**
 * Components and promotions (decision 26) under logic classification (gate G10,
 * docs/logic-taxonomy.md).
 *
 * - A component has a vertical, its logic answers and value fields from one shared catalogue.
 *   There is no type: the comparison row is computed from the answers (rows.ts).
 * - Every stated answer carries evidence, an exact phrase of the promotion's raw_text
 *   (whitespace-normalised); an unstated answer is absent.
 * - Strict: an unknown field is rejected; an unstated field is absent (never undefined, never null).
 * - `levels` (G2 §3.1): several levels of one reward inside one component; each level is
 *   `condition` plus value fields, and a field set in a level is not also set on the component.
 * - `choice_group` (G2 §2.3) and the promotion period keep their ratified rules.
 */
import { z } from 'zod';
import type { Vertical } from './catalogue.ts';
import { VERTICALS } from './catalogue.ts';
import type { FieldValue } from './field-kinds.ts';
import { fieldSchema } from './field-kinds.ts';
import type { ComponentFieldName } from './fields.ts';
import { COMPONENT_FIELD_NAMES, FIELD_KIND } from './fields.ts';
import type { LogicAnswers, LogicQuestion } from './logic.ts';
import { LOGIC_QUESTIONS, LOGIC_QUESTION_NAMES } from './logic.ts';

/** Fields that describe the component as a whole and so never appear inside a level. */
const NOT_IN_LEVELS = ['choice_group'] as const;

export function levelSchema(fields: Readonly<Record<string, z.ZodType>>) {
  const shape: Record<string, z.ZodType> = { condition: fieldSchema('text') };
  for (const [name, schema] of Object.entries(fields)) {
    if (!(NOT_IN_LEVELS as readonly string[]).includes(name)) shape[name] = schema;
  }
  return z
    .strictObject(shape)
    .refine((level) => Object.keys(level).length > 1, 'a level needs a value besides condition');
}

/** Levels are alternatives of one reward: each has its own condition and sets the same fields. */
export function checkLevelsAlike(
  levels: readonly Record<string, unknown>[],
  ctx: z.RefinementCtx,
): void {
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

/**
 * Cross-field checks run with `when: isRecord`, so they also run on input that failed the base
 * schema and every problem is reported in one pass. They therefore read unchecked input.
 */
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
export const runOnObjects = { when: (payload: { value: unknown }) => isRecord(payload.value) };

export function checkLevelsAgainstComponent(component: unknown, ctx: z.RefinementCtx): void {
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

/**
 * choice_group (G2 §2.3): components the customer chooses between share a label. Labels are
 * canonical, "A", "B", … in order of first appearance, and each one is used at least twice,
 * so the same offer always gets the same labels.
 */
/** Compares only valid dates; an invalid date is already reported by the base schema. */
export function checkDateOrder(start: unknown, end: unknown, ctx: z.RefinementCtx): void {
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

export function checkChoiceGroups(components: unknown, ctx: z.RefinementCtx): void {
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

/** The distinct component verticals, in VERTICALS order. */
export function deriveVerticals(
  components: readonly { readonly vertical: Vertical }[],
): Vertical[] {
  const present = new Set(components.map((c) => c.vertical));
  return VERTICALS.filter((v) => present.has(v));
}

export type Level = { readonly condition: string } & {
  readonly [F in Exclude<ComponentFieldName, 'choice_group'>]?: FieldValue<(typeof FIELD_KIND)[F]>;
};

export type Component = {
  readonly vertical: Vertical;
  readonly logic: LogicAnswers;
  readonly levels?: readonly Level[];
} & { readonly [F in ComponentFieldName]?: FieldValue<(typeof FIELD_KIND)[F]> };

const answerSchema = (q: LogicQuestion) =>
  z.strictObject({
    value: z.enum(LOGIC_QUESTIONS[q] as unknown as [string, ...string[]]),
    evidence: fieldSchema('text'),
  });

const logicSchema = z.strictObject(
  Object.fromEntries(LOGIC_QUESTION_NAMES.map((q) => [q, answerSchema(q).exactOptional()])),
);

const valueFields: Record<string, z.ZodType> = Object.fromEntries(
  COMPONENT_FIELD_NAMES.map((f) => [f, fieldSchema(FIELD_KIND[f]).exactOptional()]),
);

export const componentSchema = z
  .strictObject({
    vertical: z.enum(VERTICALS),
    logic: logicSchema,
    ...valueFields,
    levels: z.array(levelSchema(valueFields)).min(2).superRefine(checkLevelsAlike).exactOptional(),
  })
  .superRefine(checkLevelsAgainstComponent, runOnObjects);

/** Whitespace-normalised, so evidence may cross line breaks of raw_text. */
const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * A line compared by its words only: markers ("# ", "- "), quotes and punctuation removed,
 * lowercased. "# Acca Boost!" and "«Acca Boost»" are the name line "Acca Boost".
 */
const lineKey = (text: string): string =>
  text
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();

/**
 * Every stated answer's evidence is a phrase of this promotion's raw_text outside the lines that
 * repeat its name (compared by words: markers, quotes and punctuation ignored), and it is more than
 * words of the name: a description that only repeats the name states no logic. Names are never
 * evidence (gate G10, rule 2.2).
 */
function checkEvidence(promotion: Record<string, unknown>, ctx: z.RefinementCtx): void {
  const raw = promotion['raw_text'];
  const name = promotion['name'];
  const components = promotion['components'];
  if (typeof raw !== 'string' || !Array.isArray(components)) return;
  const nameKey = typeof name === 'string' ? lineKey(name) : undefined;
  const text = normalise(
    raw
      .split('\n')
      .filter((line) => lineKey(line) !== nameKey)
      .join('\n'),
  );
  components.forEach((component: unknown, i) => {
    if (!isRecord(component) || !isRecord(component['logic'])) return;
    for (const [q, answer] of Object.entries(component['logic'])) {
      if (!isRecord(answer) || typeof answer['evidence'] !== 'string') continue;
      const evidence = normalise(answer['evidence']);
      if (evidence === '') continue;
      const path = ['components', i, 'logic', q, 'evidence'];
      if (!text.includes(evidence)) {
        ctx.addIssue({
          code: 'custom',
          path,
          message: `evidence "${evidence}" is not in this promotion's description (its raw_text without the name; names are never evidence)`,
        });
      } else if (nameKey !== undefined && ` ${nameKey} `.includes(` ${lineKey(evidence)} `)) {
        ctx.addIssue({
          code: 'custom',
          path,
          message: `evidence "${evidence}" is only words of the name; quote the words of the description that state the answer (names are never evidence)`,
        });
      }
    }
  });
}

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
    checkEvidence(promotion, ctx);
  }, runOnObjects);

type PromotionInput = Omit<z.infer<typeof parsedPromotionInputSchema>, 'components'> & {
  readonly components: readonly Component[];
};

/** A parsed promotion: no id, no timestamps. `verticals` is derived, never stated. */
export type ParsedPromotion = PromotionInput & { readonly verticals: readonly Vertical[] };

/** Validates a promotion and adds its derived verticals. Throws ZodError on invalid input. */
export function parsePromotion(input: unknown): ParsedPromotion {
  // The generated schema has string-keyed shapes; the declared types carry the field kinds.
  const promotion = parsedPromotionInputSchema.parse(input) as unknown as PromotionInput;
  return { ...promotion, verticals: deriveVerticals(promotion.components) };
}
