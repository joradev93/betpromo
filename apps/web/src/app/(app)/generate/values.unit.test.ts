/** The caption under a generated value names each competitor once (review finding). */
import { valueText } from '@betpromo/alert/format';
import type { Reason, SourceValue } from '@betpromo/generation';
import { LIMIT_LABEL as GENERATION_LIMIT_LABEL } from '@betpromo/generation';
import { LIMIT_LABEL, originLine } from './copy.ts';
import { describe, expect, it } from 'vitest';
import { reasonCaption, ruleNotes } from './values.ts';

const source = (label: string, id: string, value: number): SourceValue => ({
  competitor_id: `c-${label}`,
  competitor_label: label,
  promotion_id: id,
  promotion_name: id,
  value,
});

const median = (sources: SourceValue[]): Reason => ({
  kind: 'value',
  at: 0,
  field: 'spin_value',
  value: 0.15,
  stance: 'conservative',
  rule: 'median',
  sources,
  decisive: [sources[0] as SourceValue],
  alternative: { stance: 'aggressive', value: 0.17 },
  text: '',
});

const money = (n: number) => valueText('spin_value', n, 'EUR');

describe('reasonCaption', () => {
  it('says where the operator set a value: the chat or the calculator', () => {
    const edited = {
      kind: 'edited',
      at: 0,
      field: 'wagering_requirement',
      value: 4,
      text: 'x',
    } as const;
    expect(reasonCaption(edited, 'AMD')).toBe('You set this in the chat');
    expect(reasonCaption({ ...edited, via: 'calculator' }, 'AMD')).toBe(
      'You set this in the calculator',
    );
  });

  it('groups the values of one competitor under its name', () => {
    const caption = reasonCaption(
      median([
        source('leovegas.com', 'a', 0.15),
        source('spinfield.example', 'b', 0.2),
        source('leovegas.com', 'c', 0.1),
      ]),
      'EUR',
    );
    expect(caption).toBe(
      `Middle value, from leovegas.com ${money(0.15)} and ${money(0.1)}, spinfield.example ${money(0.2)}`,
    );
  });

  it('says a value a competitor states twice once', () => {
    const caption = reasonCaption(
      median([source('leovegas.com', 'a', 0.15), source('leovegas.com', 'c', 0.15)]),
      'EUR',
    );
    expect(caption).toBe(`Same as leovegas.com ${money(0.15)}`);
  });

  it('says "Same as" when every value considered is one value (third user test)', () => {
    // "Middle value" read as an average of several competitors when there was only one.
    expect(reasonCaption(median([source('toto.example', 't', 0.15)]), 'EUR')).toBe(
      `Same as toto.example ${money(0.15)}`,
    );
  });
});

describe('reasonCaption: an aggressive value says how much better it really is', () => {
  const beatBest = (field: string, value: number, best: number): Reason => ({
    kind: 'value',
    at: 0,
    field,
    value,
    stance: 'aggressive',
    rule: 'beat_best',
    sources: [source('totogaming.am', 'a', best)],
    decisive: [source('totogaming.am', 'a', best)],
    alternative: { stance: 'conservative', value: best },
    text: '',
  });

  it('states 10% when the value is 10% better', () => {
    expect(reasonCaption(beatBest('spins_count', 77, 70), 'AMD')).toBe(
      `10% better than the best, from totogaming.am ${valueText('spins_count', 70, 'AMD')}`,
    );
  });

  it('states the real difference when the one-unit minimum makes it more than 10% (owner test)', () => {
    expect(reasonCaption(beatBest('wagering_requirement', 2, 3), 'AMD')).toBe(
      `33% better than the best, from totogaming.am ${valueText('wagering_requirement', 3, 'AMD')}`,
    );
  });

  it('says "better than the best" without a percent when the best value is 0', () => {
    expect(reasonCaption(beatBest('reward_amount', 1, 0), 'AMD')).toBe(
      `Better than the best, from totogaming.am ${valueText('reward_amount', 0, 'AMD')}`,
    );
  });
});

