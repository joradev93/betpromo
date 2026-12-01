/**
 * S09 generation (docs/phases/S09-generation.md; design doc 2026-12-01, Part 2). Expected values
 * come from the stance rules as written: conservative = the median competitor value (the less
 * generous middle one for an even count), aggressive = 10% better than the best competitor value.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { COMPONENT_FIELD_NAMES, FIELD_KIND, LOGIC_QUESTION_NAMES, rowOf } from '@betpromo/domain';
import { valueText } from '@betpromo/alert/format';
import { describe, expect, it } from 'vitest';
import { STARTERS, generate } from './generate.ts';
import { renderTerms, toDraft } from './render.ts';
import {
  CASHBACK,
  COMPETITORS,
  DEPOSIT_BONUS,
  DEPOSIT_SPINS,
  input,
  promo,
  reparse,
} from './test-support.ts';
import type { GeneratedPromotion, GenerationInput, Reason } from './types.ts';

/** Every value a competitor promotion states for a field, on the promotion or a component. */
function stated(input: GenerationInput, promotionId: string, field: string): unknown[] {
  for (const competitor of input.competitors) {
    for (const { id, promotion } of competitor.promotions) {
      if (id !== promotionId) continue;
      const top = (promotion as unknown as Record<string, unknown>)[field];
      const parts = promotion.components.map((c) => {
        if (field.startsWith('logic.')) {
          return (c.logic as Record<string, { value: string } | undefined>)[field.slice(6)]?.value;
        }
        return (c as unknown as Record<string, unknown>)[field];
      });
      return [top, ...parts].filter((v) => v !== undefined);
    }
  }
  return [];
}

function reasonFor(g: GeneratedPromotion, at: 'promotion' | number, field: string): Reason {
  const found = g.reasons.filter((r) => r.at === at && r.field === field);
  expect(found, `one reason for ${String(at)}.${field}`).toHaveLength(1);
  return found[0] as Reason;
}

const fieldsOf = (o: object, skip: readonly string[]) =>
  Object.keys(o).filter((k) => !skip.includes(k));

/** The currency a competitor promotion states, by its id. */
function currencyOfSource(input: GenerationInput, promotionId: string): string | undefined {
  for (const competitor of input.competitors) {
    for (const { id, promotion } of competitor.promotions) {
      if (id === promotionId) return promotion.currency;
    }
  }
  return undefined;
}

const isMoney = (field: string): boolean =>
  field === 'min_deposit' || (FIELD_KIND as Record<string, string>)[field] === 'money';

/**
 * Every set field has one reason whose value is the stored value, pointing at competitor values
 * that really state it; a money value comes only from competitor promotions in the promotion's
 * own currency.
 */
function expectJustified(g: GeneratedPromotion, from: GenerationInput): void {
  const p = g.promotion;
  const expectSources = (field: string, reason: Reason) => {
    if (reason.kind !== 'value' && reason.kind !== 'most_common') return;
    expect(reason.sources.length).toBeGreaterThan(0);
    if (reason.kind === 'value' || field === 'wagering_applies_to') {
      for (const s of reason.sources) {
        expect(stated(from, s.promotion_id, field)).toContain(s.value);
      }
    }
    if (isMoney(field) || field === 'currency') {
      expect(p.currency, `${field} is money, so the promotion states a currency`).toBeDefined();
      for (const s of reason.sources) {
        expect(currencyOfSource(from, s.promotion_id), `${field} source ${s.promotion_id}`).toBe(
          p.currency,
        );
      }
    }
  };
  for (const field of fieldsOf(p, ['name', 'raw_text', 'components', 'verticals'])) {
    const reason = reasonFor(g, 'promotion', field);
    expect(reason.kind === 'value' || reason.kind === 'most_common').toBe(true);
    if (reason.kind !== 'value' && reason.kind !== 'most_common') continue;
    expect(reason.value, `promotion.${field}`).toEqual(
      (p as unknown as Record<string, unknown>)[field],
    );
    expectSources(field, reason);
  }
  p.components.forEach((component, i) => {
    for (const field of fieldsOf(component, ['vertical', 'logic'])) {
      const reason = reasonFor(g, i, field);
      expect(reason.kind === 'value' || reason.kind === 'most_common').toBe(true);
      if (reason.kind !== 'value' && reason.kind !== 'most_common') continue;
      expect(reason.value, `${String(i)}.${field}`).toEqual(
        (component as unknown as Record<string, unknown>)[field],
      );
      expectSources(field, reason);
    }
    for (const q of LOGIC_QUESTION_NAMES) {
      const answer = component.logic[q];
      if (answer === undefined) continue;
      const reason = reasonFor(g, i, `logic.${q}`);
      expect(reason.kind).toBe('logic');
      if (reason.kind !== 'logic') continue;
      expect(reason.value).toBe(answer.value);
      if (reason.rule === 'starter') continue;
      expect(reason.sources.length).toBeGreaterThan(0);
      for (const s of reason.sources) {
        expect(stated(from, s.promotion_id, `logic.${q}`)).toContain(answer.value);
      }
    }
  });
}

