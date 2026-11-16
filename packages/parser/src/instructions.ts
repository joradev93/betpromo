/**
 * The system instructions, generated from the domain tables and the ratified rules — never
 * hand-copied, so they cannot drift from the schema. The text is the same for every operator: it
 * is prompt-cached, and its hash marks recordings made with other instructions as stale. Scoping
 * to the operator's verticals happens after the model, in the gate. Row ids are never shown: the
 * model answers facts and code computes the row; the "Preferred fields" section names only the
 * value fields per answer pattern.
 */
import { createHash } from 'node:crypto';
import type { FieldKind, FieldName, LogicQuestion } from '@betpromo/domain';
import {
  COMPONENT_FIELD_NAMES,
  FIELD_KIND,
  LOGIC_QUESTIONS,
  LOGIC_QUESTION_NAMES,
  ROWS,
  VERTICALS,
} from '@betpromo/domain';
import { NOT_STATED, outputJsonSchema } from './output-schema.ts';
import { buildListInstructions, listOutputJsonSchema } from './list-mode.ts';
import { RULES } from './rules.ts';

/** What each question asks and what each value means (docs/logic-taxonomy.md section 1). */
const QUESTION_HELP: Readonly<
  Record<LogicQuestion, { ask: string; values: Record<string, string> }>
> = {
  attaches_to: {
    ask: 'what the offer is attached to',
    values: {
      single_bet: 'one bet on one selection',
      accumulator: 'one bet combining several selections (acca, multiple, express, parlay)',
      any_bet: 'singles and accumulators alike',
      bet_builder: 'a same-game multiple built by the customer',
      selection: 'a market or selection the operator picks',
      customer_bet: 'a bet the customer chooses to apply the offer to',
      deposit: 'a deposit',
      play: 'play over a period (wagering, spins, hands, tickets)',
      registration: 'signing up',
      referral: 'bringing in a new customer',
      free_entry: 'entry that costs nothing',
    },
  },
  earned_when: {
    ask: 'when the reward is earned',
    values: {
      any_result: 'for doing it, whatever the result',
      bet_wins: 'when the bet wins',
      bet_loses: 'when the bet loses',
      match_event: 'when a stated event happens in the match (a lead, a substitute scoring, a 0-0)',
      rank: 'by place in a ranking',
      random_in_play: 'at random while playing',
      random_pick: 'at random when the player spins, opens or picks',
      draw: 'in a draw at a set time',
      tasks: 'by completing tasks',
      level: 'by reaching a loyalty level or points',
    },
  },
  effect: {
    ask: 'what the player gets',
    values: {
      better_odds: 'a higher price on the selection',
      extra_winnings: 'a percentage added to the winnings',
      paid_as_winner: 'the bet is settled as a winner',
      stake_back: 'the stake is returned',
      share_back: 'a percentage back over a period',
      deposit_match: 'a percentage of the deposit',
      reward: 'a separate reward',
    },
  },
  reward_form: {
    ask: 'the form the reward is paid in',
    values: {
      cash: 'cash',
      bonus: 'bonus money',
      free_bet: 'free bets (bonus bets)',
      free_spins: 'free spins',
      tickets: 'tickets (bingo, draw or tournament)',
      prize: 'a physical or named prize',
      points: 'points',
      mixed: 'one reward paid in several forms',
    },
  },
};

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
  payout_form: 'one of cash, bonus, free_bet, free_spins, physical',
  wagering_applies_to:
    'what the wagering multiplier applies to: bonus, deposit_and_bonus, winnings (from spins), none',
  cashback_basis: 'one of net_loss, deposit, stake',
  contribution_map: 'an object {"game group": percent} with the groups the page names',
  money_range: '{min, max}, either or both',
  deposit_tiers: 'a list of {deposit_number, match_percent, max_bonus} per numbered deposit',
  boost_ladder: 'a list of {legs, boost_percent} rungs',
};

/**
 * For each answer pattern of the row table, the value fields to use — so a stated value always
 * lands in the same field and near-synonyms (min_legs / min_selections) are not mixed. The row
 * ids are not shown: the model still answers facts.
 */
function preferredFields(): string[] {
  return ROWS.map((r) => {
    const when = Object.entries(r.when)
      .map(([q, values]) => `${q} = ${(values as readonly string[]).join(' or ')}`)
      .join(', ');
    return `- when ${when}: ${r.columns.join(', ')}`;
  });
}

/**
 * The value fields any component may carry, checked one by one for every component (owner
 * decision, 2026-11-15): runs left stated values out — most often these shared fields, which the
 * per-pattern preferred fields do not name.
 */
export const CHECKLIST_FIELDS = [
  'min_deposit',
  'min_stake',
  'max_stake',
  'min_odds',
  'reward_amount',
  'bonus_value',
  'free_bet_amount',
  'spins_count',
  'spin_value',
  'max_win',
  'max_amount',
  'prize_pool',
  'wagering_requirement',
  'wagering_applies_to',
  'expiry_days',
  'duration_days',
  'draw_date',
  'recurrence',
  'eligible_games',
  'game_name',
  'eligible_sports',
  'sport',
  'markets',
  'choice_group',
] as const satisfies readonly FieldName[];

/**
 * Text fields that explain how a mechanic works or restate conditions. Runs filled them with
 * different sentences, or not at all (owner decision, 2026-11-16): one is written only when the
 * component's preferred fields name it, and then always; otherwise its wording stays in raw_text.
 */
export const EXPLANATION_FIELDS = [
  'conditions',
  'mechanic',
  'entry_mechanic',
  'drop_mechanic',
  'scoring_mechanic',
  'points_system',
  'earn_rate',
  'format',
  'reward_pattern',
  'qualifying_condition',
  'entry_condition',
  'trigger_condition',
  'trigger',
  'in_play_condition',
  'time_limit',
] as const satisfies readonly FieldName[];

