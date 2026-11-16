import { describe, expect, it } from 'vitest';
import { matchPromotions } from './match.ts';
import { ODDS_BOOST, listed, makePromotion, observed, recordOf } from './test-support.ts';

const ANCHOR = { kind: 'page_url', value: 'https://x.am/promo/1' } as const;

describe('matchPromotions, tier 1 (anchors)', () => {
  it('keeps the id of a renamed, repriced, restructured promotion when an anchor is present', () => {
    const before = makePromotion({
      name: 'Welcome Bonus',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 10 } }],
    });
    const after = makePromotion({
      name: 'Mega Start',
      components: [
        { ...ODDS_BOOST, fields: { max_stake: 50 } },
        { vertical: 'casino', answers: { attaches_to: 'play' } },
      ],
    });
    const rec = recordOf('p1', observed(before, { anchors: [ANCHOR] }));
    const out = matchPromotions([rec], [observed(after, { anchors: [ANCHOR] })]);
    expect(out.pairs.map((p) => [p.record.id, p.tier, p.provisional])).toEqual([['p1', 1, false]]);
    expect(out.unmatchedRecords).toEqual([]);
    expect(out.unmatchedObs).toEqual([]);
  });
});

describe('matchPromotions, tier 2 (signature)', () => {
  it('pairs an observation with the record that knows its signature', () => {
    const a = makePromotion({ name: '£100 Welcome Bonus', components: [ODDS_BOOST] });
    const b = makePromotion({ name: 'Welcome Bonus up to £200', components: [ODDS_BOOST] });
    const out = matchPromotions([recordOf('p1', observed(a))], [observed(b)]);
    expect(out.pairs.map((p) => [p.record.id, p.tier])).toEqual([['p1', 2]]);
  });

  it('pairs equal signatures with no anchor in page order (D5)', () => {
    const name = 'ՍԼՈԹ ՄՐՑԱՇԱՐ';
    const records = [1, 3, 4, 7].map((pos, i) =>
      recordOf(`p${i}`, listed(name, { position: pos })),
    );
    const obs = [2, 5, 6, 8].map((pos) => listed(name, { position: pos }));
    const out = matchPromotions(records, obs);
    expect(out.pairs.map((p) => [p.record.id, p.obs.position, p.tier])).toEqual([
      ['p0', 2, 2],
      ['p1', 5, 2],
      ['p2', 6, 2],
      ['p3', 8, 2],
    ]);
  });

  it('still pairs every record when the page order is reversed', () => {
    const names = ['A one', 'B two', 'C three'];
    const records = names.map((n, i) => recordOf(`p${i}`, listed(n, { position: i })));
    const obs = [...names].reverse().map((n, i) => listed(n, { position: i }));
    const out = matchPromotions(records, obs);
    expect(out.pairs.map((p) => [p.record.id, p.obs.name])).toEqual([
      ['p2', 'C three'],
      ['p1', 'B two'],
      ['p0', 'A one'],
    ]);
    expect(out.unmatchedRecords).toEqual([]);
    expect(out.unmatchedObs).toEqual([]);
  });

  it('never pairs a signature the record rejected', () => {
    const rec = recordOf('p1', listed('Bonus'), { rejected_matches: ['bonus|'] });
    const out = matchPromotions([rec], [listed('Bonus')]);
    expect(out.pairs).toEqual([]);
  });
});

describe('matchPromotions, tier 4', () => {
  it('leaves unknown observations and unseen records unmatched', () => {
    const rec = recordOf('p1', listed('Old offer', { position: 0 }));
    const out = matchPromotions([rec], [listed('Brand new thing', { position: 0 })]);
    expect(out.pairs).toEqual([]);
    expect(out.unmatchedRecords.map((r) => r.id)).toEqual(['p1']);
    expect(out.unmatchedObs.map((o) => o.name)).toEqual(['Brand new thing']);
  });
});

describe('matchPromotions, tier 3 (similarity, leftovers only)', () => {
  it('leans to "same, changed" on a borderline pair and marks it provisional', () => {
    const before = makePromotion({
      name: 'Friday Super Sport Boost',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 10 } }],
      description: 'Boosted odds on the big match every Friday.',
    });
    const after = makePromotion({
      name: 'Weekend Mega Sport Boost',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 25 } }],
      description: 'Boosted odds on selected games every weekend.',
    });
    const rec = recordOf('p1', observed(before));
    const obs = observed(after);
    const out = matchPromotions([rec], [obs]);
    const pair = out.pairs[0];
    expect(pair?.score).toBeGreaterThanOrEqual(0.3); // precondition: borderline
    expect(pair?.score).toBeLessThan(0.6);
    expect(out.pairs.map((p) => [p.record.id, p.tier, p.provisional])).toEqual([['p1', 3, true]]);
  });

  it('pairs a component that was unclassified and now has a row, not provisional', () => {
    const before = makePromotion({
      name: 'Slot Royale',
      components: [{ vertical: 'casino', answers: { attaches_to: 'play' } }],
    });
    const after = makePromotion({
      name: 'Slot Royale',
      components: [{ vertical: 'casino', answers: { attaches_to: 'play', earned_when: 'rank' } }],
    });
    const out = matchPromotions([recordOf('p1', observed(before))], [observed(after)]);
    expect(out.pairs.map((p) => [p.record.id, p.tier, p.provisional])).toEqual([['p1', 3, false]]);
  });

  it('pairs a list card with a stored promotion that has components (D4)', () => {
    const p = makePromotion({ name: 'Slot Royale', components: [ODDS_BOOST] });
    const out = matchPromotions([recordOf('p1', observed(p))], [listed('Slot Royale')]);
    expect(out.pairs.map((x) => [x.record.id, x.tier])).toEqual([['p1', 3]]);
  });

  it('does not pair across verticals', () => {
    const before = makePromotion({ name: 'Boost', components: [ODDS_BOOST] });
    const after = makePromotion({
      name: 'Boost',
      components: [{ vertical: 'casino', answers: { attaches_to: 'play', earned_when: 'rank' } }],
    });
    const out = matchPromotions([recordOf('p1', observed(before))], [observed(after)]);
    expect(out.pairs).toEqual([]);
  });

  it('leaves exactly one record when a repeated name goes from 4 cards to 3', () => {
    const name = 'ՍԼՈԹ ՄՐՑԱՇԱՐ';
    const records = [1, 3, 4, 7].map((pos, i) =>
      recordOf(`p${i}`, listed(name, { position: pos })),
    );
    const obs = [1, 3, 4].map((pos) => listed(name, { position: pos }));
    const out = matchPromotions(records, obs);
    expect(out.pairs).toHaveLength(3);
    expect(out.unmatchedRecords.map((r) => r.id)).toEqual(['p3']);
  });

  it('gives the same pairs whatever order the arrays arrive in', () => {
    const recs = ['Alpha Cup', 'Beta Cup', 'Gamma Race'].map((n, i) =>
      recordOf(`p${i}`, listed(n, { position: i })),
    );
    const obs = ['Alpha Cups', 'Gamma Races', 'Beta Cup'].map((n, i) => listed(n, { position: i }));
    const key = (r: typeof recs, o: typeof obs) =>
      matchPromotions(r, o).pairs.map((p) => `${p.record.id}:${p.obs.name}:${p.tier}`);
    expect(key([...recs].reverse(), [...obs].reverse())).toEqual(key(recs, obs));
  });
});