/** The promotion is exactly what the domain schema accepts, and its text follows its fields. */
function expectSchemaValid(p: ParsedPromotion): void {
  expect(reparse(p)).toEqual(p);
  expect(p.raw_text).toBe(renderTerms(toDraft(p)));
}

const valueOf = (g: GeneratedPromotion, field: string): unknown =>
  (g.promotion.components[0] as unknown as Record<string, unknown>)[field];

describe('generate: one proposal per gap', () => {
  const from = input();
  const out = generate(from);

  it('proposes the gaps, most-covered first', () => {
    expect(
      out.map((g) => [g.origin.kind, g.origin.row, g.origin.form, g.origin.covered_by]),
    ).toEqual([
      ['gap', 'deposit_offer', 'bonus', 3],
      ['gap', 'deposit_offer', 'free_spins', 2],
    ]);
  });

  it('every generated promotion is schema-valid and its row is the gap row', () => {
    for (const g of out) {
      expectSchemaValid(g.promotion);
      expect(g.promotion.components.map((c) => rowOf(c.logic))).toEqual([g.origin.row]);
      expect(g.promotion.components[0]?.logic.reward_form?.value).toBe(g.origin.form);
    }
  });

  it('carries no field the generator cannot justify', () => {
    for (const g of out) expectJustified(g, from);
    for (const g of generate(input({ settings: { ...from.settings, stance: 'aggressive' } }))) {
      expectJustified(g, from);
    }
  });

  it('conservative: the median competitor value, money only in the most common currency', () => {
    const [bonus, spins] = out as [GeneratedPromotion, GeneratedPromotion];
    // match 100, 100, 50 → 100; wagering on bonus 35, 30, 40 → 35.
    expect(valueOf(bonus, 'match_percent')).toBe(100);
    expect(valueOf(bonus, 'wagering_requirement')).toBe(35);
    expect(valueOf(bonus, 'wagering_applies_to')).toBe('bonus');
    // max bonus in GBP only (gamma's 500 is EUR): 200, 100 → the less generous middle, 100.
    expect(valueOf(bonus, 'max_bonus')).toBe(100);
    // min deposit GBP 20, 10: less is better, so the less generous middle is 20.
    expect(bonus.promotion.min_deposit).toBe(20);
    expect(bonus.promotion.currency).toBe('GBP');
    // spins 50, 20 → 20; max win 100 → 100.
    expect(valueOf(spins, 'spins_count')).toBe(20);
    expect(valueOf(spins, 'max_win')).toBe(100);
  });

  it('aggressive: better for the player than the best competitor value by 10%', () => {
    const [bonus, spins] = generate(
      input({ settings: { count: 5, verticals: ['casino'], stance: 'aggressive' } }),
    ) as [GeneratedPromotion, GeneratedPromotion];
    expect(valueOf(bonus, 'match_percent')).toBe(110);
    expect(valueOf(bonus, 'max_bonus')).toBe(220);
    expect(valueOf(bonus, 'wagering_requirement')).toBe(27);
    expect(bonus.promotion.min_deposit).toBe(9);
    expect(valueOf(spins, 'spins_count')).toBe(55);
    expect(valueOf(spins, 'max_win')).toBe(110);
  });

  it('a reason names the competitor values and the other stance', () => {
    const [bonus] = out as [GeneratedPromotion];
    const reason = reasonFor(bonus, 0, 'wagering_requirement');
    expect(reason).toMatchObject({
      kind: 'value',
      stance: 'conservative',
      rule: 'median',
      value: 35,
      alternative: { stance: 'aggressive', value: 27 },
    });
    expect(reason.text).toContain('alpha.example');
    expect(reason.text).toContain('beta.example');
  });

  it('omits a field no competitor states rather than filling it', () => {
    const [bonus, spins] = out as [GeneratedPromotion, GeneratedPromotion];
    expect(valueOf(bonus, 'spins_count')).toBeUndefined();
    expect(valueOf(bonus, 'max_win')).toBeUndefined();
    expect(valueOf(spins, 'wagering_requirement')).toBeUndefined();
    expect('expiry_days' in (spins.promotion.components[0] as object)).toBe(false);
  });

  it('respects count', () => {
    expect(
      generate(input({ settings: { count: 1, verticals: ['casino'], stance: 'conservative' } })),
    ).toHaveLength(1);
  });

  it('is deterministic', () => {
    expect(generate(input())).toEqual(out);
  });
});