function fieldChecklist(): string[] {
  return [
    '## Field checklist',
    '',
    'Stated values are often left out by mistake. Before you write the fields of a component,',
    'check them one by one:',
    "1. Find the pattern under Preferred fields that matches the component's answers, and look in",
    "   the promotion's text for a value of each of its fields.",
    '2. Then look for a value of each of these fields, which any component may carry:',
    `   ${CHECKLIST_FIELDS.join(', ')}.`,
    '3. When the text gives a table or list of levels of one reward (places and their prizes, tiers,',
    '   steps, a number of selections and its percent), write every row of it: levels, or the',
    '   ladder field the pattern names.',
    '4. Check the other fields under Value fields the same way when the text has values left over,',
    '   except the explanation fields below.',
    '5. Write each field the text states; when it does not state a field, leave it out. Never infer',
    '   still applies: checking a field is no reason to guess its value.',
    '',
    'Explanation fields — text that says how a mechanic works or restates conditions:',
    `${EXPLANATION_FIELDS.join(', ')}.`,
    '- Write one only when the pattern under Preferred fields names it for this component (for',
    '  example scoring_mechanic for a ranking). Then write it whenever the text says it, as the one',
    '  sentence of the text that says it.',
    '- Otherwise leave it out, on the component and in levels: that wording is already in raw_text.',
    '  A level is told apart by its condition and its value fields.',
    '',
    'Field notes:',
    '- tiers: the name of each tier, as the page writes it ("Bronze"), without its points or',
    '  thresholds.',
    '- settlement_period: how often a cashback or refund is worked out or paid ("weekly cashback" →',
    '  weekly); recurrence: how often the offer itself repeats. One period goes in one of them.',
    '- tier_dependent, deposit_required, progress_visible, dedicated_support: only when a sentence of',
    '  the text says it; never because levels show that the reward differs by level.',
    '- mechanic: the first sentence of the text that says what the player does in the game and how a',
    '  win comes ("spin the wheel and get winnings"). Never a list of games or prizes, and never how',
    '  the player gets tries or entries.',
    '- tasks: when the text lists the tasks or missions of a component, every listed task, one item',
    '  per task, as the page writes it — also when the tasks only earn entries to a draw.',
    '- eligible_games: one item per game or group of games the text names ("All slot games, Crash',
    '  games and Galaxsys games" → "All slot games", "Crash games", "Galaxsys games"); games the',
    '  text excludes are not listed.',
    'Check the promotion-level fields of promotion_fields (see Output) the same way.',
  ];
}

export function buildInstructions(): string {
  const questions = LOGIC_QUESTION_NAMES.flatMap((q) => [
    `- ${q} — ${QUESTION_HELP[q].ask}:`,
    ...LOGIC_QUESTIONS[q].map((v) => `  - ${v}: ${QUESTION_HELP[q].values[v] ?? v}`),
  ]);
  const fields = [...COMPONENT_FIELD_NAMES].sort();
  const kinds = [...new Set(fields.map((f) => FIELD_KIND[f]))].sort();

  return [
    'You extract competitor gambling promotions for BetPromoAI: for each component you answer',
    'factual questions about its logic and copy the values the page states.',
    '',
    RULES,
    '',
    '## Questions',
    '',
    `Answer each with one listed value, or ${NOT_STATED} when the promotion's text does not say.`,
    '',
    ...questions,
    '',
    '## Verticals',
    '',
    `Verticals: ${VERTICALS.join(', ')}.`,
    '',
    '## Value fields',
    '',
    'Any component may carry any of these fields, as name: kind.',
    '',
    fields.map((f) => `${f}: ${FIELD_KIND[f]}`).join(', '),
    'levels: list of levels (see above); choice_group: text label "A", "B", …',
    '',
    "Preferred fields: when a component's answers match a pattern below, put its stated values in",
    'these fields rather than in a near-synonym (other stated fields are still allowed). When the',
    "answers match several patterns, only the first of them in this list is the component's pattern.",
    '',
    ...preferredFields(),
    '',
    ...fieldChecklist(),
    '',
    '## Field kinds',
    '',
    ...kinds.map((k) => `- ${k}: ${KIND_HELP[k]}`),
    '',
    '## Output',
    '',
    'Return one JSON object {"promotions": [...]} that follows the response schema. Return',
    '{"promotions": []} when the page offers no promotion. For each promotion:',
    '- name and raw_lines as described above;',
    '- promotion_fields: a JSON object written as text with every promotion-level field the page',
    '  states — terms_url, min_deposit, currency, new_customers_only (true when only new customers',
    '  qualify, false when the page says existing customers qualify too), country_restrictions,',
    '  starts_on, ends_on — or "{}" when it states none;',
    `- components: for each, vertical; the four answers as {value, evidence} (evidence "" with ${NOT_STATED});`,
    '  and fields — a JSON object written as text with the stated value fields (levels and',
    '  choice_group included), or "{}" when none.',
    'Inside the fields texts, write values in their kind, leave out every field the page does not',
    'state, and never repeat vertical, the answers, name or raw_lines.',
  ].join('\n');
}

/** Identifies the exact instructions and schemas (item and list mode) a recording was made with. */
export function instructionsHash(): string {
  return createHash('sha256')
    .update(
      [
        buildInstructions(),
        JSON.stringify(outputJsonSchema()),
        buildListInstructions(),
        JSON.stringify(listOutputJsonSchema()),
      ].join('\n'),
    )
    .digest('hex');
}
