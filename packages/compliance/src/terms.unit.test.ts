import { describe, expect, it } from 'vitest';
import type { TermsLookup } from './terms.ts';
import { checkTermsReachable, draftTerms } from './terms.ts';
import { promo, ruleOf } from './test-support.ts';

const adv004 = ruleOf('UKGC-ADV-004') as never;
const ppd002 = ruleOf('MGA-PPD-002') as never;
const withTerms = promo([{}], { terms_url: 'https://op.example/terms' });
const lookup =
  (answer: Awaited<ReturnType<TermsLookup>>): TermsLookup =>
  () =>
    Promise.resolve(answer);

describe('TERMS_REACHABLE', () => {
  it('flags a promotion with no terms link', async () => {
    expect((await checkTermsReachable(adv004, promo([{}]))).outcome).toBe('breach');
  });

  it('does not assess a terms link nobody checked', async () => {
    expect(await checkTermsReachable(adv004, withTerms)).toMatchObject({
      outcome: 'not_assessed',
      reason: 'terms_not_checked',
    });
  });

  it('flags a link that does not resolve, passes one that does', async () => {
    expect(
      (await checkTermsReachable(adv004, withTerms, lookup({ reachable: false }))).outcome,
    ).toBe('breach');
    expect(
      (await checkTermsReachable(adv004, withTerms, lookup({ reachable: true, public: true })))
        .outcome,
    ).toBe('no_breach');
  });

  it('flags terms behind a login when the rule needs them before registration', async () => {
    const gated = lookup({ reachable: true, public: false });
    expect((await checkTermsReachable(ppd002, withTerms, gated)).outcome).toBe('breach');
    expect((await checkTermsReachable(adv004, withTerms, gated)).outcome).toBe('no_breach');
  });

  it('asks the lookup for the promotion terms link', async () => {
    const asked: string[] = [];
    await checkTermsReachable(adv004, withTerms, (url) => {
      asked.push(url);
      return Promise.resolve({ reachable: true, public: true });
    });
    expect(asked).toEqual(['https://op.example/terms']);
  });

  it('does not assess a draft: its link appears after publishing, never a breach or a pass', () => {
    expect(draftTerms(adv004)).toMatchObject({
      outcome: 'not_assessed',
      reason: 'not_published',
      detail: 'The terms link appears after publishing.',
    });
  });
});
