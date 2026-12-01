/**
 * The rule record (docs/compliance-rules.md, "Rule record format"; docs/03-compliance-rules.html,
 * "The rule record"). Rules are data: a check is written once as a template, and each rule
 * supplies the template's values plus its citation. Adding a jurisdiction is values and
 * citations, never code (decisions 28, 29).
 */
import {
  COMPONENT_FIELD_NAMES,
  LOGIC_QUESTION_NAMES,
  VERTICALS,
  fieldSchema,
  parsedPromotionInputSchema,
} from '@betpromo/domain';
import { z } from 'zod';

export const TEMPLATES = [
  'MAX_WAGERING',
  'SINGLE_PRODUCT',
  'REQUIRED_FIELD',
  'PROHIBITED_PHRASE',
  'CONDITIONAL_FIELD',
  'TERMS_REACHABLE',
  'COPY_JUDGEMENT',
  'TERMS_JUDGEMENT',
  'PLATFORM_BEHAVIOUR',
] as const;
export type Template = (typeof TEMPLATES)[number];

/** Mechanical: structured fields, no model. Judgement: a model, handed one rule. */
export type Kind = 'mechanical' | 'judgement' | 'not_observable';

const KIND_BY_TEMPLATE: Readonly<Record<Template, Kind>> = {
  MAX_WAGERING: 'mechanical',
  SINGLE_PRODUCT: 'mechanical',
  REQUIRED_FIELD: 'mechanical',
  PROHIBITED_PHRASE: 'mechanical',
  CONDITIONAL_FIELD: 'mechanical',
  TERMS_REACHABLE: 'mechanical',
  COPY_JUDGEMENT: 'judgement',
  TERMS_JUDGEMENT: 'judgement',
  PLATFORM_BEHAVIOUR: 'not_observable',
};

export function kindOf(template: Template): Kind {
  return KIND_BY_TEMPLATE[template];
}

/** Promotion-level field names, read from the S03 contract so they cannot drift. */
export const PROMOTION_FIELD_NAMES: readonly string[] = Object.keys(
  parsedPromotionInputSchema.shape,
).filter((k) => k !== 'components');

const isKnownField = (name: string): boolean => {
  if (name.startsWith('logic.')) {
    return (LOGIC_QUESTION_NAMES as readonly string[]).includes(name.slice('logic.'.length));
  }
  return (
    PROMOTION_FIELD_NAMES.includes(name) ||
    (COMPONENT_FIELD_NAMES as readonly string[]).includes(name)
  );
};

/** A promotion field, a component field, or `logic.<question>`. */
const fieldName = z.string().refine(isKnownField, {
  error: (issue) => `unknown field "${String(issue.input)}"`,
});

const text = fieldSchema('text');
const date = fieldSchema('date');
const ruleId = z.string().regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/, 'rule id like ACME-INT-001');

/** A letter, digit or underscore in any script: what `\\b` means once it is Unicode-aware. */
const WORD = '[\\p{L}\\p{N}_]';
const UNICODE_BOUNDARY = `(?:(?<=${WORD})(?!${WORD})|(?<!${WORD})(?=${WORD}))`;

/**
 * A rule pattern as a case-insensitive Unicode regular expression. JavaScript's `\\b` is ASCII-only
 * even with the `u` flag, so `\\bбесплатно\\b` could never match; it is rewritten to a boundary
 * between letters or digits of any script.
 */
export function compilePattern(source: string): RegExp {
  return new RegExp(source.replace(/(?<!\\)\\b/g, UNICODE_BOUNDARY), 'iu');
}

const pattern = z
  .string()
  .min(1)
  .refine(
    (p) => {
      try {
        compilePattern(p);
        return true;
      } catch {
        return false;
      }
    },
    { error: (issue) => `invalid regular expression "${String(issue.input)}"` },
  );

const leaf = z.union([
  z.strictObject({ field: fieldName, present: z.literal(true) }),
  z.strictObject({ field: fieldName, equals: z.union([z.string(), z.number(), z.boolean()]) }),
]);

/**
 * True when every leaf holds: promotion fields on the promotion, component fields and logic
 * answers on one and the same component.
 */
