/**
 * "The rule in your words", prefilled (design 2026-12-01 backlog, item 4): one sentence built from
 * the kind and the values of a rule form. The form shows it until the operator types in the text
 * box; checks never read it, they use the values only. Plain words: field labels, never field
 * keys. Pure and client-safe.
 */
import { fieldLabel } from '@betpromo/alert/format';
import type { RuleForm } from './kinds.ts';
import { parseMax } from './number-input.ts';
import { uniquePhrases } from './phrase.ts';

const BASIS_WORDS = {
  bonus: 'the bonus',
  deposit_and_bonus: 'deposit and bonus',
  winnings: 'winnings',
} as const;

const SCOPE_WORDS = {
  component: 'on each part of the offer',
  offer: 'on the whole offer',
} as const;

const labels = (fields: readonly string[]): string =>
  fields.map((f) => fieldLabel(f).toLowerCase()).join(', ');

/** The default sentence for a rule form; '' while its values are not enough for one. */
export function defaultRuleText(form: RuleForm): string {
  switch (form.kind) {
    case 'max_wagering': {
      const max = parseMax(form.max);
      if (max === undefined) return '';
      const parts = [
        `Wagering must not exceed ${String(max)}x`,
        ...(form.basis === '' ? [] : [BASIS_WORDS[form.basis]]),
        ...(form.scope === '' ? [] : [SCOPE_WORDS[form.scope]]),
      ];
      return `${parts.join(' ')}.`;
    }
    case 'required_field': {
      const fields = [...new Set(form.fields)];
      return fields.length === 0 ? '' : `The terms must state: ${labels(fields)}.`;
    }
    case 'prohibited_phrase': {
      const phrases = uniquePhrases(form.phrases);
      return phrases.length === 0 ? '' : `We never use: ${phrases.join(', ')}.`;
    }
    case 'conditional_field': {
      const then = [...new Set(form.then)].filter((f) => f !== form.if);
      if (form.if === '' || then.length === 0) return '';
      const must =
        then.length === 1 ? 'they must also state:' : 'they must also state at least one of:';
      return `If the terms state ${fieldLabel(form.if).toLowerCase()}, ${must} ${labels(then)}.`;
    }
    case 'terms_reachable':
      return 'Every promotion must have a terms link.';
  }
}
