/**
 * The draft card for a draft with levels, and its note when a draft has no value (second user
 * test, 2026-12-02: a gap draft from a three-level deposit offer showed no value and said that no
 * competitor promotion was on the line).
 */
import type { CompetitorInput } from '@betpromo/generation';
import { applyPatch, generateLine, recordEdits } from '@betpromo/generation';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  CASHBACK,
  DEPOSIT_BONUS,
  promo,
} from '../../../../../../../packages/generation/src/test-support.ts';
import { NO_USABLE_VALUES_NOTE, STARTER_NOTE } from '../copy.ts';
import type { ParsedPromotion } from '@betpromo/domain';
import { PromotionDetail } from '@/components/promotion/promotion-detail.tsx';
import { PromotionCard, PromotionFields } from './promotion-card.tsx';

const LEVELS = [
  { condition: 'First deposit', min_deposit: 1000, match_percent: 100 },
  { condition: 'Second deposit', min_deposit: 5000, match_percent: 120 },
];

const competitor = (currency: string): CompetitorInput => ({
  id: 'c-toto',
  label: 'toto.example',
  presence: { casino: 'present' },
  promotions: [
    {
      id: 't1',
      promotion: promo('Toto welcome', 'multi', DEPOSIT_BONUS, { levels: LEVELS }, { currency }),
    },
  ],
});

const draftFrom = (currency: string) =>
  generateLine({
    verticals: ['casino'],
    own: [promo('Our cashback', 'casino', CASHBACK, { cashback_percent: 10 }, { currency: 'AMD' })],
    competitors: [competitor(currency)],
    settings: { count: 1, verticals: ['casino'], stance: 'conservative' },
    line: { vertical: 'casino', row: 'deposit_offer', form: 'bonus' },
  });

describe('PromotionFields with levels', () => {
  it('shows each level with its condition, values and where each value came from', () => {
    const g = draftFrom('AMD');
    const html = renderToStaticMarkup(
      <PromotionFields promotion={g.promotion} reasons={g.reasons} />,
    );
    expect(html).toContain('Level 1 · First deposit');
    expect(html).toContain('Level 2 · Second deposit');
    expect(html).toContain('data-level="1"');
    expect(html).toContain('Same as toto.example 120%');
    expect(html).not.toContain('data-testid="no-values"');
  });

  it('marks a level value the chat changed, and says the operator set it', () => {
    const g = draftFrom('AMD');
    const patch = {
      ops: [{ op: 'set', at: 0, level: 1, field: 'match_percent', value: 130 }],
    } as const;
    const promotion = applyPatch(g.promotion, patch);
    const reasons = recordEdits(g.reasons, patch, g.promotion);
    const html = renderToStaticMarkup(
      <PromotionFields
        promotion={promotion}
        reasons={reasons}
        changed={new Set(['0:levels.1.match_percent'])}
      />,
    );
    expect(html).toMatch(/data-level="1" data-changed="true"/);
    expect(html).toContain('You set this in the chat');
  });

  it('never shows the starter note on a line competitors cover, even with no value', () => {
    // The only competitor offer is in another currency: nothing can be used.
    const g = draftFrom('EUR');
    const html = renderToStaticMarkup(
      <PromotionFields promotion={g.promotion} reasons={g.reasons} />,
    );
    expect(html).toContain(NO_USABLE_VALUES_NOTE.slice(0, 40));
    expect(html).not.toContain(STARTER_NOTE.slice(0, 40));
  });
});

describe('PromotionFields: key terms the draft does not set', () => {
  it('shows each missing key term as "Not set", and never one the draft states', () => {
    // Second user test, 2026-12-02: the draft had no expiry, games or maximum stake, and nothing said so.
    const g = draftFrom('AMD');
    const html = renderToStaticMarkup(
      <PromotionFields promotion={g.promotion} reasons={g.reasons} />,
    );
    const missing = [...html.matchAll(/data-field="([a-z_]+)"[^>]*data-missing="true"/g)].map(
      (m) => m[1],
    );
    expect(missing).toEqual(
      expect.arrayContaining([
        'starts_on',
        'ends_on',
        'expiry_days',
        'eligible_games',
        'max_stake',
      ]),
    );
    expect(missing).not.toContain('min_deposit');
    expect(missing).not.toContain('match_percent');
    expect(html).toContain('Not set');
  });
});

describe('the draft card shares the layout of every promotion view (owner, 2026-12-03)', () => {
  const g = draftFrom('AMD');
  const html = renderToStaticMarkup(
    <PromotionCard
      promotion={g.promotion}
      reasons={g.reasons}
      origin={g.origin}
      action={<button type="button">Export</button>}
    />,
  );
  const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  it('puts the action in the header, before any section', () => {
    expect(plain.indexOf('Export')).toBeGreaterThan(-1);
    expect(plain.indexOf('Export')).toBeLessThan(plain.indexOf('Why it is on this line'));
    expect(html).toMatch(/<h2 id="promotion-title"[^>]*>Deposit offer · bonus \(Casino\)<\/h2>/);
  });

  it('lists its sections in the order a promotion does, the draft-only notes last', () => {
    const order = ['Why it is on this line', 'Whole offer', 'Component', 'Drafted terms'].map((t) =>
      plain.indexOf(t),
    );
    expect(order.every((i) => i > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('lists the values of a level in the same order as the competitor promotion it came from', () => {
    const source = competitor('AMD').promotions[0]?.promotion as ParsedPromotion;
    const party = renderToStaticMarkup(<PromotionDetail promotion={source} />);
    // The labels between the "Level 1 ·" and "Level 2 ·" headings.
    const labelsIn = (h: string) =>
      [
        ...h
          .slice(h.indexOf('Level 1 ·'), h.indexOf('Level 2 ·'))
          .matchAll(/<dt[^>]*>([^<]+)<\/dt>/g),
      ].map((m) => m[1]);
    expect(labelsIn(html)).toEqual(labelsIn(party));
    expect(labelsIn(html)).toEqual(['Deposit match', 'Minimum deposit']);
  });
});