describe('generate: zero gaps still returns a lineup', () => {
  it('the operator already covers every competitor line: the most common lines', () => {
    const own = COMPETITORS.flatMap((c) => c.promotions.map((p) => p.promotion)).filter((p) =>
      p.components.every((c) => c.vertical === 'casino'),
    );
    const from = input({ own });
    const out = generate(from);
    expect(out.length).toBeGreaterThan(0);
    expect(out.map((g) => g.origin.kind)).toEqual(out.map(() => 'common'));
    expect(out[0]?.origin).toMatchObject({ row: 'deposit_offer', form: 'bonus', covered_by: 3 });
    for (const g of out) {
      expectSchemaValid(g.promotion);
      expectJustified(g, from);
    }
  });

  it('no website (no own promotions): the most common competitor lines', () => {
    const out = generate(input({ own: [] }));
    expect(out.map((g) => [g.origin.kind, g.origin.form])).toEqual([
      ['common', 'bonus'],
      ['common', 'free_spins'],
    ]);
  });

  it('no competitors either: a starter lineup with logic answers only, no values', () => {
    const out = generate(
      input({
        own: [],
        competitors: [],
        verticals: ['casino', 'live_casino'],
        settings: { count: 4, verticals: ['casino', 'live_casino'], stance: 'aggressive' },
      }),
    );
    expect(out).toHaveLength(4);
    for (const g of out) {
      expect(g.origin.kind).toBe('starter');
      expectSchemaValid(g.promotion);
      expect(g.promotion.components.map((c) => rowOf(c.logic))).toEqual([g.origin.row]);
      const component = g.promotion.components[0] as object;
      const values = Object.keys(component).filter((k) => k !== 'vertical' && k !== 'logic');
      expect(values).toEqual([]);
      expect(
        Object.keys(g.promotion).filter(
          (k) => !['name', 'raw_text', 'components', 'verticals'].includes(k),
        ),
      ).toEqual([]);
      for (const r of g.reasons) expect(r).toMatchObject({ kind: 'logic', rule: 'starter' });
    }
    // Round robin: both chosen verticals appear.
    expect(new Set(out.map((g) => g.origin.vertical))).toEqual(new Set(['casino', 'live_casino']));
  });

  it('every starter answers to a real comparison row', () => {
    for (const list of Object.values(STARTERS)) {
      for (const answers of list) {
        const logic = Object.fromEntries(
          Object.entries(answers).map(([q, value]) => [q, { value, evidence: value }]),
        );
        expect(['unclassified', 'no_matching_row']).not.toContain(rowOf(logic));
      }
    }
  });
});

