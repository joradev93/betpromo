import { activeVerticals } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { dropNeverWritten, gate, salvage, toDomainInput } from './gate.ts';
import { numberLines, pageLines } from './lines.ts';

const casino = activeVerticals(['casino']);
const TEXT = '# Weekly Cashback\n- Get 10% back on net losses\n[image: banner]\nCLAIM';
/** The gate is given the numbered page text, as the model is. */
const ctx = { verticals: casino, text: numberLines(TEXT) };
const LINES = pageLines(ctx.text);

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
  raw_lines: [{ from: 1, to: 2 }] as unknown,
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
    expect(toDomainInput(envelope({}, '{"currency": "GBP", "terms_url": null}'), LINES)).toEqual({
      ...cashback(),
      currency: 'GBP',
    });
  });

  it('drops not_stated answers', () => {
    const out = toDomainInput(envelope(), LINES) as { components: { logic: object }[] };
    expect(Object.keys(out.components[0]?.logic ?? {})).toEqual(['effect']);
  });

  it('never lets fields text override vertical or logic', () => {
    const out = toDomainInput(
      envelope({ fields: '{"vertical": "sports", "logic": {}, "cashback_percent": 10}' }),
      LINES,
    ) as { components: { vertical: string; logic: object }[] };
    expect(out.components[0]?.vertical).toBe('casino');
    expect(out.components[0]?.logic).toEqual(shareBack);
  });
});

describe('gate', () => {
  it('builds raw_text from raw_lines, verbatim from the numbered page, without markers', () => {
    const { accepted, rejected } = gate([envelope()], ctx);
    expect(rejected).toEqual([]);
    expect(accepted[0]?.raw_text).toBe('Weekly Cashback\nGet 10% back on net losses');
  });

  it('rejects raw_lines that are not on the page, with the reason', () => {
    const item = { ...envelope(), raw_lines: [{ from: 3, to: 9 }] };
    expect(gate([item], ctx).rejected[0]?.reasons.join(' ')).toMatch(
      /raw_lines: line 5 is not in the page text/,
    );
  });

  it('rejects an envelope without raw_lines', () => {
    const item = Object.fromEntries(Object.entries(envelope()).filter(([k]) => k !== 'raw_lines'));
    expect(gate([item], ctx).rejected[0]?.reasons.join(' ')).toMatch(/raw_lines is missing/);
  });

  it('says the ranges must cover the evidence when the evidence is outside them', () => {
    const item = { ...envelope(), raw_lines: [{ from: 1, to: 1 }] };
    const reasons = gate([item], ctx).rejected[0]?.reasons.join(' ') ?? '';
    expect(reasons).toMatch(/evidence/);
    expect(reasons).toMatch(/raw_lines must cover every evidence phrase/);
    expect(reasons).toMatch(/never includes the line numbers/);
  });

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
    expect(gate([item], ctx)).toEqual({ accepted: [], rejected: [], notWritten: [] });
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

  it('builds raw_text from raw_lines, and never salvages bad raw_lines', () => {
    expect(salvage([envelope()], ctx).accepted[0]?.raw_text).toBe(
      'Weekly Cashback\nGet 10% back on net losses',
    );
    const out = salvage([{ ...envelope(), raw_lines: [{ from: 2, to: 1 }] }], ctx);
    expect(out.accepted).toEqual([]);
    expect(out.rejected[0]?.reasons.join(' ')).toMatch(/raw_lines/);
  });

  it('never salvages a promotion whose raw_text is not on the page', () => {
    const out = salvage([{ ...cashback(), raw_text: 'Invented text' }], ctx);
    expect(out.accepted).toEqual([]);
    expect(out.rejected).toHaveLength(1);
  });
});

describe('dropNeverWritten', () => {
  it('drops and counts never-written fields on a component', () => {
    const { input, dropped } = dropNeverWritten(
      cashback({ mechanic: 'spin it', scoring_mechanic: 'more = higher', prize_pool: 100 }),
    );
    const c = (input as { components: Record<string, unknown>[] }).components[0];
    expect(c).toMatchObject({ scoring_mechanic: 'more = higher', prize_pool: 100 });
    expect(c).not.toHaveProperty('mechanic');
    expect(dropped).toHaveLength(1);
    expect(dropped[0]).toMatch(/components\[0\]\.mechanic$/);
    expect(dropped[0]).toMatch(/^Weekly Cashback\//);
  });

  it('drops and counts never-written fields inside levels', () => {
    const levels = [
      { condition: '1', reward_amount: 5, rewards: 'x' },
      { condition: '2', reward_amount: 3, rewards: 'y' },
    ];
    const { input, dropped } = dropNeverWritten(cashback({ levels }));
    const c = (input as { components: { levels: Record<string, unknown>[] }[] }).components[0];
    expect(c?.levels).toEqual([
      { condition: '1', reward_amount: 5 },
      { condition: '2', reward_amount: 3 },
    ]);
    expect(dropped).toHaveLength(2);
    expect(dropped[0]).toMatch(/components\[0\]\.levels\[0\]\.rewards$/);
    expect(dropped[1]).toMatch(/components\[0\]\.levels\[1\]\.rewards$/);
  });

  it('keeps trigger_condition, reward, scoring_mechanic and entry_mechanic', () => {
    const kept = {
      trigger_condition: 'a goal',
      reward: 'a car',
      scoring_mechanic: 'most points',
      entry_mechanic: 'opt in',
    };
    const { input, dropped } = dropNeverWritten(cashback(kept));
    expect((input as { components: object[] }).components[0]).toMatchObject(kept);
    expect(dropped).toEqual([]);
  });

  it('never changes the input it was given', () => {
    const item = cashback({ mechanic: 'spin it' });
    dropNeverWritten(item);
    expect(item.components[0]).toHaveProperty('mechanic');
  });
});

describe('gate and salvage report never-written fields', () => {
  it('removes levels left with only a condition, so the drop never rejects a promotion', () => {
    const levels = [
      { condition: 'Bronze', rewards: 'x' },
      { condition: 'Silver', rewards: 'y' },
    ];
    const out = gate([cashback({ levels })], ctx);
    expect(out.rejected).toEqual([]);
    expect(out.accepted[0]?.components[0]).not.toHaveProperty('levels');
    expect(out.notWritten).toEqual([
      'Weekly Cashback/components[0].levels[0].rewards',
      'Weekly Cashback/components[0].levels[1].rewards',
      'Weekly Cashback/components[0].levels',
    ]);
  });

  it('gate accepts the promotion without them and lists their paths', () => {
    const out = gate(
      [envelope({ fields: '{"cashback_percent": 10, "mechanic": "spin it"}' })],
      ctx,
    );
    expect(out.accepted).toHaveLength(1);
    expect(out.accepted[0]?.components[0]).not.toHaveProperty('mechanic');
    expect(out.notWritten).toEqual(['Weekly Cashback/components[0].mechanic']);
  });

  it('salvage lists them too', () => {
    const out = salvage([cashback({ earn_rate: '1 point per £1' })], ctx);
    expect(out.accepted[0]?.components[0]).not.toHaveProperty('earn_rate');
    expect(out.notWritten).toEqual(['Weekly Cashback/components[0].earn_rate']);
  });
});
