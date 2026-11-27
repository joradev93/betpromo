import { describe, expect, it } from 'vitest';
import type { Judge } from './judge.ts';
import type { Ruleset } from './load.ts';
import { loadRuleset } from './load.ts';
import type { PromotionSource } from './source.ts';
import { complianceForSource } from './source.ts';
import { ACME_INT_001, promo } from './test-support.ts';

const forty = promo([{ wagering_requirement: 40 }]);

/** The operator's ruleset, counting every read of its rules. */
function counted(): { ruleset: Ruleset; reads: () => number } {
  const inner = loadRuleset({ internal: [ACME_INT_001] });
  let reads = 0;
  const ruleset: Ruleset = {
    get rules() {
      reads += 1;
      return inner.rules;
    },
    categories: inner.categories,
    byId: (id) => {
      reads += 1;
      return inner.byId(id);
    },
  };
  return { ruleset, reads: () => reads };
}

describe('complianceForSource', () => {
  it('produces no compliance result at all for a competitor source', async () => {
    const { ruleset, reads } = counted();
    let touched = 0;
    const judge = (): Judge => {
      touched += 1;
      throw new Error('never');
    };
    const terms = () => {
      touched += 1;
      return Promise.resolve({ reachable: false as const });
    };
    const result = await complianceForSource(
      { kind: 'competitor', competitor_id: 'c1' },
      [forty, forty],
      { observedOn: '2026-11-27', jurisdictions: ['UKGC', 'Curacao'], ruleset, judge, terms },
    );
    expect(result).toBeUndefined();
    expect(reads()).toBe(0);
    expect(touched).toBe(0);
  });

  it.each<PromotionSource>([
    { kind: 'operator_page' },
    { kind: 'operator_document' },
    { kind: 'generated' },
  ])('checks every promotion of an own source ($kind)', async (source) => {
    const { ruleset } = counted();
    const reports = await complianceForSource(
      source,
      [forty, promo([{ wagering_requirement: 30 }])],
      {
        observedOn: '2026-11-27',
        jurisdictions: [],
        ruleset,
      },
    );
    expect(reports?.map((r) => r.results.map((x) => x.outcome))).toEqual([
      ['breach'],
      ['no_breach'],
    ]);
  });

  it('refuses a source kind it does not know, rather than checking it', async () => {
    const { ruleset, reads } = counted();
    const unknown = { kind: 'competitor_page' } as unknown as PromotionSource;
    await expect(
      complianceForSource(unknown, [forty], {
        observedOn: '2026-11-27',
        jurisdictions: [],
        ruleset,
      }),
    ).rejects.toThrow(/competitor_page/);
    expect(reads()).toBe(0);
  });
});
