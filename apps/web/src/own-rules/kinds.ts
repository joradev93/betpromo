/**
 * The operator's own compliance rules as the settings form holds them: five mechanical kinds in
 * plain words (design 2026-12-01, "Own rules"). The form never shows a template name, a field key
 * or a pattern; `record.ts` maps a form to a rule record on the server. Pure and client-safe.
 */
import type { Vertical } from '@betpromo/domain';

export const RULE_KINDS = [
  'max_wagering',
  'required_field',
  'prohibited_phrase',
  'conditional_field',
  'terms_reachable',
] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export const KIND_LABEL: Readonly<Record<RuleKind, string>> = {
  max_wagering: 'Maximum wagering',
  required_field: 'Terms must state',
  prohibited_phrase: 'Words we never use',
  conditional_field: 'If one thing is stated, another must be too',
  terms_reachable: 'Terms link must be present',
};

/** "The rule in your words" before anything is written: a sentence of this kind. */
export const KIND_PLACEHOLDER: Readonly<Record<RuleKind, string>> = {
  max_wagering: 'We never exceed 35x wagering.',
  required_field: 'Our terms always state the minimum deposit and the expiry.',
  prohibited_phrase: 'We never call an offer risk-free.',
  conditional_field: 'If we offer free spins, we always state their wagering.',
  terms_reachable: 'Every promotion links to its terms.',
};

/** The block under the kind picker: what a rule of this kind checks, in plain words. */
export interface KindHelp {
  /** What the rule checks. */
  readonly checks: string;
  /** One promotion it would flag, starting "Example: ". */
  readonly example: string;
  /** When a promotion shows as not checked against it, or why it never does. */
  readonly notChecked: string;
}

export const KIND_HELP: Readonly<Record<RuleKind, KindHelp>> = {
  max_wagering: {
    checks: 'Checks every part of a promotion that has a wagering requirement.',
    example: 'Example: your limit is 35x and a welcome bonus asks for 40x — it is flagged.',
    notChecked:
      'If a promotion does not say its wagering, or counts it on something other than what you chose, it shows as not checked, not as passed.',
  },
  required_field: {
    checks: 'Checks that the terms of a promotion state every item you choose.',
    example:
      'Example: you ask for the days to use it, and a free spins offer does not say how long the spins last — it is flagged.',
    notChecked: 'It is never shown as not checked: an item that is not stated is flagged.',
  },
  prohibited_phrase: {
    checks:
      'Checks the text of each promotion for the words and phrases you list, in any letter case.',
    example:
      'Example: you list "risk-free" and a promotion says "Risk-free first deposit" — it is flagged.',
    notChecked: 'It is never shown as not checked: the whole text of each promotion is searched.',
  },
  conditional_field: {
    checks:
      'Checks that when the terms state the first item, they also state at least one of the items you choose to go with it.',
    example:
      'Example: free spins must come with their wagering; a free spins offer that does not say its wagering is flagged.',
    notChecked:
      'It is never shown as not checked: a promotion that does not state the first item already follows the rule.',
  },
  terms_reachable: {
    checks: 'Checks that every promotion has a link to its terms.',
    example: 'Example: a reload bonus with no terms link — it is flagged.',
    notChecked:
      'A link that is there is not opened yet, so that promotion shows as not checked, not as passed.',
  },
};

export const BASIS_OPTIONS = [
  { value: '', label: 'Not set' },
  { value: 'bonus', label: 'The bonus' },
  { value: 'deposit_and_bonus', label: 'Deposit and bonus' },
  { value: 'winnings', label: 'Winnings' },
] as const;
export type BasisChoice = (typeof BASIS_OPTIONS)[number]['value'];

export const SCOPE_OPTIONS = [
  { value: '', label: 'Not set: check both ways' },
  { value: 'component', label: 'Each part of the offer' },
  { value: 'offer', label: 'The whole offer' },
] as const;
export type ScopeChoice = (typeof SCOPE_OPTIONS)[number]['value'];

export const SEVERITY_LABEL: Readonly<Record<'hard' | 'soft', string>> = {
  hard: 'Must not break',
  soft: 'Warning',
};

interface Common {
  readonly text: string;
  /** 'all', or the operator's products as verticals (never `multi`, which the app adds). */
  readonly products: 'all' | readonly Vertical[];
  readonly severity: 'hard' | 'soft';
  /** The policy document's name, or '' for a rule written in no document. */
  readonly document: string;
  /** The link to the policy document, or '' for none. */
  readonly url: string;
}

export type RuleForm = Common &
  (
    | {
        readonly kind: 'max_wagering';
        /** As typed: "35"; a form stored before numbers-only input may hold "35x". */
        readonly max: string;
        readonly basis: BasisChoice;
        readonly scope: ScopeChoice;
      }
    | { readonly kind: 'required_field'; readonly fields: readonly string[] }
    | { readonly kind: 'prohibited_phrase'; readonly phrases: readonly string[] }
    | {
        readonly kind: 'conditional_field';
        readonly if: string;
        readonly then: readonly string[];
      }
    | { readonly kind: 'terms_reachable' }
  );

/** The form inputs an error can point at. */
export type FormKey =
  'text' | 'products' | 'url' | 'max' | 'fields' | 'phrases' | 'if' | 'then' | 'form';
export type FormErrors = Partial<Record<FormKey, string>>;

/** A field the form offers, by its plain label. */
export interface FieldOption {
  readonly field: string;
  readonly label: string;
}

/** One stored own rule as the settings table shows it. */
export interface OwnRuleView {
  readonly id: string;
  readonly kind: RuleKind;
  readonly form: RuleForm;
}