describe('generate: never outside the active verticals', () => {
  it('a competitor sports gap is not proposed to a casino operator', () => {
    const out = generate(
      input({ settings: { count: 20, verticals: ['casino'], stance: 'conservative' } }),
    );
    for (const g of out) {
      expect(g.origin.vertical).toBe('casino');
      for (const c of g.promotion.components) expect(c.vertical).toBe('casino');
      expect(g.promotion.verticals).toEqual(['casino']);
    }
  });

  it('a competitor multi component counts, but the proposal takes the line vertical', () => {
    const multi = {
      id: 'c-multi',
      label: 'multi.example',
      presence: { casino: 'present' as const },
      promotions: [
        {
          id: 'm1',
          promotion: promo('Multi welcome', 'multi', DEPOSIT_BONUS, { match_percent: 100 }),
        },
      ],
    };
    const out = generate(input({ competitors: [multi] }));
    expect(out.map((g) => g.origin.vertical)).toEqual(['casino']);
    expect(out[0]?.promotion.components[0]?.vertical).toBe('casino');
  });

  it('rejects settings that name a vertical the operator does not run', () => {
    expect(() =>
      generate(input({ settings: { count: 3, verticals: ['sports'], stance: 'conservative' } })),
    ).toThrow(/active verticals/);
    expect(() =>
      generate(input({ settings: { count: 3, verticals: ['multi'], stance: 'conservative' } })),
    ).toThrow(/active verticals/);
  });

  it('a starter lineup stays inside the chosen verticals', () => {
    const out = generate(
      input({
        own: [],
        competitors: [],
        verticals: ['casino', 'live_casino', 'multi'],
        settings: { count: 20, verticals: ['live_casino'], stance: 'conservative' },
      }),
    );
    expect(out.length).toBe(STARTERS.live_casino.length);
    for (const g of out) expect(g.promotion.verticals).toEqual(['live_casino']);
  });

  it('only fields of the shared catalogue are set', () => {
    for (const g of generate(input())) {
      for (const c of g.promotion.components) {
        for (const k of fieldsOf(c, ['vertical', 'logic'])) {
          expect(COMPONENT_FIELD_NAMES as readonly string[]).toContain(k);
        }
      }
    }
  });
});

/** One competitor with the given promotions, present in casino. */
const rival = (promotions: GenerationInput['competitors'][number]['promotions']) => ({
  id: 'c-rival',
  label: 'rival.example',
  presence: { casino: 'present' as const },
  promotions,
});
const aggressive = { count: 5, verticals: ['casino' as const], stance: 'aggressive' as const };

describe('generate: an aggressive reason states the real difference (review finding 7)', () => {
  it('the one-unit minimum: 5 spins become 6, and the reason says 1 more, not 10%', () => {
    const from = input({
      own: [],
      competitors: [
        rival([
          {
            id: 'r1',
            promotion: promo('Rival spins', 'casino', DEPOSIT_SPINS, { spins_count: 5 }),
          },
        ]),
      ],
      settings: aggressive,
    });
    const [g] = generate(from) as [GeneratedPromotion];
    expect(valueOf(g, 'spins_count')).toBe(6);
    const reason = reasonFor(g, 0, 'spins_count');
    expect(reason.text).not.toMatch(/10%/);
    expect(reason.text).toMatch(/\b1 more than the best competitor value, 5\b/);
    expectJustified(g, from);
  });

  it('the cap: cashback 95% becomes 100%, and the reason says 5 points more and why it stops', () => {
    const from = input({
      own: [],
      competitors: [
        rival([
          {
            id: 'r1',
            promotion: promo('Rival cashback', 'casino', CASHBACK, { cashback_percent: 95 }),
          },
        ]),
      ],
      settings: aggressive,
    });
    const [g] = generate(from) as [GeneratedPromotion];
    expect(valueOf(g, 'cashback_percent')).toBe(100);
    const reason = reasonFor(g, 0, 'cashback_percent');
    expect(reason.text).not.toMatch(/10% better/);
    expect(reason.text).toMatch(/5 percentage points more than the best competitor value, 95%/);
    expect(reason.text).toMatch(/100% is the most it can be/);
  });
});

