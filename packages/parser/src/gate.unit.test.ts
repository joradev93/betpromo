import { activeTypes } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { gate, salvage, toDomainInput } from './gate.ts';
import { parserTypes } from './instructions.ts';

const casino = parserTypes(activeTypes(['casino']));
const TEXT = '# Weekly Cashback\n- Get 10% back on net losses\n[image: banner]\nCLAIM';

const cashback = (extra: Record<string, unknown> = {}) => ({
  name: 'Weekly Cashback',
  raw_text: 'Weekly Cashback\nGet 10% back on net losses',
  components: [{ type: 'cashback', vertical: 'casino', cashback_percent: 10, ...extra }],
});

describe('toDomainInput', () => {
  it('strips null, empty strings, empty lists and empty objects at every depth', () => {
    const input = {
      ...cashback({ max_amount: null, conditions: '', eligible_games: [], basis: undefined }),
      currency: null,
      country_restrictions: [],
    };
    expect(toDomainInput(input)).toEqual(cashback());
  });

  it('trims text values and drops text that is only whitespace', () => {
    expect(toDomainInput({ name: '  Weekly Cashback ', conditions: '   ' })).toEqual({
      name: 'Weekly Cashback',
    });
  });

  it('turns contribution pairs into a contribution map, also inside levels', () => {
    const pairs = [
      { name: 'slots', percent: 100 },
      { name: 'table games', percent: 10 },
    ];
    const out = toDomainInput(cashback({ game_contribution: pairs })) as {
      components: Record<string, unknown>[];
    };
    expect(out.components[0]?.['game_contribution']).toEqual({ slots: 100, 'table games': 10 });
  });
});

describe('gate raw_text order', () => {
  it('accepts verbatim lines given out of order and stores them in page order', () => {
    const swapped = { ...cashback(), raw_text: 'Get 10% back on net losses\nWeekly Cashback' };
    const { accepted, rejected } = gate([swapped], { types: casino, text: TEXT });
    expect(rejected).toEqual([]);
    expect(accepted[0]?.raw_text).toBe('Weekly Cashback\nGet 10% back on net losses');
  });
});

describe('toDomainInput with the JSON-text envelope', () => {
  it('decodes promotion_fields and each component fields text into flat domain fields', () => {
    const model = {
      name: 'Weekly Cashback',
      raw_text: 'Weekly Cashback',
      promotion_fields: '{"currency": "GBP", "terms_url": null}',
      components: [{ type: 'cashback', vertical: 'casino', fields: '{"cashback_percent": 10}' }],
    };
    expect(toDomainInput(model)).toEqual({
      name: 'Weekly Cashback',
      raw_text: 'Weekly Cashback',
      currency: 'GBP',
      components: [{ type: 'cashback', vertical: 'casino', cashback_percent: 10 }],
    });
  });

  it('never lets fields text override type, vertical, name or raw_text', () => {
    const model = {
      name: 'A',
      raw_text: 'A',
      promotion_fields: '{"name": "B"}',
      components: [{ type: 'cashback', vertical: 'casino', fields: '{"type": "acca_boost"}' }],
    };
    const out = toDomainInput(model) as { name: string; components: { type: string }[] };
    expect(out.name).toBe('A');
    expect(out.components[0]?.type).toBe('cashback');
  });

  it('rejects component fields put in promotion_fields, saying where they belong', () => {
    const model = {
      name: 'Weekly Cashback',
      raw_text: 'Weekly Cashback\nGet 10% back on net losses',
      promotion_fields: '{"currency": "GBP", "min_stake": 100}',
      components: [{ type: 'cashback', vertical: 'casino', fields: '{}' }],
    };
    const { rejected } = gate([model], { types: casino, text: TEXT });
    expect(rejected[0]?.reasons.join(' ')).toMatch(
      /promotion_fields holds component fields \(min_stake\); put them in a component's fields/,
    );
  });

  it('rejects fields text that is not a JSON object, naming the field', () => {
    const model = {
      name: 'Weekly Cashback',
      raw_text: 'Weekly Cashback\nGet 10% back on net losses',
      promotion_fields: '{}',
      components: [{ type: 'cashback', vertical: 'casino', fields: 'cashback 10%' }],
    };
    const { rejected } = gate([model], { types: casino, text: TEXT });
    expect(rejected[0]?.reasons.join(' ')).toMatch(/components\[0\]\.fields is not a JSON object/);
  });
});