const condition = z.strictObject({ all: z.array(leaf).min(1) });
export type Condition = z.infer<typeof condition>;

const VALUES = {
  MAX_WAGERING: z.strictObject({
    max: z.number().positive(),
    /** The basis the limit is stated against (`wagering_applies_to`), when the rule names one. */
    basis: z.enum(['bonus', 'deposit_and_bonus', 'winnings']).exactOptional(),
    /** Per component or per whole offer. Absent: unresolved, both readings are evaluated. */
    scope: z.enum(['component', 'offer']).exactOptional(),
  }),
  SINGLE_PRODUCT: z.strictObject({ max_categories: z.int().min(1) }),
  /** Each inner list is one requirement; any one of its fields satisfies it. */
  REQUIRED_FIELD: z.strictObject({ required: z.array(z.array(fieldName).min(1)).min(1) }),
  PROHIBITED_PHRASE: z.strictObject({
    /** Case-insensitive, Unicode regular expressions matched against raw_text. */
    patterns: z.array(pattern).min(1),
    when_any: z.array(condition).min(1).exactOptional(),
    unless_any: z.array(condition).min(1).exactOptional(),
  }),
  CONDITIONAL_FIELD: z.strictObject({ if: fieldName, then: z.array(fieldName).min(1) }),
  TERMS_REACHABLE: z.strictObject({ public_required: z.boolean().exactOptional() }),
  COPY_JUDGEMENT: z.strictObject({ only_if_breach: ruleId.exactOptional() }),
  TERMS_JUDGEMENT: z.strictObject({ only_if_breach: ruleId.exactOptional() }),
  PLATFORM_BEHAVIOUR: z.strictObject({}),
} as const satisfies Record<Template, z.ZodType>;

const base = {
  id: ruleId,
  jurisdiction: text,
  /** Plain language: what the rule is checked against. */
  applies_to: text,
  verticals: z.union([z.literal('all'), z.array(z.enum(VERTICALS)).min(1)]),
  severity: z.enum(['hard', 'soft']),
  /** The rule in plain language. */
  text,
  /**
   * Citation: the document and section, and a link to it. Required for every regulatory rule; an
   * operator's own rule may have neither (owner decision 2026-12-01, "Own rules without a policy
   * document"): the rule itself, with who added it and when, is then the citation.
   */
  document: text.exactOptional(),
  url: fieldSchema('url').exactOptional(),
  /** When the rule started applying. Absent: it applies at every date. */
  effective_from: date.exactOptional(),
  verified_on: date.exactOptional(),
  verified_by: text.exactOptional(),
  status: z.enum(['active', 'superseded', 'pending']),
};

/** The operator's own rules' jurisdiction; the same value as `INTERNAL` in load.ts. */
const OWN_JURISDICTION = 'internal';

const variant = <T extends Template>(template: T) =>
  z.strictObject({ ...base, template: z.literal(template), value: VALUES[template] });

export const ruleSchema = z
  .discriminatedUnion('template', [
    variant('MAX_WAGERING'),
    variant('SINGLE_PRODUCT'),
    variant('REQUIRED_FIELD'),
    variant('PROHIBITED_PHRASE'),
    variant('CONDITIONAL_FIELD'),
    variant('TERMS_REACHABLE'),
    variant('COPY_JUDGEMENT'),
    variant('TERMS_JUDGEMENT'),
    variant('PLATFORM_BEHAVIOUR'),
  ])
  .superRefine((rule, ctx) => {
    // An active rule is one somebody checked: when and who are not optional then.
    if (rule.status === 'active') {
      for (const key of ['verified_on', 'verified_by'] as const) {
        if (rule[key] === undefined) {
          ctx.addIssue({ code: 'custom', path: [key], message: `an active rule needs ${key}` });
        }
      }
    }
    // Only an own rule may go without a policy document and a link.
    if (rule.jurisdiction !== OWN_JURISDICTION) {
      for (const key of ['document', 'url'] as const) {
        if (rule[key] === undefined) {
          ctx.addIssue({ code: 'custom', path: [key], message: `a regulatory rule needs ${key}` });
        }
      }
    }
  });

export type Rule = z.infer<typeof ruleSchema>;
export type RuleOf<T extends Template> = Extract<Rule, { template: T }>;
