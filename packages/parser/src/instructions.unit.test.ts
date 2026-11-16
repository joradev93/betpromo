import {
  COMPONENT_FIELD_NAMES,
  FIELD_KIND,
  LOGIC_QUESTIONS,
  ROWS,
  VERTICALS,
  parsePromotion,
} from '@betpromo/domain';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CHECKLIST_FIELDS,
  EXPLANATION_FIELDS,
  buildInstructions,
  instructionsHash,
} from './instructions.ts';
import { buildListInstructions, listOutputJsonSchema } from './list-mode.ts';
import { outputJsonSchema } from './output-schema.ts';
import { BOUNDARY_EXAMPLES, RULES } from './rules.ts';

/** The 43 retired type names (decision 15, superseded by gate G10). */
const RETIRED_TYPES = [
  'welcome_bonus',
  'no_deposit_bonus',
  'reload_bonus',
  'refer_a_friend',
  'loyalty_vip',
  'prize_draw',
  'missions_challenges',
  'calendar_promo',
  'payment_method_bonus',
  'happy_hour',
  'birthday_bonus',
  'event_promotion',
  'boosted_odds',
  'acca_boost',
  'acca_insurance',
  'risk_free_bet',
  'money_back_special',
  'early_payout',
  'bet_builder_boost',
  'live_bet_bonus',
  'best_odds_guaranteed',
  'free_bet_club',
  'profit_boost_token',
  'free_spins',
  'deposit_match_spins',
  'wager_free_reward',
  'featured_game',
  'prize_drops',
  'jackpot_promo',
  'mystery_reward',
  'bonus_buy_offer',
  'high_roller_bonus',
  'free_play',
  'game_show_promo',
  'live_table_promo',
  'bad_beat_jackpot',
  'free_bingo_tickets',
  'bingo_room_promo',
];

const text = buildInstructions();

