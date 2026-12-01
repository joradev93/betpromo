/**
 * The "Generation limits" form as text boxes, and back (backlog design 2026-12-01, item 2). Pure
 * and client-safe: it reads the limit types only, never the generation package itself, which does
 * not reach the browser. The server checks the result again with the generator's own schema.
 */
import type { GenerationLimits } from '@betpromo/generation';
import { keepNumber } from '@/own-rules/number-input.ts';
import {
  CURRENCY_REQUIRED,
  MIN_ABOVE_MAX,
  NOT_A_NUMBER,
  NOT_WHOLE,
  TOO_LARGE,
} from './limits-copy.ts';

/** The largest spin count the limit stores (the generator's `MAX_FREE_SPINS`, an integer column). */
const MAX_FREE_SPINS = 2_147_483_647;

export interface LimitsForm {
  readonly min_wagering: string;
  readonly max_wagering: string;
  readonly max_bonus: string;
  readonly currency: string;
  readonly max_match_percent: string;
  readonly max_free_spins: string;
}

export type LimitsErrors = Partial<Record<keyof LimitsForm, string>>;

export const EMPTY_FORM: LimitsForm = {
  min_wagering: '',
  max_wagering: '',
  max_bonus: '',
  currency: '',
  max_match_percent: '',
  max_free_spins: '',
};

export const LIMITS_FORM_KEYS = Object.keys(EMPTY_FORM) as (keyof LimitsForm)[];

/** What a currency box keeps of what was typed or pasted: up to three letters, in capitals. */
export function keepCurrency(raw: string): string {
  return raw
    .replace(/[^a-z]/gi, '')
    .slice(0, 3)
    .toUpperCase();
}

/**
 * What a number box keeps of a change: one number (a comma read as a point), else the previous
 * value (the same input behaviour as the rule form's highest wagering). A whole-number box keeps
 * digits only.
 */
export function nextNumber(next: string, previous: string, whole: boolean): string {
  return whole ? next.replace(/\D/g, '') : keepNumber(next, previous);
}

const text = (n: number | undefined): string => (n === undefined ? '' : String(n));

/** The saved limits as text boxes; `currency` fills the currency box when none is saved. */
export function formOfLimits(limits: GenerationLimits, currency?: string): LimitsForm {
  return {
    min_wagering: text(limits.min_wagering),
    max_wagering: text(limits.max_wagering),
    max_bonus: text(limits.max_bonus?.amount),
    currency: limits.max_bonus?.currency ?? currency ?? '',
    max_match_percent: text(limits.max_match_percent),
    max_free_spins: text(limits.max_free_spins),
  };
}

/** A number above 0, `undefined` for a blank box, or `NaN` for anything else. */
function numberIn(raw: string): number | undefined {
  const t = raw.trim();
  if (t === '') return undefined;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return Number.NaN;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : Number.NaN;
}

/** The limits the boxes hold, or a plain message per box that cannot be used. */
export function limitsOfForm(
  form: LimitsForm,
): { ok: true; limits: GenerationLimits } | { ok: false; errors: LimitsErrors } {
  const errors: LimitsErrors = {};
  const out: Record<string, unknown> = {};
  for (const key of ['min_wagering', 'max_wagering', 'max_match_percent'] as const) {
    const n = numberIn(form[key]);
    if (n === undefined) continue;
    if (Number.isNaN(n)) errors[key] = NOT_A_NUMBER;
    else out[key] = n;
  }
  const spins = numberIn(form.max_free_spins);
  if (spins !== undefined) {
    if (Number.isNaN(spins) || !Number.isInteger(spins)) errors.max_free_spins = NOT_WHOLE;
    else if (spins > MAX_FREE_SPINS) errors.max_free_spins = TOO_LARGE;
    else out['max_free_spins'] = spins;
  }
  const amount = numberIn(form.max_bonus);
  if (amount !== undefined) {
    const currency = keepCurrency(form.currency);
    if (Number.isNaN(amount)) errors.max_bonus = NOT_A_NUMBER;
    else if (currency.length !== 3) errors.currency = CURRENCY_REQUIRED;
    else out['max_bonus'] = { amount, currency };
  }
  const min = out['min_wagering'];
  const max = out['max_wagering'];
  if (typeof min === 'number' && typeof max === 'number' && min > max) {
    errors.min_wagering = MIN_ABOVE_MAX;
  }
  return Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, limits: out as GenerationLimits };
}

/** The own wagering rules whose maximum is below the lowest wagering typed: the rule wins. */
export function wageringConflicts<R extends { readonly id: string; readonly max: number }>(
  minWagering: string,
  rules: readonly R[],
): R[] {
  const min = numberIn(minWagering);
  if (min === undefined || Number.isNaN(min)) return [];
  return rules.filter((r) => r.max < min);
}
