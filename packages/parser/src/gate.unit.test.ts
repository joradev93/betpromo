import { activeVerticals } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { gate, salvage, toDomainInput } from './gate.ts';

const casino = activeVerticals(['casino']);
const TEXT = '# Weekly Cashback\n- Get 10% back on net losses\n[image: banner]\nCLAIM';
const ctx = { verticals: casino, text: TEXT };

const shareBack = { effect: { value: 'share_back', evidence: '10% back' } };

/** A flat (already decoded) promotion. */
const cashback = (extra: Record<string, unknown> = {}) => ({
  name: 'Weekly Cashback',
  raw_text: 'Weekly Cashback\nGet 10% back on net losses',
  components: [{ vertical: 'casino', logic: shareBack, cashback_percent: 10, ...extra }],
});

const notStated = { value: 'not_stated', evidence: '' };

/** The same promotion as the model returns it (JSON-text envelope). */
const envelope = (component: Record<string, unknown> = {}, promotionFields = '{}') => ({
  name: 'Weekly Cashback',
  raw_text: 'Weekly Cashback\nGet 10% back on net losses',
  promotion_fields: promotionFields,
  components: [
    {
      vertical: 'casino',
      attaches_to: notStated,
      earned_when: notStated,
      effect: { value: 'share_back', evidence: '10% back' },
      reward_form: notStated,
      fields: '{"cashback_percent": 10}',
      ...component,
    },
  ],
});