describe('buildInstructions', () => {
  it('lists every question and value', () => {
    for (const [q, values] of Object.entries(LOGIC_QUESTIONS)) {
      expect(text).toContain(q);
      for (const v of values) expect(text).toContain(v);
    }
  });

  it('lists the shared value fields with their kinds', () => {
    for (const f of COMPONENT_FIELD_NAMES) expect(text).toContain(`${f}: `);
  });

  it('states the plain-meaning rule and that names, titles and labels are never evidence', () => {
    expect(text).toContain('plain meaning');
    expect(text).toContain('never evidence');
    expect(text).not.toContain('A title counts');
    expect(text).toContain('only repeats the name');
    expect(text).toContain('evidence');
  });

  it('never mentions a row id or a retired type name', () => {
    const allowed = new Set<string>([
      ...COMPONENT_FIELD_NAMES,
      ...Object.values(LOGIC_QUESTIONS).flat(),
    ]);
    const banned = [...ROWS.map((r) => r.id), ...RETIRED_TYPES].filter(
      (n) => n.includes('_') && !allowed.has(n),
    );
    for (const name of banned) expect(text, name).not.toMatch(new RegExp(`\\b${name}\\b`));
  });

  it('names the preferred value fields for each answer pattern, so synonyms are not mixed', () => {
    const line = text
      .split('\n')
      .find((l) => l.includes('effect = extra_winnings') && l.includes('accumulator'));
    expect(line).toContain('min_legs');
    expect(line).not.toContain('min_selections');
  });

  it('has a field checklist: preferred fields, the shared fields one by one, levels, promotion fields', () => {
    const start = text.indexOf('## Field checklist');
    expect(start).toBeGreaterThan(text.indexOf('Preferred fields:'));
    const checklist = text.slice(start, text.indexOf('\n## ', start + 1));
    for (const f of CHECKLIST_FIELDS) expect(checklist, f).toMatch(new RegExp(`\\b${f}\\b`));
    expect(checklist).toContain('Preferred fields');
    expect(checklist).toContain('levels');
    expect(checklist).toContain('every row');
    expect(checklist).toContain('promotion_fields');
    // The checklist finds stated values; it never licenses a guess.
    expect(checklist).toContain('Never infer');
    expect(checklist).toContain('leave it out');
  });

  it('answers a pick offered only after a bet result by that result, not random_pick', () => {
    const rule = text.split('\n').find((l) => l.includes('offered only after a bet wins or loses'));
    expect(rule).toBeDefined();
    expect(text).toMatch(/earned_when is that bet result \(bet_loses or bet_wins\)/);
    expect(text).toMatch(/random size of the reward goes in reward_range/);
  });

  it('says when attaches_to must be answered, by what the player does to take part', () => {
    const at = text.indexOf('attaches_to is answered whenever the text says what the player does');
    expect(at).toBeGreaterThan(-1);
    const rule = text.slice(at, text.indexOf('\n- ', at + 1));
    expect(rule).toContain('sports bets, not limited to singles or accumulators: any_bet');
    expect(rule).toContain('play');
    expect(rule).toContain('free_entry');
    expect(rule).toContain('not_stated only when the text says nothing about what the player does');
  });

  it('says when reward_form must be answered: one form, or mixed for several forms', () => {
    const at = text.indexOf('reward_form is answered whenever the text names');
    expect(at).toBeGreaterThan(-1);
    const rule = text.slice(at, text.indexOf('\n- ', at + 1));
    expect(rule).toContain('mixed');
    expect(rule).toContain('either as the prize or as\n  its cash value');
    expect(rule).toContain('not_stated only when the text names no\n  form');
  });

  it('writes an explanation field only when the preferred fields name it, and then always', () => {
    const at = text.indexOf('Explanation fields');
    expect(at).toBeGreaterThan(text.indexOf('## Field checklist'));
    const rule = text.slice(at, text.indexOf('Field notes:', at));
    for (const f of EXPLANATION_FIELDS) expect(rule, f).toMatch(new RegExp(`\\b${f}\\b`));
    expect(rule).toContain('only when the pattern under Preferred fields names it');
    expect(rule).toContain('already in raw_text');
    for (const f of EXPLANATION_FIELDS) expect(CHECKLIST_FIELDS).not.toContain(f);
    expect(new Set(EXPLANATION_FIELDS).size).toBe(EXPLANATION_FIELDS.length);
    for (const f of EXPLANATION_FIELDS) expect(FIELD_KIND[f]).toBe('text');
  });

  it('gives field notes: tiers, settlement_period, flags, points that buy other rewards', () => {
    expect(text).toContain('- tiers: the name of each tier');
    expect(text).toMatch(/settlement_period: how often a cashback or refund/);
    expect(text).toContain('never because levels show that the reward differs by level');
    expect(text).toContain('not what its points buy');
    expect(text).toContain('- mechanic: the first sentence of the text that says what the player');
    expect(text).toContain('Never a list of games or prizes');
    expect(text).toContain('- tasks: when the text lists the tasks or missions of a component');
    expect(text).toContain('- eligible_games: one item per game or group of games');
  });

  it('takes the first matching pattern, as the row table does', () => {
    expect(text).toContain("only the first of them in this list is the component's pattern");
  });

  it('checks only real value fields in the checklist', () => {
    for (const f of CHECKLIST_FIELDS) expect(COMPONENT_FIELD_NAMES).toContain(f);
    expect(new Set(CHECKLIST_FIELDS).size).toBe(CHECKLIST_FIELDS.length);
  });

  it("is for one promotion's own page: list pages and cards never feed logic", () => {
    expect(text).not.toMatch(/a list page/i);
    expect(text).not.toContain('each card');
    expect(text).not.toContain('A card that shows only a title');
    expect(text).toContain("one promotion's own page");
  });

  it('asks for raw_lines as line ranges and says line numbers are not page text', () => {
    expect(text).toContain('raw_lines');
    expect(text).toMatch(/"12\| text"/);
    expect(text).toMatch(/never copy them into a name, evidence or a field/);
    expect(text).not.toMatch(/raw_text: the page's own wording/);
    expect(text).not.toMatch(/name or raw_text/);
  });

  it('lists every vertical and asks for the true one; scoping happens after the model', () => {
    expect(text).toContain(`Verticals: ${VERTICALS.join(', ')}.`);
    expect(text).not.toContain('Verticals you may use');
  });

  it('hashes both modes, so a change to the list instructions also marks recordings stale', () => {
    const expected = createHash('sha256')
      .update(
        [
          buildInstructions(),
          JSON.stringify(outputJsonSchema()),
          buildListInstructions(),
          JSON.stringify(listOutputJsonSchema()),
        ].join('\n'),
      )
      .digest('hex');
    expect(instructionsHash()).toBe(expected);
  });

  it('is byte-identical on every call, so the prompt cache and the hash stay stable', () => {
    expect(buildInstructions()).toBe(text);
    expect(instructionsHash()).toBe(instructionsHash());
  });
});

describe('RULES', () => {
  it.each([
    'Never infer',
    'verbatim',
    'levels',
    'choice_group',
    'duration_days',
    'expiry_days',
    'until further notice',
    'multi',
    'page title',
    'the Promotion',
    'the whole clause',
    'virtual sports → "virtuals"',
    'in the order the page describes them',
    'never 0',
    'Several games played with one shared allowance',
  ])('mentions %s', (phrase) => {
    expect(RULES).toContain(phrase);
  });

  it('contains the three ratified boundary examples', () => {
    for (const example of BOUNDARY_EXAMPLES) expect(RULES).toContain(example.text);
  });

  it('gives each boundary example a component list the domain accepts', () => {
    expect(BOUNDARY_EXAMPLES.map((e) => e.components.length)).toEqual([2, 1, 1]);
    for (const e of BOUNDARY_EXAMPLES) {
      expect(() =>
        parsePromotion({ name: 'Example', raw_text: e.text, components: e.components }),
      ).not.toThrow();
    }
  });
});
