import { describe, expect, it } from 'vitest';
import type { CheckInput } from './engine.ts';
import { checkMechanical, checkPromotion } from './engine.ts';
import type { Judge } from './judge.ts';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from './load.ts';
import type { RuleResult } from './result.ts';
import { kindOf } from './rule.ts';
import { ACME_INT_001, activated, promo } from './test-support.ts';

const TERMS_LINK_RULE = {
  ...ACME_INT_001,
  id: 'ACME-INT-009',
  template: 'TERMS_REACHABLE',
  value: {},
  applies_to: 'every promotion',
  text: 'Every promotion must have a terms link.',
} as const;

const categories = bundledCategoryMap();
const run = (input: Partial<CheckInput> & Pick<CheckInput, 'ruleset'>) =>
  checkPromotion({ promotion: promo([{}]), observedOn: '2026-11-27', jurisdictions: [], ...input });
const ids = (results: readonly RuleResult[]) => results.map((r) => r.rule_id);

describe('checkPromotion', () => {
  const ukgcCap = loadRuleset({ regulatory: activated(['UKGC-BON-001']), categories });
  const fifteen = promo([{ wagering_requirement: 15, wagering_applies_to: 'bonus' }]);

  it('never flags a promotion observed before the rule took effect (UKGC 10x, 2026-01-19)', async () => {
    const before = await run({
      ruleset: ukgcCap,
      promotion: fifteen,
      jurisdictions: ['UKGC'],
      observedOn: '2026-01-18',
    });
    expect(before.results).toMatchObject([
      { rule_id: 'UKGC-BON-001', outcome: 'not_applicable', reason: 'before_effective_date' },
    ]);
    const onTheDay = await run({
      ruleset: ukgcCap,
      promotion: fifteen,
      jurisdictions: ['UKGC'],
      observedOn: '2026-01-19',
    });
    expect(onTheDay.results).toMatchObject([{ rule_id: 'UKGC-BON-001', outcome: 'breach' }]);
  });

  it('keeps pending rules dark: no result, and the jurisdiction says it awaits review', async () => {
    const shipped = loadRuleset({ regulatory: bundledRegulatoryRules(), categories });
    const report = await run({ ruleset: shipped, promotion: fifteen, jurisdictions: ['UKGC'] });
    expect(report.results).toEqual([]);
    expect(report.coverage).toEqual([
      {
        jurisdiction: 'UKGC',
        status: 'not_covered',
        reason: 'rules_pending_review',
        active_rules: 0,
        pending_rules: 12,
      },
    ]);
  });

  it('lists a held jurisdiction outside the ruleset as not covered, never silence', async () => {
    const report = await run({ ruleset: ukgcCap, jurisdictions: ['UKGC', 'Curacao'] });
    expect(report.coverage).toEqual([
      { jurisdiction: 'UKGC', status: 'covered', active_rules: 1, pending_rules: 0 },
      {
        jurisdiction: 'Curacao',
        status: 'not_covered',
        reason: 'no_ruleset',
        active_rules: 0,
        pending_rules: 0,
      },
    ]);
  });

  it('says partial when a jurisdiction has active and pending rules', async () => {
    const mixed = loadRuleset({
      regulatory: [
        ...activated(['UKGC-BON-001']),
        ...bundledRegulatoryRules().filter((r) => (r as { id: string }).id === 'UKGC-ADV-004'),
      ],
      categories,
    });
    const report = await run({ ruleset: mixed, jurisdictions: ['UKGC'] });
    expect(report.coverage).toEqual([
      {
        jurisdiction: 'UKGC',
        status: 'partial',
        reason: 'rules_pending_review',
        active_rules: 1,
        pending_rules: 1,
      },
    ]);
    expect(ids(report.results)).toEqual(['UKGC-BON-001']);
  });

  it('runs internal rules end to end with zero regulatory rules loaded', async () => {
    const own = loadRuleset({ internal: [ACME_INT_001] });
    const forty = await run({ ruleset: own, promotion: promo([{ wagering_requirement: 40 }]) });
    expect(forty.results).toEqual([
      expect.objectContaining({
        rule_id: 'ACME-INT-001',
        outcome: 'breach',
        citation: { document: 'Acme promotional policy v3', url: 'https://acme.example/policy' },
      }),
    ]);
    expect(forty.coverage).toEqual([
      { jurisdiction: 'internal', status: 'covered', active_rules: 1, pending_rules: 0 },
    ]);
    const thirty = await run({ ruleset: own, promotion: promo([{ wagering_requirement: 30 }]) });
    expect(thirty.results.map((r) => r.outcome)).toEqual(['no_breach']);
  });

  it('runs the 11 mechanical rules without ever building a model client', async () => {
    const mechanical = activated().filter((r) => kindOf(r['template'] as never) === 'mechanical');
    let built = 0;
    const judge = (): Judge => {
      built += 1;
      throw new Error('a mechanical rule must not build a model client');
    };
    const report = await run({
      ruleset: loadRuleset({ regulatory: mechanical, categories }),
      jurisdictions: ['UKGC', 'MGA'],
      judge,
      promotion: promo([{ wagering_requirement: 40 }], { min_deposit: 20 }),
    });
    expect(report.results).toHaveLength(11);
    expect(built).toBe(0);
  });

  it('builds the model client at most once for many judgement rules', async () => {
    let built = 0;
    const judge = (): Judge => {
      built += 1;
      return {
        judge: (req) =>
          Promise.resolve({ rule_id: req.rule.id, verdict: 'no_breach', reason: 'r' }),
      };
    };
    await run({
      ruleset: loadRuleset({ regulatory: activated(), categories }),
      jurisdictions: ['UKGC', 'MGA'],
      judge,
    });
    expect(built).toBe(1);
  });

  it('tries to build the model client once, and a failed build means no model', async () => {
    let built = 0;
    const judge = (): Judge => {
      built += 1;
      throw new Error('no API key');
    };
    const report = await run({
      ruleset: loadRuleset({ regulatory: activated(), categories }),
      jurisdictions: ['UKGC', 'MGA'],
      judge,
    });
    expect(built).toBe(1);
    const copy = report.results.filter((r) => r.template === 'COPY_JUDGEMENT');
    expect(copy.map((r) => r.outcome === 'not_assessed' && r.reason)).toEqual(
      Array(copy.length).fill('no_model'),
    );
  });

  it('with no model, every judgement rule is not assessed and no rule is left out', async () => {
    const report = await run({
      ruleset: loadRuleset({ regulatory: activated(), categories }),
      jurisdictions: ['UKGC', 'MGA'],
    });
    expect(report.results).toHaveLength(23);
    const judgement = report.results.filter((r) => kindOf(r.template) === 'judgement');
    expect(judgement).toHaveLength(8);
    expect(
      judgement.every((r) => r.outcome === 'not_assessed' || r.outcome === 'not_applicable'),
    ).toBe(true);
    const platform = report.results.filter((r) => r.template === 'PLATFORM_BEHAVIOUR');
    expect(platform.map((r) => r.outcome === 'not_assessed' && r.reason)).toEqual(
      Array(4).fill('not_observable'),
    );
  });

  it('does not assess UKGC-BON-002 for a poker-spanning promotion', async () => {
    const report = await run({
      ruleset: loadRuleset({ regulatory: activated(['UKGC-BON-002']), categories }),
      jurisdictions: ['UKGC'],
      promotion: promo([{ vertical: 'poker' }, { vertical: 'casino' }]),
    });
    expect(report.results).toMatchObject([
      { rule_id: 'UKGC-BON-002', outcome: 'not_assessed', reason: 'category_unmapped' },
    ]);
  });

  it('skips a regulator the operator does not hold, and superseded rules', async () => {
    const superseded = { ...ACME_INT_001, id: 'ACME-INT-002', status: 'superseded' };
    const report = await run({
      ruleset: loadRuleset({
        regulatory: activated(['UKGC-BON-001', 'MGA-CC-003']),
        internal: [ACME_INT_001, superseded],
        categories,
      }),
      jurisdictions: ['MGA'],
    });
    expect(ids(report.results)).toEqual(['MGA-CC-003', 'ACME-INT-001']);
  });

  it('gives an operator with no jurisdiction and no own rules an empty report', async () => {
    expect(await run({ ruleset: loadRuleset({}) })).toEqual({ results: [], coverage: [] });
  });

  it('refuses an observation date that is not a calendar date', async () => {
    await expect(run({ ruleset: loadRuleset({}), observedOn: '2026-13-01' })).rejects.toThrow();
  });

  it('does not assess the terms link of a draft: it appears after publishing', async () => {
    const ruleset = loadRuleset({ internal: [TERMS_LINK_RULE] });
    const live = await run({ ruleset });
    expect(live.results).toMatchObject([{ rule_id: 'ACME-INT-009', outcome: 'breach' }]);
    const withLink = promo([{}], { terms_url: 'https://op.example/terms' });
    for (const promotion of [promo([{}]), withLink]) {
      const draft = await run({ ruleset, promotion, draft: true });
      expect(draft.results).toEqual([
        expect.objectContaining({
          rule_id: 'ACME-INT-009',
          outcome: 'not_assessed',
          reason: 'not_published',
          detail: 'The terms link appears after publishing.',
        }),
      ]);
    }
  });

  it('checks a draft against every other rule as it checks a live promotion', async () => {
    const ruleset = loadRuleset({ internal: [ACME_INT_001] });
    const forty = promo([{ wagering_requirement: 40 }]);
    expect(await run({ ruleset, promotion: forty, draft: true })).toEqual(
      await run({ ruleset, promotion: forty }),
    );
  });
});

