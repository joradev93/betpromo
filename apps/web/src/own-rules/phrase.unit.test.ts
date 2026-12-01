import { checkPromotion, loadRuleset } from '@betpromo/compliance';
import { parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { normalisePhrase, patternPhrase, phrasePattern } from './phrase.ts';

/**
 * The operator types words, never a pattern (design 2026-12-01, "Words we never use"): each phrase
 * matches as whole words, ignoring case, in any script. Matching is checked through the engine
 * itself, so the patterns are tested the way they are used.
 */
async function matches(phrase: string, text: string): Promise<boolean> {
  const ruleset = loadRuleset({
    internal: [
      {
        id: 'OWN-001',
        jurisdiction: 'internal',
        template: 'PROHIBITED_PHRASE',
        value: { patterns: [phrasePattern(phrase)] },
        applies_to: "the promotion's text",
        verticals: 'all',
        severity: 'hard',
        text: 'We never use these words.',
        document: 'Policy',
        url: 'https://acme.example/policy',
        status: 'active',
        verified_on: '2026-12-01',
        verified_by: 'owner@acme.example',
      },
    ],
  });
  const report = await checkPromotion({
    promotion: parsePromotion({
      name: 'Offer',
      raw_text: text,
      components: [{ vertical: 'casino', logic: {} }],
    }),
    observedOn: '2026-12-01',
    jurisdictions: [],
    ruleset,
  });
  const result = report.results[0];
  if (result === undefined) throw new Error('no result');
  return result.outcome === 'breach';
}

describe('phrasePattern', () => {
  it('matches the phrase as whole words only', async () => {
    expect(await matches('free', 'Get a free spin today')).toBe(true);
    expect(await matches('free', 'A carefree evening')).toBe(false);
    expect(await matches('free', 'Freedom awaits')).toBe(false);
  });

  it('ignores case', async () => {
    expect(await matches('Free Spins', 'GET FREE SPINS NOW')).toBe(true);
  });

  it('matches a phrase across any white space', async () => {
    expect(await matches('no  risk', 'Play with no\nrisk at all')).toBe(true);
  });

  it('treats regular-expression characters as plain text', async () => {
    expect(await matches('100% safe', 'This is 100% safe')).toBe(true);
    expect(await matches('a.b', 'axb')).toBe(false);
    expect(await matches('a.b', 'see a.b here')).toBe(true);
    expect(await matches('win (big)', 'You can win (big) today')).toBe(true);
    expect(await matches('risk-free', 'A risk-free bet')).toBe(true);
    expect(await matches('[bonus]', 'A [bonus] inside')).toBe(true);
    expect(await matches('$5 bonus', 'Get a $5 bonus')).toBe(true);
    expect(await matches('a+b?', 'aab')).toBe(false);
    expect(await matches('back\\slash', 'a back\\slash here')).toBe(true);
  });

  it('matches whole words in non-Latin scripts', async () => {
    expect(await matches('бесплатно', 'Играйте БЕСПЛАТНО сегодня')).toBe(true);
    expect(await matches('бесплатно', 'бесплатность')).toBe(false);
    expect(await matches('անվճար', 'Խաղացեք անվճար այսօր')).toBe(true);
    expect(await matches('անվճար', 'անվճարային')).toBe(false);
  });

  it('refuses an empty phrase', () => {
    expect(() => phrasePattern('   ')).toThrow();
  });
});

describe('patternPhrase', () => {
  it('gives back the phrase a pattern was made from', () => {
    for (const phrase of [
      'free',
      'Free Spins',
      '100% safe',
      'win (big)',
      'risk-free',
      '[bonus]',
      '$5 bonus',
      'back\\slash',
      'a\\b',
      'бесплатно',
      'ends with \\',
      '{x}|y/z^',
    ]) {
      expect(patternPhrase(phrasePattern(phrase))).toBe(phrase);
    }
  });

  it('normalises white space', () => {
    expect(patternPhrase(phrasePattern('  no   risk '))).toBe('no risk');
    expect(normalisePhrase('  no \t risk ')).toBe('no risk');
  });

  it('refuses a pattern the app did not make', () => {
    expect(patternPhrase('risk[- ]?free')).toBeUndefined();
    expect(patternPhrase('\\bBNPL\\b|credit')).toBeUndefined();
  });
});
