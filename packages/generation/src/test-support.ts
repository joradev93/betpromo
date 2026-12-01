/** Test-only builders for the generation unit tests. Not exported from the package. */
import type { LogicQuestion, ParsedPromotion, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import type { CompetitorInput, GenerationInput } from './types.ts';

type Answers = Partial<Record<LogicQuestion, string>>;

/** One single-component promotion; each answer's evidence is its value word in raw_text. */
export function promo(
  name: string,
  vertical: Vertical,
  answers: Answers,
  fields: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): ParsedPromotion {
  return parsePromotion({
    name,
    raw_text: [name, 'Offer terms.', Object.values(answers).join(' ')].join('\n'),
    components: [
      {
        vertical,
        logic: Object.fromEntries(
          Object.entries(answers).map(([q, value]) => [q, { value, evidence: value }]),
        ),
        ...fields,
      },
    ],
    ...extra,
  });
}

export const DEPOSIT_BONUS: Answers = {
  attaches_to: 'deposit',
  effect: 'deposit_match',
  reward_form: 'bonus',
};
export const DEPOSIT_SPINS: Answers = {
  attaches_to: 'deposit',
  effect: 'reward',
  reward_form: 'free_spins',
};
export const CASHBACK: Answers = { attaches_to: 'play', effect: 'share_back', reward_form: 'cash' };
export const ODDS_BOOST: Answers = {
  attaches_to: 'selection',
  effect: 'better_odds',
  reward_form: 'cash',
};

/**
 * Three casino competitors. The deposit-bonus line is covered by all three, the free-spins line by
 * two, and gamma also runs a sports odds boost, outside a casino operator's verticals.
 */
export const COMPETITORS: readonly CompetitorInput[] = [
  {
    id: 'c-alpha',
    label: 'alpha.example',
    presence: { casino: 'present', sports: 'present' },
    promotions: [
      {
        id: 'a1',
        promotion: promo(
          'Alpha welcome',
          'casino',
          DEPOSIT_BONUS,
          {
            match_percent: 100,
            max_bonus: 200,
            wagering_requirement: 35,
            wagering_applies_to: 'bonus',
          },
          { currency: 'GBP', min_deposit: 20 },
        ),
      },
      {
        id: 'a2',
        promotion: promo(
          'Alpha spins',
          'casino',
          DEPOSIT_SPINS,
          { spins_count: 50, max_win: 100 },
          { currency: 'GBP' },
        ),
      },
    ],
  },
  {
    id: 'c-beta',
    label: 'beta.example',
    presence: { casino: 'present' },
    promotions: [
      {
        id: 'b1',
        promotion: promo(
          'Beta welcome',
          'casino',
          DEPOSIT_BONUS,
          {
            match_percent: 100,
            max_bonus: 100,
            wagering_requirement: 30,
            wagering_applies_to: 'bonus',
          },
          { currency: 'GBP', min_deposit: 10 },
        ),
      },
      {
        id: 'b2',
        promotion: promo(
          'Beta spins',
          'casino',
          DEPOSIT_SPINS,
          { spins_count: 20 },
          { currency: 'GBP' },
        ),
      },
    ],
  },
  {
    id: 'c-gamma',
    label: 'gamma.example',
    presence: { casino: 'present', sports: 'present' },
    promotions: [
      {
        id: 'g1',
        promotion: promo(
          'Gamma welcome',
          'casino',
          DEPOSIT_BONUS,
          {
            match_percent: 50,
            max_bonus: 500,
            wagering_requirement: 40,
            wagering_applies_to: 'bonus',
          },
          { currency: 'EUR' },
        ),
      },
      {
        id: 'g2',
        promotion: promo('Gamma boost', 'sports', ODDS_BOOST, { boost_percent: 25 }),
      },
    ],
  },
];

/** The operator runs casino and has one cashback offer: both deposit lines are gaps. */
export function input(overrides: Partial<GenerationInput> = {}): GenerationInput {
  return {
    verticals: ['casino'],
    own: [promo('Our cashback', 'casino', CASHBACK, { cashback_percent: 10 })],
    competitors: COMPETITORS,
    settings: { count: 5, verticals: ['casino'], stance: 'conservative' },
    ...overrides,
  };
}

/** A stored promotion back to its input form (verticals are derived, never stated). */
export function reparse(promotion: ParsedPromotion): ParsedPromotion {
  const stated: Record<string, unknown> = { ...promotion };
  delete stated['verticals'];
  return parsePromotion(stated);
}
