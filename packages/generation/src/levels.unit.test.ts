/**
 * Drafts of a line whose competitor offer has levels (owner decision 2026-12-02, after the second
 * user test: "Copy all levels"). A deposit offer stated as three levels (first, second and third
 * deposit) used to give an empty draft: the generator read only values set on the component itself.
 * Now the draft copies every level, each value pitched by the stance against that competitor's
 * value of the same level, and limits, rule repairs and chat edits reach each level.
 */
import { bundledCategoryMap, checkPromotion, loadRuleset } from '@betpromo/compliance';
import { describe, expect, it } from 'vitest';
import { recordEdits, whyRefused } from './chat.ts';
import { generateLine } from './generate.ts';
import { applyPatch } from './patch.ts';
import { draftFromBase } from './base-draft.ts';
import { valueFor } from './stance.ts';
import { DEPOSIT_BONUS, CASHBACK, promo, reparse } from './test-support.ts';
import type {
  CompetitorInput,
  ComplianceContext,
  GeneratedPromotion,
  GenerationInput,
  Reason,
  TargetLine,
} from './types.ts';
import { parseToolInput } from './agent/tools.ts';

const LEVELS = [
  {
    condition: 'First deposit',
    min_deposit: 1000,
    match_percent: 100,
    max_win: 3000,
    wagering_requirement: 5,
  },
  {
    condition: 'Second deposit',
    min_deposit: 5000,
    match_percent: 120,
    max_win: 30000,
    wagering_requirement: 5,
  },
  {
    condition: 'Third deposit',
    min_deposit: 10000,
    match_percent: 150,
    max_win: 50000,
    wagering_requirement: 5,
  },
] as const;

const TOTO: CompetitorInput = {
  id: 'c-toto',
  label: 'toto.example',
  presence: { casino: 'present' },
  promotions: [
    {
      id: 't1',
      promotion: promo(
        'Toto welcome',
        'multi',
        DEPOSIT_BONUS,
        { wagering_applies_to: 'bonus', levels: LEVELS },
        { currency: 'AMD' },
      ),
    },
  ],
};

const LINE: TargetLine = { vertical: 'casino', row: 'deposit_offer', form: 'bonus' };

function lineInput(overrides: Partial<GenerationInput> = {}): GenerationInput & {
  line: TargetLine;
} {
  return {
    verticals: ['casino'],
    own: [promo('Our cashback', 'casino', CASHBACK, { cashback_percent: 10 }, { currency: 'AMD' })],
    competitors: [TOTO],
    settings: { count: 1, verticals: ['casino'], stance: 'conservative' },
    line: LINE,
    ...overrides,
  };
}

const component = (g: GeneratedPromotion) =>
  g.promotion.components[0] as unknown as Record<string, unknown>;
const levelsOf = (g: GeneratedPromotion) =>
  component(g)['levels'] as readonly Record<string, unknown>[];
const reasonAt = (g: GeneratedPromotion, level: number, field: string): Reason | undefined =>
  g.reasons.find((r) => r.at === 0 && r.level === level && r.field === field);

