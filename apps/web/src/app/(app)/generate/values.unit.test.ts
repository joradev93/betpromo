/** The caption under a generated value names each competitor once (review finding). */
import { valueText } from '@betpromo/alert/format';
import type { Reason, SourceValue } from '@betpromo/generation';
import { LIMIT_LABEL as GENERATION_LIMIT_LABEL } from '@betpromo/generation';
import { LIMIT_LABEL } from './copy.ts';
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
    expect(caption).toBe(`Middle value, from leovegas.com ${money(0.15)}`);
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