describe('reasonCaption: limits and rules say they changed the value', () => {
  const stance = median([source('leovegas.com', 'a', 0.15)]);

  it('a limit names the limit in plain words', () => {
    expect(
      reasonCaption(
        {
          kind: 'limit',
          at: 0,
          field: 'wagering_requirement',
          limit: 'min_wagering',
          applied: true,
          before: 15,
          value: 20,
          previous: stance,
          text: '',
        },
        'EUR',
      ),
    ).toBe('Raised by your generation limit (lowest wagering)');
    expect(
      reasonCaption(
        {
          kind: 'limit',
          at: 0,
          field: 'max_bonus',
          limit: 'max_bonus',
          applied: false,
          before: 100,
          value: 100,
          text: '',
        },
        'GBP',
      ),
    ).toBe('Your generation limit (highest bonus amount) is in another currency: not applied');
  });

  it('a rule names the rule id, and says when it could not be applied', () => {
    const rule = {
      kind: 'rule',
      at: 0,
      field: 'wagering_requirement',
      rule_id: 'OWN-003',
      template: 'MAX_WAGERING',
      before: 40,
      value: 35,
      text: '',
    } as const;
    expect(reasonCaption({ ...rule, applied: true }, 'EUR')).toBe('Limited by rule OWN-003');
    expect(reasonCaption({ ...rule, applied: false }, 'EUR')).toBe(
      'Rule OWN-003 could not be applied',
    );
    expect(
      reasonCaption(
        { ...rule, template: 'REQUIRED_FIELD', field: 'expiry_days', applied: true, value: 7 },
        'EUR',
      ),
    ).toBe('Added for rule OWN-003, from competitors');
  });
});

it("the limit words on screen are the generator's own", () => {
  expect(LIMIT_LABEL).toEqual(GENERATION_LIMIT_LABEL);
});

describe('ruleNotes', () => {
  it('lists every limit and rule note in the order they were made, and nothing else', () => {
    const notes = ruleNotes([
      median([source('leovegas.com', 'a', 0.15)]),
      {
        kind: 'rule',
        at: 'promotion',
        field: 'raw_text',
        rule_id: 'OWN-005',
        template: 'PROHIBITED_PHRASE',
        applied: true,
        removed: ['free'],
        text: 'Removed "free" because of your rule OWN-005.',
      },
      {
        kind: 'limit',
        at: 0,
        field: 'spins_count',
        limit: 'max_free_spins',
        applied: true,
        before: 55,
        value: 30,
        previous: {
          kind: 'edited',
          at: 0,
          field: 'spins_count',
          value: 1,
          text: '',
        },
        text: 'Free spins 30: lowered to 30 by your generation limit (highest free spins).',
      },
    ]);
    expect(notes).toEqual([
      'Removed "free" because of your rule OWN-005.',
      'Free spins 30: lowered to 30 by your generation limit (highest free spins).',
    ]);
  });

  it('a value the operator later changed in the chat keeps the note behind it', () => {
    expect(
      ruleNotes([
        {
          kind: 'edited',
          at: 0,
          field: 'wagering_requirement',
          value: 40,
          previous: {
            kind: 'rule',
            at: 0,
            field: 'wagering_requirement',
            rule_id: 'OWN-003',
            template: 'MAX_WAGERING',
            applied: true,
            before: 40,
            value: 35,
            text: 'Limited.',
          },
          text: 'You set it.',
        },
      ]),
    ).toEqual([]);
  });
});

describe('a draft made in the chat names its base (S10h)', () => {
  const base = (party: 'own' | 'competitor'): Reason => ({
    kind: 'base',
    at: 0,
    field: 'spin_value',
    value: 90,
    source:
      party === 'own'
        ? { party, promotion_id: 'o1', promotion_name: 'Our welcome', label: 'you' }
        : { party, promotion_id: 'p1', promotion_name: 'Welcome', label: 'rival.example' },
    text: '',
  });

  it('a value copied from your promotion', () => {
    expect(reasonCaption(base('own'), 'AMD')).toBe('From your promotion Our welcome');
  });

  it("a value copied from a competitor's promotion", () => {
    expect(reasonCaption(base('competitor'), 'AMD')).toBe('From rival.example · Welcome');
  });

  it('the line under the title says the chat made it, and from what', () => {
    const line = { vertical: 'casino', row: 'signup_reward', form: 'free_spins' } as const;
    expect(
      originLine({
        kind: 'chat',
        ...line,
        covered_by: 1,
        base: { party: 'own', promotion_id: 'o1', promotion_name: 'Our welcome', label: 'you' },
      }),
    ).toBe('Made in the chat from your promotion Our welcome.');
    expect(originLine({ kind: 'gap', ...line, covered_by: 2 })).toBe(
      'Fills a gap: 2 competitors offer it and you do not.',
    );
  });
});
