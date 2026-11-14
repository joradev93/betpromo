import { describe, expect, it } from 'vitest';
import { VERTICALS } from './catalogue.ts';
import { COMPONENT_FIELD_NAMES } from './fields.ts';
import { parsePromotion } from './schema.ts';
import { ROWS } from './rows.ts';

const RAW = 'Acca Boost\nGet up to 50% extra on multiple bets of 3 or more selections.';

const promotion = (component: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  name: 'Acca Boost',
  raw_text: RAW,
  components: [component],
  ...extra,
});

const accaBoost = (extra: Record<string, unknown> = {}) => ({
  vertical: 'sports',
  logic: {
    attaches_to: { value: 'accumulator', evidence: 'multiple bets' },
    effect: { value: 'extra_winnings', evidence: '50% extra' },
  },
  min_legs: 3,
  ...extra,
});

const issuePaths = (input: unknown): string[] => {
  try {
    parsePromotion(input);
    return [];
  } catch (error) {
    const issues = (error as { issues?: { path: PropertyKey[] }[] }).issues ?? [];
    return issues.map((i) => i.path.join('.'));
  }
};

const issueMessages = (input: unknown): string[] => {
  try {
    parsePromotion(input);
    return [];
  } catch (error) {
    const issues = (error as { issues?: { message: string }[] }).issues ?? [];
    return issues.map((i) => i.message);
  }
};

