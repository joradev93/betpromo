/**
 * The operator's own rules: settings form ↔ rule record (design 2026-12-01, "Own rules";
 * docs/compliance-rules.md, "The operator's own rules"). A record is in the same format as the
 * bundled regulatory rules, with jurisdiction `internal`, status `active`, verified on the save
 * date by the signed-in account, and every record is checked with `ruleSchema`. The operator never
 * writes a template, a field key or a pattern: the kind picks the template, plain labels pick the
 * fields, and phrases are escaped into patterns (phrase.ts). Pure; server side (it loads the rule
 * schema). Relative imports only: scripts load the data layer that uses it.
 */
import { FIELD_LABEL, fieldLabel } from '@betpromo/alert/format';
import type { Rule, RuleOf } from '@betpromo/compliance';
import { INTERNAL, ruleSchema } from '@betpromo/compliance';
import type { Vertical } from '@betpromo/domain';
import { COMPONENT_FIELD_NAMES, VERTICALS, parsedPromotionInputSchema } from '@betpromo/domain';
import { z } from 'zod';
import type { FieldOption, FormErrors, RuleForm, RuleKind } from './kinds.ts';
import { parseMax } from './number-input.ts';
import { patternPhrase, phrasePattern, uniquePhrases } from './phrase.ts';

const TEMPLATE = {
  max_wagering: 'MAX_WAGERING',
  required_field: 'REQUIRED_FIELD',
  prohibited_phrase: 'PROHIBITED_PHRASE',
  conditional_field: 'CONDITIONAL_FIELD',
  terms_reachable: 'TERMS_REACHABLE',
} as const satisfies Record<RuleKind, Rule['template']>;

/** `OWN-001`, `OWN-002`, …: the app assigns it from a number that is never given out twice. */
export function ownRuleId(n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new Error(`bad own rule number ${String(n)}`);
  return `OWN-${String(n).padStart(3, '0')}`;
}

const PROMOTION_FIELDS: readonly string[] = Object.keys(parsedPromotionInputSchema.shape);
/** Fields that are never something terms "state": the offer's name and its verbatim text. */
const NOT_OFFERED = new Set(['name', 'raw_text', 'components', 'choice_group']);

/**
 * The fields the form offers, in the order and words of the shared field labels
 * (packages/alert/src/format.ts). Logic answers are left out: every part of an offer has them.
 */
export function ruleFieldOptions(): readonly FieldOption[] {
  return Object.keys(FIELD_LABEL)
    .filter(
      (field) =>
        !field.startsWith('logic.') &&
        !NOT_OFFERED.has(field) &&
        (PROMOTION_FIELDS.includes(field) ||
          (COMPONENT_FIELD_NAMES as readonly string[]).includes(field)),
    )
    .map((field) => ({ field, label: fieldLabel(field) }));
}

/** The settings form as a server action receives it: untrusted until parsed. */
const common = {
  text: z.string().max(2000),
  products: z.union([z.literal('all'), z.array(z.enum(VERTICALS)).max(VERTICALS.length)]),
  severity: z.enum(['hard', 'soft']),
  document: z.string().max(500),
  url: z.string().max(2000),
};
const fieldList = z.array(z.string().max(100)).max(100);
export const ruleFormSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...common,
    kind: z.literal('max_wagering'),
    max: z.string().max(20),
    basis: z.enum(['', 'bonus', 'deposit_and_bonus', 'winnings']),
    scope: z.enum(['', 'component', 'offer']),
  }),
  z.strictObject({ ...common, kind: z.literal('required_field'), fields: fieldList }),
  z.strictObject({
    ...common,
    kind: z.literal('prohibited_phrase'),
    phrases: z.array(z.string().max(200)).max(100),
  }),
  z.strictObject({
    ...common,
    kind: z.literal('conditional_field'),
    if: z.string().max(100),
    then: fieldList,
  }),
  z.strictObject({ ...common, kind: z.literal('terms_reachable') }),
]);

export const MESSAGES = {
  text: 'Write the rule in one sentence.',
  products: 'Choose at least one product.',
  url: 'Enter the full link to the policy document, starting with http:// or https://.',
  max: 'Enter the highest wagering allowed, for example 35.',
  fields: 'Choose at least one thing the terms must state.',
  phrases: 'Add at least one word or phrase.',
  if: 'Choose what is stated first.',
  then: 'Choose at least one thing that must be stated with it, other than the first one.',
  form: 'The rule could not be saved. Check the form and try again.',
} as const satisfies Required<FormErrors>;