describe('checkMechanical', () => {
  const mechanical = activated().filter((r) => kindOf(r['template'] as never) === 'mechanical');
  const ruleset = loadRuleset({
    regulatory: mechanical,
    internal: [ACME_INT_001, TERMS_LINK_RULE],
    categories,
  });
  const promotion = promo([{ wagering_requirement: 40 }], { min_deposit: 20 });

  it('gives the same results as the full check for the rules it runs, without waiting', async () => {
    const input = { promotion, observedOn: '2026-11-27', jurisdictions: ['UKGC', 'MGA'], ruleset };
    const sync = checkMechanical(input);
    const full = await checkPromotion(input);
    expect(sync.length).toBeGreaterThan(0);
    expect(sync).toEqual(full.results.filter((r) => sync.some((s) => s.rule_id === r.rule_id)));
  });

  it('runs only mechanical rules that need nothing from outside: never a terms link or a model', () => {
    const results = checkMechanical({
      promotion,
      observedOn: '2026-11-27',
      jurisdictions: ['UKGC', 'MGA'],
      ruleset: loadRuleset({ regulatory: activated(), internal: [TERMS_LINK_RULE], categories }),
    });
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(kindOf(r.template)).toBe('mechanical');
      expect(r.template).not.toBe('TERMS_REACHABLE');
    }
  });

  it('skips rules of licences the operator does not hold and rules not yet in force', () => {
    const results = checkMechanical({
      promotion,
      observedOn: '2026-01-18',
      jurisdictions: [],
      ruleset: loadRuleset({ regulatory: activated(['UKGC-BON-001']), internal: [ACME_INT_001] }),
    });
    expect(results.map((r) => [r.rule_id, r.outcome])).toEqual([['ACME-INT-001', 'breach']]);
  });
});