describe('toDomainInput', () => {
  it('strips null, empty strings, empty lists and empty objects at every depth', () => {
    const input = {
      ...cashback({ max_amount: null, conditions: '', eligible_games: [] }),
      currency: null,
      country_restrictions: [],
    };
    expect(toDomainInput(input)).toEqual(cashback());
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

  it('decodes the envelope into vertical, logic answers and flat value fields', () => {
    expect(toDomainInput(envelope({}, '{"currency": "GBP", "terms_url": null}'))).toEqual({
      ...cashback(),
      currency: 'GBP',
    });
  });

  it('drops not_stated answers', () => {
    const out = toDomainInput(envelope()) as { components: { logic: object }[] };
    expect(Object.keys(out.components[0]?.logic ?? {})).toEqual(['effect']);
  });

  it('never lets fields text override vertical or logic', () => {
    const out = toDomainInput(
      envelope({ fields: '{"vertical": "sports", "logic": {}, "cashback_percent": 10}' }),
    ) as { components: { vertical: string; logic: object }[] };
    expect(out.components[0]?.vertical).toBe('casino');
    expect(out.components[0]?.logic).toEqual(shareBack);
  });
});

describe('gate', () => {
  it('accepts a valid promotion and derives its verticals', () => {
    const { accepted, rejected } = gate([envelope()], ctx);
    expect(rejected).toEqual([]);
    expect(accepted[0]?.verticals).toEqual(['casino']);
  });

  it('names the allowed values for an unknown answer', () => {
    const item = cashback({ logic: { effect: { value: 'loss', evidence: '10% back' } } });
    const reasons = gate([item], ctx).rejected[0]?.reasons.join(' ') ?? '';
    expect(reasons).toMatch(/share_back/);
  });

  it("rejects evidence not in the promotion's raw_text", () => {
    const item = cashback({ logic: { effect: { value: 'share_back', evidence: 'CLAIM' } } });
    expect(gate([item], ctx).rejected[0]?.reasons.join(' ')).toMatch(/evidence/);
  });

  it('drops components outside the active verticals, keeps multi', () => {
    const item = {
      ...cashback(),
      components: [
        { vertical: 'sports', logic: shareBack },
        { vertical: 'multi', logic: shareBack },
      ],
    };
    const { accepted, rejected } = gate([item], ctx);
    expect(rejected).toEqual([]);
    expect(accepted[0]?.components.map((c) => c.vertical)).toEqual(['multi']);
  });

  it('drops an out-of-scope component the model labelled in its envelope', () => {
    const { accepted, rejected } = gate([envelope({ vertical: 'sports' })], ctx);
    expect({ accepted, rejected }).toEqual({ accepted: [], rejected: [] });
  });

  it('rejects a promotion with no components, saying a title-only card is one component', () => {
    const { rejected } = gate(
      [envelope({}, '{}')].map((e) => ({ ...e, components: [] })),
      ctx,
    );
    expect(rejected[0]?.reasons.join(' ')).toMatch(
      /at least one component.*every answer not_stated/,
    );
  });

  it("checks evidence against raw_text in page order, never against the model's order", () => {
    const page = 'Cash Week\nGet 10% back\non Mondays\non net losses\nCLAIM';
    const item = {
      name: 'Cash Week',
      raw_text: 'Cash Week\non net losses\nGet 10% back',
      components: [
        { vertical: 'casino', logic: { effect: { value: 'share_back', evidence: 'losses Get' } } },
      ],
    };
    const strict = gate([item], { verticals: casino, text: page });
    expect(strict.accepted).toEqual([]);
    expect(strict.rejected[0]?.reasons.join(' ')).toMatch(/evidence/);
    const kept = salvage([item], { verticals: casino, text: page });
    expect(kept.accepted[0]?.raw_text).toBe('Cash Week\nGet 10% back\non net losses');
    expect(kept.removed.join(' ')).toMatch(/logic\.effect/);
  });

  it('drops a promotion with no component in the active verticals, without a rejection', () => {
    const item = { ...cashback(), components: [{ vertical: 'sports', logic: shareBack }] };
    expect(gate([item], ctx)).toEqual({ accepted: [], rejected: [] });
  });

  it('accepts verbatim raw_text lines given out of order and stores them in page order', () => {
    const swapped = { ...cashback(), raw_text: 'Get 10% back on net losses\nWeekly Cashback' };
    const { accepted, rejected } = gate([swapped], ctx);
    expect(rejected).toEqual([]);
    expect(accepted[0]?.raw_text).toBe('Weekly Cashback\nGet 10% back on net losses');
  });

  it('rejects raw_text that is not on the page', () => {
    const invented = { ...cashback(), raw_text: 'Weekly Cashback\nGet 10% back on gross losses' };
    expect(gate([invented], ctx).rejected[0]?.reasons.join(' ')).toMatch(/raw_text.*gross losses/);
  });

  it('rejects component fields put in promotion_fields, saying where they belong', () => {
    const { rejected } = gate([envelope({}, '{"currency": "GBP", "min_stake": 100}')], ctx);
    expect(rejected[0]?.reasons.join(' ')).toMatch(
      /promotion_fields holds component fields \(min_stake\); put them in a component's fields/,
    );
  });

  it('rejects fields text that is not a JSON object, naming the field', () => {
    const { rejected } = gate([envelope({ fields: 'cashback 10%' })], ctx);
    expect(rejected[0]?.reasons.join(' ')).toMatch(/components\[0\]\.fields is not a JSON object/);
  });

  it('rejects anything that is not an object, without throwing', () => {
    const { accepted, rejected } = gate([null, 'text', 42, []], ctx);
    expect(accepted).toEqual([]);
    expect(rejected.map((r) => r.index)).toEqual([0, 1, 2, 3]);
  });
});

describe('salvage', () => {
  it('removes only the values the domain rejects, and reports each removal', () => {
    const out = salvage([{ ...cashback(), bonus_code: 'X' }], ctx);
    expect(out.accepted).toHaveLength(1);
    expect(out.removed.join(' ')).toMatch(/bonus_code/);
  });

  it('salvage removes a bad answer but keeps the component', () => {
    const item = cashback({
      logic: {
        effect: { value: 'share_back', evidence: '10% back' },
        reward_form: { value: 'cash', evidence: 'not on the page' },
      },
    });
    const out = salvage([item], ctx);
    expect(out.accepted[0]?.components[0]?.logic).toEqual(shareBack);
    expect(out.removed.join(' ')).toMatch(/logic\.reward_form/);
  });

  it('never salvages a promotion whose raw_text is not on the page', () => {
    const out = salvage([{ ...cashback(), raw_text: 'Invented text' }], ctx);
    expect(out.accepted).toEqual([]);
    expect(out.rejected).toHaveLength(1);
  });
});