describe('a gap line whose competitor offer has levels', () => {
  it('copies every level with its condition and values (conservative: the same values)', () => {
    const g = generateLine(lineInput());
    expect(levelsOf(g)).toEqual(LEVELS);
    // A field set in the levels is never also set on the component or the promotion.
    expect(component(g)['match_percent']).toBeUndefined();
    expect(g.promotion.min_deposit).toBeUndefined();
    expect(g.promotion.currency).toBe('AMD');
    expect(component(g)['wagering_applies_to']).toBe('bonus');
    expect(reparse(g.promotion)).toEqual(g.promotion);
  });

  it('gives every level value a reason naming the competitor value of the same level', () => {
    const g = generateLine(lineInput());
    LEVELS.forEach((level, i) => {
      const reason = reasonAt(g, i, 'match_percent');
      expect(reason).toMatchObject({
        kind: 'value',
        value: level.match_percent,
        sources: [
          {
            competitor_label: 'toto.example',
            promotion_name: 'Toto welcome',
            value: level.match_percent,
          },
        ],
      });
      expect(reason?.text).toContain(`Level ${String(i + 1)} (${level.condition})`);
      expect(reasonAt(g, i, 'condition')).toMatchObject({
        kind: 'most_common',
        value: level.condition,
      });
    });
    // The level values are the only values: no flat reason for a field the levels hold.
    expect(
      g.reasons.find((r) => r.level === undefined && r.field === 'match_percent'),
    ).toBeUndefined();
  });

  it('pitches each level against the same level by the aggressive stance', () => {
    const g = generateLine(
      lineInput({ settings: { count: 1, verticals: ['casino'], stance: 'aggressive' } }),
    );
    const levels = levelsOf(g);
    expect(levels[0]?.['match_percent']).toBe(110);
    LEVELS.forEach((level, i) => {
      for (const field of [
        'min_deposit',
        'match_percent',
        'max_win',
        'wagering_requirement',
      ] as const) {
        expect(levels[i]?.[field]).toBe(valueFor('aggressive', field, [level[field]]).value);
      }
      expect(levels[i]?.['condition']).toBe(level.condition);
    });
  });

  it('copies deposit tiers (deposits_covered) as levels, so the draft states its match and bonus (user test 8)', () => {
    const tiers: CompetitorInput = {
      ...TOTO,
      promotions: [
        {
          id: 't2',
          promotion: promo(
            'Toto welcome tiers',
            'multi',
            DEPOSIT_BONUS,
            {
              min_deposit: 1000,
              wagering_requirement: 5,
              deposits_covered: [
                { deposit_number: 1, match_percent: 100, max_bonus: 3000 },
                { deposit_number: 2, match_percent: 120, max_bonus: 30000 },
              ],
            },
            { currency: 'AMD' },
          ),
        },
      ],
    };
    const g = generateLine(lineInput({ competitors: [tiers] }));
    expect(levelsOf(g).map((l) => [l['condition'], l['match_percent'], l['max_bonus']])).toEqual([
      ['Deposit 1', 100, 3000],
      ['Deposit 2', 120, 30000],
    ]);
    // Their deposit numbers are structure, not a term the draft states.
    expect(levelsOf(g).every((l) => !('deposit_number' in l))).toBe(true);
  });

  it('does not use levels in another currency than the draft, and says nothing false', () => {
    const g = generateLine(
      lineInput({
        own: [
          promo('Our cashback', 'casino', CASHBACK, { cashback_percent: 10 }, { currency: 'EUR' }),
        ],
      }),
    );
    expect(component(g)['levels']).toBeUndefined();
    expect(reparse(g.promotion)).toEqual(g.promotion);
  });

  it('applies a generation limit to each level, with the reason on that level', () => {
    const g = generateLine(lineInput({ limits: { max_match_percent: 130 } }));
    expect(levelsOf(g).map((l) => l['match_percent'])).toEqual([100, 120, 130]);
    expect(reasonAt(g, 2, 'match_percent')).toMatchObject({
      kind: 'limit',
      applied: true,
      before: 150,
      value: 130,
      previous: { kind: 'value', level: 2 },
    });
    expect(reasonAt(g, 1, 'match_percent')).toMatchObject({ kind: 'value' });
    expect(reparse(g.promotion)).toEqual(g.promotion);
  });

  it('lowers each level wagering to a MAX_WAGERING rule, and the check then passes it', async () => {
    const rules: ComplianceContext = {
      ruleset: loadRuleset({
        internal: [
          {
            id: 'OWN-001',
            jurisdiction: 'internal',
            template: 'MAX_WAGERING',
            value: { max: 4 },
            applies_to: 'any promotion',
            verticals: 'all',
            severity: 'hard',
            text: 'Rule OWN-001.',
            document: 'Acme promotional policy v3',
            url: 'https://acme.example/policy',
            verified_on: '2026-11-27',
            verified_by: 'the customer',
            status: 'active',
          },
        ],
        regulatory: [],
        categories: bundledCategoryMap(),
      }),
      jurisdictions: [],
      observedOn: '2026-12-02',
    };
    const g = generateLine(lineInput({ rules }));
    expect(levelsOf(g).map((l) => l['wagering_requirement'])).toEqual([4, 4, 4]);
    expect(reasonAt(g, 0, 'wagering_requirement')).toMatchObject({
      kind: 'rule',
      rule_id: 'OWN-001',
      applied: true,
      before: 5,
      value: 4,
    });
    const report = await checkPromotion({ promotion: g.promotion, ...rules, draft: true });
    expect(report.results.find((r) => r.rule_id === 'OWN-001')?.outcome).toBe('no_breach');
  });
});