describe('parsePromotion', () => {
  it('accepts a component with answers, evidence and shared fields', () => {
    const p = parsePromotion(
      promotion(accaBoost({ boost_ladder: [{ legs: 3, boost_percent: 10 }] })),
    );
    expect(p.components[0]?.logic.attaches_to?.value).toBe('accumulator');
    expect(p.verticals).toEqual(['sports']);
  });

  it('accepts a component with no answers', () => {
    expect(issuePaths(promotion({ vertical: 'multi', logic: {} }))).toEqual([]);
  });

  it('rejects an unknown answer value', () => {
    const bad = accaBoost({ logic: { effect: { value: 'loss', evidence: '50% extra' } } });
    expect(issuePaths(promotion(bad))).toContain('components.0.logic.effect.value');
  });

  it('rejects a stated answer without evidence', () => {
    const bad = accaBoost({ logic: { effect: { value: 'extra_winnings' } } });
    expect(issuePaths(promotion(bad))).toContain('components.0.logic.effect.evidence');
  });

  it('rejects evidence that is only elsewhere on the page', () => {
    const bad = accaBoost({
      logic: { effect: { value: 'stake_back', evidence: 'refunded as a free bet' } },
    });
    expect(issuePaths(promotion(bad))).toContain('components.0.logic.effect.evidence');
  });

  it('matches evidence across line breaks and repeated spaces', () => {
    const raw = 'Acca Boost\nGet up to 50% extra\non multiple bets.';
    const c = accaBoost({
      logic: { effect: { value: 'extra_winnings', evidence: '50%   extra on multiple' } },
    });
    expect(issuePaths(promotion(c, { raw_text: raw }))).toEqual([]);
  });

  it('rejects evidence found only in the name (G10 rule 2.2: names are never evidence)', () => {
    const c = accaBoost({
      logic: { attaches_to: { value: 'accumulator', evidence: 'Acca Boost' } },
    });
    expect(issuePaths(promotion(c))).toContain('components.0.logic.attaches_to.evidence');
  });

  it('a card that shows only its title cannot carry answers', () => {
    const c = {
      vertical: 'sports',
      logic: { effect: { value: 'extra_winnings', evidence: 'Boost' } },
    };
    expect(issuePaths(promotion(c, { raw_text: 'Acca Boost' }))).toContain(
      'components.0.logic.effect.evidence',
    );
    expect(
      issuePaths(promotion({ vertical: 'sports', logic: {} }, { raw_text: 'Acca Boost' })),
    ).toEqual([]);
  });

  it('treats a name line with a marker, quotes or punctuation as the name', () => {
    const c = accaBoost({
      logic: { attaches_to: { value: 'accumulator', evidence: 'Acca Boost' } },
    });
    for (const line of ['# Acca Boost', 'Acca Boost!', '«Acca Boost»', '- ACCA BOOST -']) {
      const raw = `${line}\nPlace a bet with 3 legs.`;
      expect(issuePaths(promotion(c, { raw_text: raw })), line).toContain(
        'components.0.logic.attaches_to.evidence',
      );
    }
  });

  it('rejects evidence made only of words of the name, even where the description repeats them', () => {
    const raw = 'Soccer 90th Minute Payout\nWe bring back our 90th Minute Payout promotion today.';
    for (const evidence of ['90th Minute Payout', 'Minute Payout', 'Payout']) {
      const c = {
        vertical: 'sports',
        logic: { earned_when: { value: 'match_event', evidence } },
      };
      const issues = issueMessages(
        promotion(c, { name: 'Soccer 90th Minute Payout', raw_text: raw }),
      );
      expect(issues.join(' '), evidence).toMatch(/only words of the name/);
    }
  });

  it('accepts evidence that goes beyond the name words, or contains part of a name word', () => {
    const raw = 'Soccer 90th Minute Payout\nWe pay out if your team leads at the 90th minute.';
    for (const evidence of ['leads at the 90th minute', 'pay out']) {
      const c = { vertical: 'sports', logic: { earned_when: { value: 'match_event', evidence } } };
      expect(
        issuePaths(promotion(c, { name: 'Soccer 90th Minute Payout', raw_text: raw })),
        evidence,
      ).toEqual([]);
    }
  });

  it('accepts name words that the description repeats', () => {
    const raw = 'Acca Boost\nThe Acca Boost adds 50% extra to winning multiple bets.';
    const c = accaBoost({
      logic: { effect: { value: 'extra_winnings', evidence: 'Acca Boost adds' } },
    });
    expect(issuePaths(promotion(c, { raw_text: raw }))).toEqual([]);
  });

  it('rejects the retired reward-form fields', () => {
    for (const field of ['payout_form', 'reward_form', 'bonus_form', 'refund_type']) {
      expect(issuePaths(promotion(accaBoost({ [field]: 'cash' })))).toContain(`components.0`);
    }
  });

  it('rejects unclassified_wording, which raw_text now holds', () => {
    expect(issuePaths(promotion(accaBoost({ unclassified_wording: 'Acca Boost' })))).toContain(
      'components.0',
    );
  });

  it('allows any field of the shared catalogue on any component', () => {
    const c = {
      vertical: 'casino',
      logic: { effect: { value: 'reward', evidence: '50% extra' } },
      boost_ladder: [{ legs: 3, boost_percent: 10 }],
      prize_pool: 1000,
    };
    expect(issuePaths(promotion(c))).toEqual([]);
  });

  it('allows every vertical, including multi', () => {
    for (const vertical of VERTICALS) {
      expect(issuePaths(promotion({ vertical, logic: {} }))).toEqual([]);
    }
  });

  it('every row column is a component field', () => {
    for (const row of ROWS) {
      for (const column of row.columns) expect(COMPONENT_FIELD_NAMES).toContain(column);
    }
  });

  it('keeps the level rules: at least two levels, same fields, not also on the component', () => {
    const levels = [
      { condition: 'Deposit £20', spins_count: 20 },
      { condition: 'Deposit £50', spins_count: 60 },
    ];
    expect(issuePaths(promotion({ vertical: 'casino', logic: {}, levels }))).toEqual([]);
    expect(
      issuePaths(promotion({ vertical: 'casino', logic: {}, levels: [levels[0]] })),
    ).not.toEqual([]);
    expect(
      issuePaths(promotion({ vertical: 'casino', logic: {}, levels, spins_count: 5 })),
    ).not.toEqual([]);
  });

  it('keeps the choice-group rule: labels A, B… each used at least twice', () => {
    const a = { vertical: 'casino', logic: {}, choice_group: 'A', spins_count: 50 };
    const b = { vertical: 'bingo', logic: {}, choice_group: 'A', reward_amount: 20 };
    expect(issuePaths({ ...promotion(a), components: [a, b] })).toEqual([]);
    expect(issuePaths(promotion(a))).toContain('components');
  });

  it('keeps the date rule: ends_on not before starts_on', () => {
    const p = promotion(accaBoost(), { starts_on: '2026-11-10', ends_on: '2026-11-01' });
    expect(issuePaths(p)).toContain('ends_on');
  });
});
