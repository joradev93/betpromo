import type { ParsedPromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { applyScan, confirmMatch, emptyState, rejectMatch } from './engine.ts';
import { matchPromotions } from './match.ts';
import { signatureOf } from './signature.ts';
import { stableStringify } from './stable-json.ts';
import { ODDS_BOOST, defined, makePromotion, observed } from './test-support.ts';
import type { CompetitorState, Scan, ScanPage } from './types.ts';

const counter = () => {
  let n = 0;
  return () => `p-${String((n += 1)).padStart(4, '0')}`;
};

const LIST = 'https://x.am/promotions';
const listPage = (names: readonly string[], hash = names.join('|')): ScanPage => ({
  url: LIST,
  kind: 'list',
  text_hash: hash,
  observations: names.map((name) => ({ kind: 'listed', listed: { name } })),
});
const itemPage = (url: string, promotions: readonly ParsedPromotion[], hash = url): ScanPage => ({
  url,
  kind: 'item',
  text_hash: hash,
  observations: promotions.map((promotion) => ({ kind: 'parsed', promotion })),
});
let day = 0;
const scan = (pages: readonly ScanPage[], complete = true): Scan => ({
  competitor_id: 'c',
  scanned_at: `2026-11-${String(((day += 1) % 28) + 1).padStart(2, '0')}T02:00:00.000Z`,
  complete,
  pages,
});

/** Runs scans in order from an empty state; returns every result. */
function run(scans: readonly Scan[], newId = counter()) {
  let state: CompetitorState = emptyState('c');
  return scans.map((s) => {
    const result = applyScan(state, s, newId);
    state = result.state;
    return result;
  });
}

describe('applyScan: first sight', () => {
  it('assigns one id per promotion and reports each as new', () => {
    const [first] = run([scan([listPage(['A one', 'B two'])])]);
    expect(first?.diffs).toEqual([
      { kind: 'new', promotion_id: 'p-0001', name: 'A one' },
      { kind: 'new', promotion_id: 'p-0002', name: 'B two' },
    ]);
  });
});

describe('applyScan: removal guard (decision 39)', () => {
  it('an incomplete scan produces 0 removals even when promotions are missing from it', () => {
    const [, second] = run([
      scan([listPage(['A one', 'B two', 'C three'])]),
      scan([listPage(['B two'])], false),
    ]);
    expect(second?.diffs).toEqual([]);
    expect(second?.state.promotions.map((p) => [p.name, p.status])).toEqual([
      ['A one', 'active'],
      ['B two', 'active'],
      ['C three', 'active'],
    ]);
  });

  it('absent once → pending_removal; absent twice → removed', () => {
    const [, second, third] = run([
      scan([listPage(['A one', 'B two'])]),
      scan([listPage(['A one'])]),
      scan([listPage(['A one'])]),
    ]);
    expect(second?.diffs).toEqual([]);
    expect(second?.state.promotions.map((p) => [p.name, p.status])).toEqual([
      ['A one', 'active'],
      ['B two', 'pending_removal'],
    ]);
    expect(third?.diffs).toEqual([{ kind: 'expired', promotion_id: 'p-0002', name: 'B two' }]);
    expect(third?.state.promotions.map((p) => p.name)).toEqual(['A one']);
  });

  it('present again while pending_removal → active with the same id, no diff', () => {
    const [, , third] = run([
      scan([listPage(['A one', 'B two'])]),
      scan([listPage(['A one'])]),
      scan([listPage(['A one', 'B two'])]),
    ]);
    expect(third?.diffs).toEqual([]);
    expect(third?.state.promotions.map((p) => [p.id, p.name, p.status])).toEqual([
      ['p-0001', 'A one', 'active'],
      ['p-0002', 'B two', 'active'],
    ]);
  });
});

const friday = makePromotion({
  name: 'Friday Super Sport Boost',
  components: [{ ...ODDS_BOOST, fields: { max_stake: 10 } }],
  description: 'Boosted odds on the big match every Friday.',
});
const weekend = makePromotion({
  name: 'Weekend Mega Sport Boost',
  components: [{ ...ODDS_BOOST, fields: { max_stake: 25 } }],
  description: 'Boosted odds on selected games every weekend.',
});

describe('applyScan: ambiguous matches (decision 40)', () => {
  it('reports a borderline pair as same, changed, provisional', () => {
    const [, second] = run([
      scan([itemPage('https://x.am/friday', [friday])]),
      scan([itemPage('https://x.am/weekend', [weekend])]),
    ]);
    expect(second?.diffs.map((d) => d.kind)).toEqual(['changed', 'changed']);
    expect(second?.provisional).toEqual([
      expect.objectContaining({
        promotion_id: 'p-0001',
        signature: signatureOf(observed(weekend)),
      }),
    ]);
  });

  it('never re-queries a rejected pair', () => {
    const newId = counter();
    const [first] = run([scan([itemPage('https://x.am/friday', [friday])])], newId);
    const second = applyScan(
      defined(first).state,
      scan([itemPage('https://x.am/weekend', [weekend])]),
      newId,
    );
    const sig = second.provisional[0]?.signature ?? '';
    const state = rejectMatch(second.state, 'p-0001', sig);
    const third = applyScan(state, scan([itemPage('https://x.am/weekend2', [weekend])]), newId);
    expect(third.provisional).toEqual([]);
    expect(third.diffs).toEqual([
      { kind: 'new', promotion_id: 'p-0002', name: 'Weekend Mega Sport Boost' },
    ]);
  });

  it('confirm keeps the pair as an anchor; both answers are idempotent', () => {
    const [, second] = run([
      scan([itemPage('https://x.am/friday', [friday])]),
      scan([itemPage('https://x.am/weekend', [weekend])]),
    ]);
    const sig = defined(defined(second).provisional[0]).signature;
    const once = confirmMatch(defined(second).state, 'p-0001', sig);
    expect(confirmMatch(once, 'p-0001', sig)).toEqual(once);
    expect(once.promotions[0]?.known_fingerprints).toContain(sig);
    const rejectedOnce = rejectMatch(defined(second).state, 'p-0001', sig);
    expect(rejectMatch(rejectedOnce, 'p-0001', sig)).toEqual(rejectedOnce);
    expect(rejectedOnce.promotions[0]?.rejected_matches).toEqual([sig]);
    expect(rejectedOnce.promotions[0]?.known_fingerprints).not.toContain(sig);
  });
});

describe('applyScan: stability', () => {
  it('a promotion that was X, became Y and reverted to X still matches via known_fingerprints', () => {
    const other = makePromotion({ name: 'Other offer', components: [ODDS_BOOST] });
    const x = makePromotion({
      name: 'Slot Royale',
      components: [{ vertical: 'casino', answers: { attaches_to: 'play' } }],
    });
    const y = makePromotion({
      name: 'Slot Royale',
      components: [{ vertical: 'casino', answers: { attaches_to: 'play', earned_when: 'rank' } }],
    });
    // Two promotions on one page: the page URL is not an anchor for either.
    const page = (p: ParsedPromotion) =>
      itemPage('https://x.am/casino', [p, other], p === x ? 'x' : 'y');
    const [, second, third] = run([scan([page(x)]), scan([page(y)]), scan([page(x)])]);
    const pair = matchPromotions(defined(second).state.promotions, [observed(x, { position: 0 })])
      .pairs[0];
    expect(pair?.tier).toBe(2);
    expect(third?.state.promotions.find((p) => p.name === 'Slot Royale')?.id).toBe('p-0001');
    expect(third?.diffs.map((d) => d.kind)).toEqual(['changed']);
  });

  it('10 repeat runs give byte-identical output', () => {
    const scans = [
      scan([listPage(['A one', 'B two', 'C three']), itemPage('https://x.am/friday', [friday])]),
      scan([listPage(['C three', 'A one']), itemPage('https://x.am/weekend', [weekend])]),
      scan([listPage(['A one'])]),
    ];
    const outputs = Array.from({ length: 10 }, () => stableStringify(run(scans)));
    expect(new Set(outputs).size).toBe(1);
  });

  it('gives the same output whatever order the stored arrays are in', () => {
    const [first] = run([scan([listPage(['A one', 'B two', 'C three'])])]);
    const shuffled: CompetitorState = {
      ...defined(first).state,
      promotions: [...defined(first).state.promotions].reverse(),
    };
    const next = scan([listPage(['B two', 'D four'])]);
    expect(stableStringify(applyScan(shuffled, next, counter()))).toBe(
      stableStringify(applyScan(defined(first).state, next, counter())),
    );
  });
});

describe('applyScan: unchanged page text (D11)', () => {
  it('reuses the stored observations when the hash is the same: 0 diffs', () => {
    const [first, second] = run([
      scan([listPage(['A one', 'B two'], 'h1')]),
      scan([{ url: LIST, kind: 'list', text_hash: 'h1' }]),
    ]);
    expect(second?.diffs).toEqual([]);
    expect(second?.state.promotions.map((p) => ({ ...p, last_seen: '' }))).toEqual(
      first?.state.promotions.map((p) => ({ ...p, last_seen: '' })),
    );
  });

  it('throws when observations are omitted and the hash is new', () => {
    const [first] = run([scan([listPage(['A one'], 'h1')])]);
    expect(() =>
      applyScan(
        defined(first).state,
        scan([{ url: LIST, kind: 'list', text_hash: 'h2' }]),
        counter(),
      ),
    ).toThrow(/no observations and no stored page/);
  });

  it('an incomplete scan with a reused page and a missing page removes nothing', () => {
    const [, second] = run([
      scan([listPage(['A one'], 'h1'), itemPage('https://x.am/friday', [friday])]),
      scan([{ url: LIST, kind: 'list', text_hash: 'h1' }], false),
    ]);
    expect(second?.diffs).toEqual([]);
    expect(second?.state.promotions.map((p) => p.status)).toEqual(['active', 'active']);
    expect(second?.state.pages.map((p) => p.url)).toEqual([LIST, 'https://x.am/friday']);
  });

  it('a list card of a known promotion keeps its components', () => {
    const [, second] = run([
      scan([itemPage('https://x.am/friday', [friday])]),
      scan([listPage(['Friday Super Sport Boost'])], false),
    ]);
    expect(second?.diffs).toEqual([]);
    expect(second?.state.promotions[0]?.promotion).toEqual(friday);
  });
});

describe('applyScan: review fixes', () => {
  it('a terms URL shared by two promotions is not an anchor: reversed pages → 0 diffs', () => {
    const shared = { terms_url: 'https://x.am/terms' };
    const a = makePromotion({ name: 'Alpha Cup', components: [ODDS_BOOST], fields: shared });
    const b = makePromotion({
      name: 'Beta Race',
      components: [{ vertical: 'casino', answers: { attaches_to: 'play', earned_when: 'rank' } }],
      fields: shared,
    });
    const pa = itemPage('https://x.am/a', [a]);
    const pb = itemPage('https://x.am/b', [b]);
    const [first, , third] = run([scan([pa, pb]), scan([pb, pa]), scan([pa, pb])]);
    expect(third?.diffs).toEqual([]);
    expect(first?.state.promotions.flatMap((p) => p.anchors.map((x) => x.kind))).not.toContain(
      'terms_url',
    );
  });

  it('a rejected provisional match restores the record: the live promotion is never expired', () => {
    const sport = { url: LIST, kind: 'list', text_hash: 's' } as const;
    const list = (name: string): ScanPage => ({
      ...sport,
      text_hash: name,
      observations: [{ kind: 'listed', listed: { name } }],
    });
    const newId = counter();
    const [first] = run([scan([list('Weekend Sport Bonus')])], newId);
    const second = applyScan(defined(first).state, scan([list('Weekend Casino Bonus')]), newId);
    const match = defined(second.provisional[0]);
    const state = rejectMatch(second.state, match.promotion_id, match.signature);
    expect(state.promotions[0]?.name).toBe('Weekend Sport Bonus');
    const third = applyScan(state, scan([list('Weekend Casino Bonus')]), newId);
    const fourth = applyScan(third.state, scan([list('Weekend Casino Bonus')]), newId);
    expect(third.diffs).toEqual([
      { kind: 'new', promotion_id: 'p-0002', name: 'Weekend Casino Bonus' },
    ]);
    expect(fourth.diffs).toEqual([
      { kind: 'expired', promotion_id: 'p-0001', name: 'Weekend Sport Bonus' },
    ]);
  });
});