describe('a chat change to one level', () => {
  it('sets a value in that level only, and records the edit on that level', () => {
    const g = generateLine(lineInput());
    const patch = {
      ops: [{ op: 'set', at: 0, level: 1, field: 'match_percent', value: 130 }],
    } as const;
    const changed = applyPatch(g.promotion, patch);
    const levels = (changed.components[0] as unknown as Record<string, unknown>)[
      'levels'
    ] as Record<string, unknown>[];
    expect(levels.map((l) => l['match_percent'])).toEqual([100, 130, 150]);
    const edited = recordEdits(g.reasons, patch, g.promotion);
    const reason = edited.find((r) => r.level === 1 && r.field === 'match_percent');
    expect(reason).toMatchObject({
      kind: 'edited',
      value: 130,
      previous: { kind: 'value', level: 1 },
    });
    expect(reason?.text).toContain('it was 120%');
    // The other levels keep their own reasons.
    expect(edited.find((r) => r.level === 0 && r.field === 'match_percent')?.kind).toBe('value');
  });

  it("records an edit made in the calculator as the calculator's", () => {
    const g = generateLine(lineInput());
    const patch = {
      ops: [{ op: 'set', at: 0, level: 1, field: 'match_percent', value: 130 }],
    } as const;
    const reason = recordEdits(g.reasons, patch, g.promotion, 'calculator').find(
      (r) => r.level === 1 && r.field === 'match_percent',
    );
    expect(reason).toMatchObject({ kind: 'edited', via: 'calculator' });
    expect(reason?.text).toContain('you set it in the calculator');
  });

  it('refuses a level that does not exist, or a level on a promotion-level field', () => {
    const g = generateLine(lineInput());
    expect(() =>
      applyPatch(g.promotion, {
        ops: [{ op: 'set', at: 0, level: 3, field: 'match_percent', value: 1 }],
      }),
    ).toThrow();
    expect(() =>
      applyPatch(g.promotion, {
        ops: [{ op: 'set', at: 'promotion', level: 0, field: 'min_deposit', value: 1 }],
      }),
    ).toThrow();
  });

  it('says in plain words why a change of a level value was refused', () => {
    const g = generateLine(lineInput());
    const flat = { ops: [{ op: 'set', at: 0, field: 'match_percent', value: 130 }] } as const;
    expect(() => applyPatch(g.promotion, flat)).toThrow();
    expect(whyRefused(g.promotion, flat)).toContain(
      'Deposit match is set for each level: change it on each level.',
    );
    const missing = {
      ops: [{ op: 'set', at: 0, level: 5, field: 'match_percent', value: 130 }],
    } as const;
    expect(whyRefused(g.promotion, missing)).toContain('Part 1 has no level 6.');
  });

  it('the chat tool accepts a level and passes it on', () => {
    const parsed = parseToolInput('propose_change', {
      patch: { ops: [{ op: 'set', at: 0, level: 2, field: 'wagering_requirement', value: 4 }] },
      summary: 'Lower the third level wagering',
    });
    expect(parsed).toMatchObject({
      ok: true,
      value: {
        patch: { ops: [{ op: 'set', at: 0, level: 2, field: 'wagering_requirement', value: 4 }] },
      },
    });
  });
});

describe('a chat draft from a promotion with levels', () => {
  it('copies the levels with one reason per level value, and edits one level', () => {
    const base = TOTO.promotions[0]?.promotion as Parameters<typeof draftFromBase>[0]['base'];
    const made = draftFromBase({
      base,
      ref: {
        party: 'competitor',
        promotion_id: 't1',
        promotion_name: 'Toto welcome',
        label: 'toto.example',
      },
      line: LINE,
      patch: { ops: [{ op: 'set', at: 0, level: 2, field: 'wagering_requirement', value: 4 }] },
      coveredBy: 1,
    });
    if ('refused' in made) throw new Error(made.refused);
    const levels = levelsOf(made);
    expect(levels.map((l) => l['wagering_requirement'])).toEqual([5, 5, 4]);
    expect(reasonAt(made, 0, 'match_percent')).toMatchObject({ kind: 'base', value: 100 });
    expect(reasonAt(made, 0, 'match_percent')?.text).toContain('Level 1: Deposit match 100%');
    expect(reasonAt(made, 2, 'wagering_requirement')).toMatchObject({ kind: 'edited', value: 4 });
    expect(made.reasons.find((r) => r.field === 'levels')).toBeUndefined();
  });
});
