import { describe, expect, it } from 'vitest';
import { checkProhibitedPhrase } from './phrase.ts';
import { ACME_INT_001, promo, ruleOf } from './test-support.ts';

const riskFree = ruleOf('UKGC-ADV-003') as never;
const free = ruleOf('UKGC-ADV-002') as never;
const text = (raw_text: string, components: Record<string, unknown>[] = [{}], extra = {}) =>
  promo(components, { name: 'Offer', raw_text, ...extra });

describe('PROHIBITED_PHRASE', () => {
  it('flags "risk-free" in any case and quotes the words it matched', () => {
    const r = checkProhibitedPhrase(riskFree, text('Offer\nYour RISK-FREE first spin.'));
    expect(r).toMatchObject({ outcome: 'breach', evidence: 'RISK-FREE' });
  });

  it('finds the phrase in non-Latin text and quotes it verbatim', () => {
    const r = checkProhibitedPhrase(riskFree, text('Offer\nԽաղացեք Risk free այսօր'));
    expect(r).toMatchObject({ outcome: 'breach', evidence: 'Risk free' });
  });

  it('treats a word boundary as Unicode, so a non-Latin pattern can match', () => {
    const own = ruleOf({
      ...ACME_INT_001,
      id: 'ACME-INT-009',
      template: 'PROHIBITED_PHRASE',
      value: { patterns: ['\\bбесплатно\\b'] },
    }) as never;
    expect(checkProhibitedPhrase(own, text('Offer\nИграй бесплатно сегодня'))).toMatchObject({
      outcome: 'breach',
      evidence: 'бесплатно',
    });
    expect(checkProhibitedPhrase(own, text('Offer\nИграй небесплатно')).outcome).toBe('no_breach');
  });

  it('does not flag when a component refunds the stake in cash', () => {
    const raw = 'Offer\nRisk-free: lose and get your stake back in cash.';
    const refund = {
      logic: {
        effect: { value: 'stake_back', evidence: 'get your stake back' },
        reward_form: { value: 'cash', evidence: 'in cash' },
      },
    };
    expect(checkProhibitedPhrase(riskFree, text(raw, [refund])).outcome).toBe('no_breach');
  });

  it('passes text without the phrase', () => {
    expect(checkProhibitedPhrase(riskFree, text('Offer\nPlay today.')).outcome).toBe('no_breach');
  });

  it('flags "free" only when the customer must deposit or stake to qualify', () => {
    const raw = 'Offer\n50 free spins when you deposit.';
    expect(checkProhibitedPhrase(free, text(raw, [{}], { min_deposit: 20 }))).toMatchObject({
      outcome: 'breach',
      evidence: 'free',
    });
    expect(checkProhibitedPhrase(free, text(raw, [{ qualifying_stake: 10 }])).outcome).toBe(
      'breach',
    );
    expect(checkProhibitedPhrase(free, text(raw)).outcome).toBe('no_breach');
  });
});