describe('generate: aggressive never reaches 0 wagering or a 0 minimum deposit (review finding 8)', () => {
  it('wagering 1x and a 0.01 minimum deposit are matched, not lowered to 0', () => {
    const from = input({
      own: [],
      competitors: [
        rival([
          {
            id: 'r1',
            promotion: promo(
              'Rival welcome',
              'casino',
              DEPOSIT_BONUS,
              { match_percent: 100, wagering_requirement: 1, wagering_applies_to: 'bonus' },
              { currency: 'GBP', min_deposit: 0.01 },
            ),
          },
        ]),
      ],
      settings: aggressive,
    });
    const [g] = generate(from) as [GeneratedPromotion];
    expect(valueOf(g, 'wagering_requirement')).toBe(1);
    expect(valueOf(g, 'wagering_applies_to')).toBe('bonus');
    expect(g.promotion.min_deposit).toBe(0.01);
    expectJustified(g, from);
  });
});

describe("generate: money in the operator's own currency (review finding 9)", () => {
  it('own promotions in EUR: only EUR competitor money is used; none in EUR: money omitted', () => {
    const from = input({
      own: [
        promo('Our cashback', 'casino', CASHBACK, { cashback_percent: 10 }, { currency: 'EUR' }),
      ],
    });
    const [bonus, spins] = generate(from) as [GeneratedPromotion, GeneratedPromotion];
    // Only gamma states EUR: its 500 max bonus; it states no minimum deposit.
    expect(bonus.promotion.currency).toBe('EUR');
    expect(valueOf(bonus, 'max_bonus')).toBe(500);
    expect(bonus.promotion.min_deposit).toBeUndefined();
    expect(reasonFor(bonus, 'promotion', 'currency').text).toMatch(/your own promotions/);
    // The spins line is in GBP only: its max win is left out, never converted; spins stay.
    expect(valueOf(spins, 'max_win')).toBeUndefined();
    expect(spins.promotion.currency).toBeUndefined();
    expect(valueOf(spins, 'spins_count')).toBe(20);
    for (const g of [bonus, spins]) expectJustified(g, from);
  });
});

describe('a competitor with several source promotions is named once (review finding)', () => {
  const two = (stance: 'conservative' | 'aggressive') =>
    generate(
      input({
        competitors: [
          {
            id: 'c-leo',
            label: 'leovegas.com',
            presence: { casino: 'present' },
            promotions: ['Leo welcome', 'Leo reload'].map((name, i) => ({
              id: `leo${String(i)}`,
              promotion: promo(
                name,
                'casino',
                DEPOSIT_BONUS,
                { match_percent: 100, max_bonus: [150, 100][i] },
                { currency: 'EUR' },
              ),
            })),
          },
        ],
        settings: { count: 1, verticals: ['casino'], stance },
      }),
    );

  it('the reason text groups both values under one competitor name', () => {
    const [g] = two('conservative') as [GeneratedPromotion];
    const reason = reasonFor(g, 0, 'max_bonus');
    expect(reason.text.match(/leovegas\.com/g)).toHaveLength(1);
    expect(reason.text).toContain(
      `${valueText('max_bonus', 150, 'EUR')} and ${valueText('max_bonus', 100, 'EUR')} (leovegas.com · Leo welcome and Leo reload)`,
    );
  });
});
