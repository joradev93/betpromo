import type { ParsedPromotion } from '@betpromo/domain';
import { activeVerticals, parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { verticalsFor } from './live.ts';
import type { Recording } from './recording.ts';
import { isStale } from './recording.ts';
import { formatScorecard } from './report.ts';
import { combine, scoreParserOutput } from './score.ts';
import { inScope } from './scope.ts';

/**
 * The MVP scope (owner decision 2026-11-27, docs/decisions.md "MVP product scope"): S03 measures
 * only the components in the MVP verticals (casino, live_casino, multi). Thresholds do not change.
 */
const MVP = activeVerticals(['casino', 'live_casino']);

const ans = (value: string, evidence: string) => ({ value, evidence });

const PAGE = 'Mixed Week: 10% cashback on casino losses. Free bet 5 on football at odds 1.5.';

const mixed = parsePromotion({
  name: 'Mixed Week',
  raw_text: PAGE,
  currency: 'EUR',
  components: [
    {
      vertical: 'casino',
      logic: { effect: ans('share_back', '10% cashback') },
      cashback_percent: 10,
    },
    {
      vertical: 'sports',
      logic: { reward_form: ans('free_bet', 'Free bet') },
      free_bet_amount: 5,
      min_odds: 1.5,
    },
  ],
});

const sportsOnly = parsePromotion({
  name: 'Acca Boost',
  raw_text: 'Free bet 5 on football at odds 1.5.',
  components: [
    { vertical: 'sports', logic: { reward_form: ans('free_bet', 'Free bet') }, min_odds: 1.5 },
  ],
});

/** Parser output as the scorer gets it: the schema input, without the derived verticals. */
const asOutput = (p: ParsedPromotion): unknown =>
  Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'verticals'));

describe('MVP verticals', () => {
  it('corpus runs parse with the MVP verticals only: casino, live_casino and multi', () => {
    expect([...verticalsFor()]).toEqual(['casino', 'live_casino', 'multi']);
    expect(verticalsFor().has('sports')).toBe(false);
    expect(verticalsFor().has('virtuals')).toBe(false);
  });
});

describe('inScope', () => {
  it('keeps the MVP components of a mixed promotion and counts the others by vertical', () => {
    const { kept, out } = inScope([mixed, sportsOnly], MVP);
    expect(kept.map((p) => p.name)).toEqual(['Mixed Week']);
    expect(kept[0]?.components.map((c) => c.vertical)).toEqual(['casino']);
    expect(kept[0]?.verticals).toEqual(['casino']);
    expect(kept[0]?.currency).toBe('EUR');
    expect(out).toEqual(['sports', 'sports']);
  });
});

describe('scoreParserOutput in the MVP scope', () => {
  it('does not score a sports component, on either side', () => {
    const s = scoreParserOutput([mixed], [asOutput(mixed)], 'f', PAGE, MVP);
    // name + currency, and the casino component's vertical + cashback_percent; never
    // free_bet_amount or min_odds.
    expect(s.fieldsExpected).toBe(4);
    expect(s.fieldsCorrect).toBe(4);
    expect(s.componentsExpected).toBe(1);
    expect(s.rowsCorrect).toBe(1);
    expect(s.invented).toEqual([]);
    expect(s.outOfScope).toEqual(['sports']);
    expect(s.outputOutOfScope).toBe(1);
  });

  it('scores a sports component when no scope is given (every vertical)', () => {
    const s = scoreParserOutput([mixed], [asOutput(mixed)], 'f', PAGE);
    expect(s.componentsExpected).toBe(2);
    expect(s.outOfScope).toEqual([]);
    expect(s.outputOutOfScope).toBe(0);
  });

  it('measures nothing on a sports-only page, and its parser output is not extra', () => {
    const s = scoreParserOutput([sportsOnly], [asOutput(sportsOnly)], 'f', PAGE, MVP);
    expect(s.promotionsExpected).toBe(0);
    expect(s.componentsExpected).toBe(0);
    expect(s.fieldsExpected).toBe(0);
    expect(s.promotionsExtra).toBe(0);
    expect(s.invented).toEqual([]);
    expect(s.outOfScope).toEqual(['sports']);
    expect(s.outputOutOfScope).toBe(1);
  });

  it('still counts a casino component the parser put on a sports-only page as extra', () => {
    const casino = {
      name: 'Casino Week',
      raw_text: PAGE,
      components: mixed.components.slice(0, 1),
    };
    const s = scoreParserOutput([sportsOnly], [casino], 'f', PAGE, MVP);
    expect(s.promotionsExtra).toBe(1);
    expect(s.invented.length).toBeGreaterThan(0);
  });

  it('sums the out-of-scope counts over fixtures', () => {
    const a = scoreParserOutput([mixed], [asOutput(mixed)], 'a', PAGE, MVP);
    const b = scoreParserOutput([sportsOnly], [], 'b', PAGE, MVP);
    const total = combine([a, b]);
    expect(total.outOfScope).toEqual(['sports', 'sports']);
    expect(total.outputOutOfScope).toBe(1);
  });
});

describe('formatScorecard in the MVP scope', () => {
  it('reports what is measured and what is outside the scope, so nothing is hidden', () => {
    const a = scoreParserOutput([mixed], [asOutput(mixed)], 'mixed-page', PAGE, MVP);
    const b = scoreParserOutput([sportsOnly], [], 'sports-page', PAGE, MVP);
    const out = formatScorecard(
      [
        ['mixed-page', a],
        ['sports-page', b],
      ],
      [],
      new Map(),
      MVP,
    );
    expect(out).toContain(
      'scope: verticals casino, live_casino, multi (MVP, owner decision 2026-11-27)',
    );
    expect(out).toContain('  measured          1 components on 1 of 2 fixtures');
    expect(out).toContain('  not measured      2 components (sports 2)');
    expect(out).toContain('  fixtures outside  1: sports-page');
    expect(out).toContain('  fixtures with no promotion  0');
    expect(out).toContain('  parser components outside the scope, not scored  1');
    expect(out).toContain('sports-page  (outside the scope)');
  });

  it('prints no scope section without a scope', () => {
    const s = scoreParserOutput([mixed], [asOutput(mixed)], 'f', PAGE);
    expect(formatScorecard([['f', s]], [])).not.toContain('scope: verticals');
  });
});

describe('recordings in the MVP scope', () => {
  const rec = (over: Partial<Recording> = {}): Recording => ({
    fixtureId: 'x.com-2026-11-13',
    set: 'agent',
    runKind: 'full',
    model: 'm',
    effort: 'medium',
    instructionsHash: 'a'.repeat(64),
    inputHash: 'b'.repeat(64),
    createdAt: '2026-11-14T10:00:00.000Z',
    batch: false,
    promotions: [],
    report: {},
    replies: [],
    costUsd: 0,
    ...over,
  });

  it('is stale when it was parsed with other verticals, or does not say which', () => {
    const r = rec({ verticals: ['casino', 'live_casino', 'multi'] });
    expect(isStale(r, r.instructionsHash, r.inputHash, MVP)).toBe(false);
    expect(isStale(r, r.instructionsHash, r.inputHash, activeVerticals(['casino']))).toBe(true);
    expect(isStale(rec(), 'a'.repeat(64), 'b'.repeat(64), MVP)).toBe(true);
  });
});
