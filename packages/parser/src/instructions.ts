/**
 * The system instructions for one active subset, generated from the domain tables and the
 * ratified rules — never hand-copied, so they cannot drift from the schema. The text is stable
 * for a given subset (sorted everywhere): it is prompt-cached, and its hash marks recordings
 * made with other instructions as stale.
 */
import { createHash } from 'node:crypto';
import type { ComponentType, FieldKind, PromotionType } from '@betpromo/domain';
import {
  COMMON_COMPONENT_FIELD_NAMES,
  FIELD_KIND,
  OTHER_TYPE,
  TYPE_FIELD_NAMES,
  VERTICALS,
  allowedVerticals,
} from '@betpromo/domain';
import { TYPE_DESCRIPTIONS } from './descriptions.ts';
import { outputJsonSchema } from './output-schema.ts';
import { RULES } from './rules.ts';

/** The types the parser may return: the operator's active subset, plus `other`. */
export function parserTypes(active: ReadonlySet<PromotionType>): ReadonlySet<ComponentType> {
  return new Set<ComponentType>([...active, OTHER_TYPE]);
}

const KIND_HELP: Readonly<Record<FieldKind, string>> = {
  money: 'a number in the page currency, no symbol ("£100" → 100)',
  percent: 'a number ("50%" → 50)',
  multiplier: 'a number ("35x" → 35)',
  odds: 'decimal odds as stated, a number above 1',
  count: 'a whole number',
  boolean: 'true or false, only when the page states it',
  text: 'the page wording, exact',
  text_list: 'a list of exact page wordings',
  currency: 'an ISO 4217 code such as GBP',
  url: 'an absolute http(s) URL shown on the page',
  date: 'YYYY-MM-DD',
  recurrence: 'one of daily, weekly, monthly, one_time',
  payout_form:
    'the form the reward is paid in: cash, bonus (bonus money), free_bet (bonus bets), free_spins, physical (a prize)',
  wagering_applies_to:
    'what the wagering multiplier applies to: bonus, deposit_and_bonus, winnings (from spins), none',
  cashback_basis: 'one of net_loss, deposit, stake',
  contribution_map: 'an object {"game group": percent} with the groups the page names',
  money_range: '{min, max}, either or both',
  deposit_tiers: 'a list of {deposit_number, match_percent, max_bonus} per numbered deposit',
  boost_ladder: 'a list of {legs, boost_percent} rungs',
};

const fieldList = (names: readonly string[]): string =>
  names.map((n) => `${n}: ${FIELD_KIND[n as keyof typeof FIELD_KIND]}`).join(', ');

export function buildInstructions(types: ReadonlySet<ComponentType>): string {
  const promotionTypes = [...types].filter((t): t is PromotionType => t !== OTHER_TYPE).sort();
  const typeLines = promotionTypes.map((t) => {
    const own = [...TYPE_FIELD_NAMES[t]].sort();
    return `- ${t}: ${TYPE_DESCRIPTIONS[t]}. Verticals: ${allowedVerticals(t).join(', ')}. Fields: ${fieldList(own)}`;
  });
  if (types.has(OTHER_TYPE)) {
    typeLines.push(
      `- ${OTHER_TYPE}: a mechanic none of the types above describes. Verticals: ${VERTICALS.join(', ')}. Fields: unclassified_wording: text (required), choice_group: text`,
    );
  }
  const usedKinds = [
    ...new Set(
      [...COMMON_COMPONENT_FIELD_NAMES, ...promotionTypes.flatMap((t) => TYPE_FIELD_NAMES[t])].map(
        (n) => FIELD_KIND[n],
      ),
    ),
  ].sort();

  return [
    'You extract competitor gambling promotions into a fixed taxonomy for BetPromoAI.',
    '',
    RULES,
    '',
    '## Types you may use',
    '',
    'Only these types exist for this operator. Each type lists its own fields as name: kind.',
    '',
    ...typeLines,
    '',
    '## Fields every type may also carry',
    '',
    fieldList(COMMON_COMPONENT_FIELD_NAMES),
    'levels: list of levels (see above); choice_group: text label "A", "B", …',
    '',
    '## Field kinds',
    '',
    ...usedKinds.map((k) => `- ${k}: ${KIND_HELP[k]}`),
    '',
    '## Output',
    '',
    'Return one JSON object {"promotions": [...]} that follows the response schema. Return',
    '{"promotions": []} when the page offers no promotion. For each promotion:',
    '- name and raw_text as described above;',
    '- promotion_fields: a JSON object written as text with every promotion-level field the page',
    '  states — terms_url, min_deposit, currency, new_customers_only (true when only new customers',
    '  qualify, false when the page says existing customers qualify too), country_restrictions,',
    '  starts_on, ends_on — or "{}" when it states none;',
    '- components: for each, type, vertical, and fields — a JSON object written as text with the',
    "  stated fields of that component (common fields, the type's own fields, levels,",
    '  choice_group; for other: unclassified_wording and choice_group), or "{}" when none.',
    'Inside the fields texts, write values in their kind, leave out every field the page does not',
    'state, and never repeat type, vertical, name or raw_text.',
  ].join('\n');
}

/** Identifies the exact instructions and schema a recording was made with. */
export function instructionsHash(types: ReadonlySet<ComponentType>): string {
  return createHash('sha256')
    .update(buildInstructions(types))
    .update('\n')
    .update(JSON.stringify(outputJsonSchema(types)))
    .digest('hex');
}
