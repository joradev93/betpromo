import { parsedPromotionInputSchema } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { PROMOTION_FIELDS, diffPair } from './diff.ts';
import { ODDS_BOOST, listed, makePromotion, observed, recordOf } from './test-support.ts';

const BOOST_REF = { row: 'odds_boost', vertical: 'sports' } as const;

describe('diffPair', () => {
  it('compares every promotion field the schema has, except raw_text and components', () => {
    const schemaFields = Object.keys(parsedPromotionInputSchema.shape)
      .filter((f) => f !== 'raw_text' && f !== 'components')
      .sort();
    expect([...PROMOTION_FIELDS].sort()).toEqual(schemaFields);
  });

  it('reports a changed component field with from and to', () => {
    const a = makePromotion({
      name: 'B',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 10 } }],
    });
    const b = makePromotion({
      name: 'B',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 25 } }],
    });
    expect(diffPair(recordOf('p1', observed(a)), observed(b))).toEqual([
      {
        kind: 'changed',
        promotion_id: 'p1',
        field: 'max_stake',
        component: { ...BOOST_REF, index: 0 },
        from: 10,
        to: 25,
      },
    ]);
  });

  it('reports a removed promotion field with from only', () => {
    const a = makePromotion({ name: 'B', components: [ODDS_BOOST], fields: { currency: 'AMD' } });
    const b = makePromotion({ name: 'B', components: [ODDS_BOOST] });
    expect(diffPair(recordOf('p1', observed(a)), observed(b))).toEqual([
      { kind: 'changed', promotion_id: 'p1', field: 'currency', from: 'AMD' },
    ]);
  });

  it('reports an unclassified component that got a row as a logic change, not removed + added', () => {
    const a = makePromotion({
      name: 'Slot',
      components: [{ vertical: 'casino', answers: { attaches_to: 'play' } }],
    });
    const b = makePromotion({
      name: 'Slot',
      components: [{ vertical: 'casino', answers: { attaches_to: 'play', earned_when: 'rank' } }],
    });
    expect(diffPair(recordOf('p1', observed(a)), observed(b))).toEqual([
      {
        kind: 'changed',
        promotion_id: 'p1',
        field: 'logic.earned_when',
        component: { row: 'ranked_competition', vertical: 'casino', index: 0 },
        to: 'rank',
      },
    ]);
  });

  it('reports one component_added per component when a list-only promotion is first read (D4)', () => {
    const casino = {
      vertical: 'casino',
      answers: { attaches_to: 'play', earned_when: 'rank' },
    } as const;
    const p = makePromotion({ name: 'Slot', components: [ODDS_BOOST, casino] });
    expect(diffPair(recordOf('p1', listed('Slot')), observed(p))).toEqual([
      { kind: 'component_added', promotion_id: 'p1', component: { ...BOOST_REF, index: 0 } },
      {
        kind: 'component_added',
        promotion_id: 'p1',
        component: { row: 'ranked_competition', vertical: 'casino', index: 1 },
      },
    ]);
  });

  it('reports nothing for a list card of a promotion whose components are known', () => {
    const p = makePromotion({ name: 'Slot Royale 8', components: [ODDS_BOOST] });
    expect(diffPair(recordOf('p1', observed(p)), listed('Slot Royale'))).toEqual([]);
  });

  it('reports a renamed list card', () => {
    expect(diffPair(recordOf('p1', listed('Old')), listed('New'))).toEqual([
      { kind: 'changed', promotion_id: 'p1', field: 'name', from: 'Old', to: 'New' },
    ]);
  });

  it('never reports raw_text or evidence (D6)', () => {
    const a = makePromotion({ name: 'B', components: [ODDS_BOOST], description: 'Old words.' });
    const b = makePromotion({ name: 'B', components: [ODDS_BOOST], description: 'New words.' });
    const moved = {
      ...b,
      components: b.components.map((c) => ({
        ...c,
        logic: { ...c.logic, effect: { value: 'better_odds' as const, evidence: 'New words' } },
      })),
    };
    expect(diffPair(recordOf('p1', observed(a)), observed(moved))).toEqual([]);
  });

  it('reports nothing when two components of the same row swap places', () => {
    const x = { ...ODDS_BOOST, fields: { max_stake: 10 } };
    const y = { ...ODDS_BOOST, fields: { max_stake: 20 } };
    const a = makePromotion({ name: 'B', components: [x, y] });
    const b = makePromotion({ name: 'B', components: [y, x] });
    expect(diffPair(recordOf('p1', observed(a)), observed(b))).toEqual([]);
  });

  it('reports component_added and component_removed', () => {
    const casino = {
      vertical: 'casino',
      answers: { attaches_to: 'play', earned_when: 'rank' },
    } as const;
    const a = makePromotion({ name: 'B', components: [ODDS_BOOST] });
    const b = makePromotion({ name: 'B', components: [casino] });
    expect(diffPair(recordOf('p1', observed(a)), observed(b))).toEqual([
      {
        kind: 'component_added',
        promotion_id: 'p1',
        component: { row: 'ranked_competition', vertical: 'casino', index: 0 },
      },
      // Owner decision 2026-11-16 (S05 review): the removed part's position in the earlier promotion.
      { kind: 'component_removed', promotion_id: 'p1', component: { ...BOOST_REF, index: 0 } },
    ]);
  });
});