describe('gate', () => {
  const ctx = { types: casino, text: TEXT };

  it('accepts a valid promotion and derives its verticals', () => {
    const { accepted, rejected } = gate([cashback()], ctx);
    expect(rejected).toEqual([]);
    expect(accepted[0]?.verticals).toEqual(['casino']);
  });

  it('rejects a component type outside the active subset', () => {
    const item = { ...cashback(), components: [{ type: 'acca_boost', vertical: 'sports' }] };
    const { accepted, rejected } = gate([item], ctx);
    expect(accepted).toEqual([]);
    expect(rejected[0]?.reasons.join(' ')).toMatch(/acca_boost.*not in the active subset/);
  });

  it('accepts other in any subset', () => {
    const item = {
      ...cashback(),
      components: [{ type: 'other', vertical: 'multi', unclassified_wording: 'Spin the wheel' }],
    };
    expect(gate([item], ctx).accepted).toHaveLength(1);
  });

  it('rejects raw_text that is not on the page, and accepts whitespace differences', () => {
    const invented = { ...cashback(), raw_text: 'Weekly Cashback\nGet 20% back' };
    expect(gate([invented], ctx).rejected[0]?.reasons.join(' ')).toMatch(/raw_text.*Get 20% back/);
    const spaced = { ...cashback(), raw_text: 'Weekly   Cashback\n\nGet 10%  back on net losses ' };
    expect(gate([spaced], ctx).accepted).toHaveLength(1);
  });

  it('surfaces domain errors as reasons', () => {
    const item = {
      ...cashback(),
      components: [
        { type: 'cashback', vertical: 'casino', choice_group: 'B' },
        { type: 'cashback', vertical: 'casino', choice_group: 'B' },
      ],
    };
    expect(gate([item], ctx).rejected[0]?.reasons.join(' ')).toMatch(/choice_group "B"/);
  });

  it('gives no game_contribution key when the page states none (phase test)', () => {
    const { accepted } = gate([cashback({ game_contribution: null })], ctx);
    expect(accepted[0]?.components[0]).not.toHaveProperty('game_contribution');
  });

  it('rejects anything that is not an object, without throwing', () => {
    const { accepted, rejected } = gate([null, 'text', 42, []], ctx);
    expect(accepted).toEqual([]);
    expect(rejected.map((r) => r.index)).toEqual([0, 1, 2, 3]);
    expect(rejected[0]?.name).toBe('(no name)');
  });
});

describe('salvage', () => {
  const ctx = { types: casino, text: TEXT };

  it('removes only the values the domain rejects, and reports each removal', () => {
    const item = cashback({
      max_amount: 50,
      levels: [
        { condition: 'Level 1', cashback_percent: 5, max_amount: 10 },
        { condition: 'Level 2', cashback_percent: 10, max_amount: 20 },
      ],
    });
    const out = salvage([item], ctx);
    expect(out.accepted).toHaveLength(1);
    const c = out.accepted[0]?.components[0] as Record<string, unknown>;
    expect(c['max_amount']).toBe(50);
    expect(out.removed.join(' ')).toMatch(/levels/);
  });

  it('removes an unrecognized key', () => {
    const out = salvage([{ ...cashback(), bonus_code: 'X' }], ctx);
    expect(out.accepted).toHaveLength(1);
    expect(out.removed.join(' ')).toMatch(/bonus_code/);
  });

  it('never salvages a promotion whose raw_text is not on the page', () => {
    const out = salvage([{ ...cashback(), raw_text: 'Invented text' }], ctx);
    expect(out.accepted).toEqual([]);
    expect(out.rejected).toHaveLength(1);
  });

  it('drops a component whose type is outside the active subset, keeping the rest', () => {
    const item = {
      ...cashback(),
      components: [
        { type: 'cashback', vertical: 'casino' },
        { type: 'acca_boost', vertical: 'sports' },
      ],
    };
    const out = salvage([item], ctx);
    expect(out.accepted[0]?.components.map((c) => c.type)).toEqual(['cashback']);
    expect(out.removed.join(' ')).toMatch(/acca_boost/);
  });
});
