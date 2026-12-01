/**
 * Decision 28: if it can't be cited, it can't be flagged. Asserted structurally: every result the
 * engine can produce, for every template, names a rule the ruleset holds and carries exactly that
 * rule's citation with a working link. The build fails otherwise.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { checkPromotion } from './engine.ts';
import type { Judge } from './judge.ts';
import { bundledCategoryMap, loadRuleset } from './load.ts';
import type { RuleResult } from './result.ts';
import { TEMPLATES } from './rule.ts';
import type { TermsLookup } from './terms.ts';
import { ACME_INT_001, activated, promo } from './test-support.ts';

const ruleset = loadRuleset({
  regulatory: activated(),
  internal: [ACME_INT_001],
  categories: bundledCategoryMap(),
});

/** A judge that flags everything, quoting a word every test promotion contains. */
const judge = (): Judge => ({
  judge: (req) =>
    Promise.resolve({
      rule_id: req.rule.id,
      verdict: 'breach',
      reason: 'flagged',
      evidence: 'Deposit',
    }),
});
const unreachable: TermsLookup = () => Promise.resolve({ reachable: false });
const gated: TermsLookup = () =>
  Promise.resolve({ reachable: true, public: false, text: 'Deposit terms.' });

const TERMS = { terms_url: 'https://op.example/terms' };
const promotions: readonly ParsedPromotion[] = [
  promo([{ wagering_requirement: 40, wagering_applies_to: 'bonus' }], TERMS),
  promo([{ vertical: 'sports' }, { vertical: 'casino', wagering_requirement: 30 }]),
  promo([{}], {
    name: 'Offer',
    raw_text: 'Offer\nDeposit for risk-free free spins, paid by consumer credit.',
    min_deposit: 20,
  }),
  promo([{ vertical: 'poker' }, { vertical: 'casino', is_wager_free: true }], TERMS),
];

async function everyResult(): Promise<RuleResult[]> {
  const out: RuleResult[] = [];
  for (const terms of [unreachable, gated, undefined]) {
    for (const promotion of promotions) {
      const report = await checkPromotion({
        promotion,
        observedOn: '2026-11-27',
        jurisdictions: ['UKGC', 'MGA'],
        ruleset,
        judge,
        ...(terms !== undefined && { terms }),
      });
      out.push(...report.results);
    }
  }
  return out;
}

describe('no flag without a rule id and a resolvable citation', () => {
  it('every result names a loaded rule and carries exactly its citation', async () => {
    const results = await everyResult();
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      const rule = ruleset.byId(r.rule_id);
      expect(rule, r.rule_id).toBeDefined();
      expect(r.citation).toEqual({
        document: rule?.document,
        url: rule?.url,
        ...(rule?.effective_from !== undefined && { effective_from: rule.effective_from }),
      });
      // Every regulatory rule has a document and a working link.
      expect(['https:', 'http:']).toContain(new URL(r.citation.url ?? '').protocol);
      expect((r.citation.document ?? '').trim()).not.toBe('');
    }
  });

  it('produces a flag through every template that can flag, so the check above is not empty', async () => {
    const flagged = new Set(
      (await everyResult()).filter((r) => r.outcome === 'breach').map((r) => r.template),
    );
    expect([...flagged].sort()).toEqual(TEMPLATES.filter((t) => t !== 'PLATFORM_BEHAVIOUR').sort());
  });
});