const isUrl = (s: string): boolean => {
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

const unique = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

/** In plain words: what the rule is checked against, by kind. */
function appliesTo(form: RuleForm): string {
  switch (form.kind) {
    case 'max_wagering':
      return 'any part of the offer with a wagering requirement';
    case 'required_field':
      return 'the promotion and every part of the offer';
    case 'prohibited_phrase':
      return "the promotion's text";
    case 'conditional_field':
      return `any part of the offer that states ${fieldLabel(form.if).toLowerCase()}`;
    case 'terms_reachable':
      return "the promotion's terms link";
  }
}

export interface RecordMeta {
  readonly id: string;
  /** The save date, YYYY-MM-DD. */
  readonly today: string;
  /** The signed-in account's email. */
  readonly email: string;
}

export type ToRecordResult =
  { readonly ok: true; readonly rule: Rule } | { readonly ok: false; readonly errors: FormErrors };

/**
 * One form as a rule record, or the inputs that are wrong. `operatorVerticals` are the verticals
 * of the operator's products: a rule can be scoped only to those, or to `kept`, the verticals the
 * rule being edited already has (a product removed from the operator's mix after the rule was
 * saved stays on it until the operator unticks it). A rule scoped to some products also covers
 * parts of an offer that apply to several products and do not say which (`multi`).
 */
export function toRuleRecord(
  form: RuleForm,
  meta: RecordMeta,
  operatorVerticals: readonly Vertical[],
  kept: readonly Vertical[] = [],
): ToRecordResult {
  const errors: FormErrors = {};
  const offered = new Set(ruleFieldOptions().map((o) => o.field));
  const text = form.text.trim();
  const document = form.document.trim();
  const url = form.url.trim();
  if (text === '') errors.text = MESSAGES.text;
  // The policy document and its link are optional for an own rule (owner decision 2026-12-01);
  // a link that is given must still be a web address.
  if (url !== '' && !isUrl(url)) errors.url = MESSAGES.url;
  const products = form.products;
  if (
    products !== 'all' &&
    (products.length === 0 ||
      !products.every((v) => operatorVerticals.includes(v) || kept.includes(v)))
  ) {
    errors.products = MESSAGES.products;
  }

  let value: Rule['value'] | undefined;
  switch (form.kind) {
    case 'max_wagering': {
      const max = parseMax(form.max);
      if (max === undefined) errors.max = MESSAGES.max;
      else {
        value = {
          max,
          ...(form.basis === '' ? {} : { basis: form.basis }),
          ...(form.scope === '' ? {} : { scope: form.scope }),
        };
      }
      break;
    }
    case 'required_field': {
      const fields = unique(form.fields);
      if (fields.length === 0 || !fields.every((f) => offered.has(f))) {
        errors.fields = MESSAGES.fields;
      } else value = { required: fields.map((f) => [f]) };
      break;
    }
    case 'prohibited_phrase': {
      const phrases = uniquePhrases(form.phrases);
      if (phrases.length === 0) errors.phrases = MESSAGES.phrases;
      else value = { patterns: phrases.map(phrasePattern) };
      break;
    }
    case 'conditional_field': {
      const then = unique(form.then);
      if (!offered.has(form.if)) errors.if = MESSAGES.if;
      if (then.length === 0 || then.includes(form.if) || !then.every((f) => offered.has(f))) {
        errors.then = MESSAGES.then;
      }
      if (errors.if === undefined && errors.then === undefined) value = { if: form.if, then };
      break;
    }
    case 'terms_reachable':
      value = {};
      break;
  }
  if (Object.keys(errors).length > 0 || value === undefined) {
    return { ok: false, errors: Object.keys(errors).length > 0 ? errors : { form: MESSAGES.form } };
  }

  const parsed = ruleSchema.safeParse({
    id: meta.id,
    jurisdiction: INTERNAL,
    template: TEMPLATE[form.kind],
    value,
    applies_to: appliesTo(form),
    verticals:
      products === 'all' ? 'all' : VERTICALS.filter((v) => products.includes(v) || v === 'multi'),
    severity: form.severity,
    text,
    ...(document === '' ? {} : { document }),
    ...(url === '' ? {} : { url }),
    status: 'active',
    verified_on: meta.today,
    verified_by: meta.email,
  });
  return parsed.success
    ? { ok: true, rule: parsed.data }
    : { ok: false, errors: { form: MESSAGES.form } };
}

const KIND_BY_TEMPLATE: Readonly<Partial<Record<Rule['template'], RuleKind>>> = Object.fromEntries(
  Object.entries(TEMPLATE).map(([kind, template]) => [template, kind as RuleKind]),
);

export function kindOfRule(rule: Rule): RuleKind | undefined {
  return KIND_BY_TEMPLATE[rule.template];
}

/** A stored own rule as the form shows it. Undefined for a record no form kind can make. */
export function fromRuleRecord(rule: Rule): RuleForm | undefined {
  const base = {
    text: rule.text,
    products:
      rule.verticals === 'all'
        ? ('all' as const)
        : rule.verticals.filter((v): v is Vertical => v !== 'multi'),
    severity: rule.severity,
    document: rule.document ?? '',
    url: rule.url ?? '',
  };
  switch (rule.template) {
    case 'MAX_WAGERING': {
      const { max, basis, scope } = (rule as RuleOf<'MAX_WAGERING'>).value;
      return {
        ...base,
        kind: 'max_wagering',
        max: String(max),
        basis: basis ?? '',
        scope: scope ?? '',
      };
    }
    case 'REQUIRED_FIELD':
      return { ...base, kind: 'required_field', fields: rule.value.required.flat() };
    case 'PROHIBITED_PHRASE': {
      const phrases = rule.value.patterns.map(patternPhrase);
      if (phrases.some((p) => p === undefined)) return undefined;
      return { ...base, kind: 'prohibited_phrase', phrases: phrases as string[] };
    }
    case 'CONDITIONAL_FIELD':
      return { ...base, kind: 'conditional_field', if: rule.value.if, then: rule.value.then };
    case 'TERMS_REACHABLE':
      return { ...base, kind: 'terms_reachable' };
    default:
      return undefined;
  }
}
