import { describe, expect, it } from 'vitest';
import { defaultCompetitorLimit } from './config.ts';
import { createInputSchema } from '../onboarding/input.ts';

describe('defaultCompetitorLimit', () => {
  it('reads a positive integer', () => {
    expect(defaultCompetitorLimit({ BETPROMO_COMPETITOR_LIMIT: '5' })).toBe(5);
  });
  it.each(['0', 'x', '-2', '2.5', ''])('falls back to 3 for %j', (v) => {
    expect(defaultCompetitorLimit({ BETPROMO_COMPETITOR_LIMIT: v })).toBe(3);
  });
  it('falls back to 3 when unset', () => {
    expect(defaultCompetitorLimit({})).toBe(3);
  });
  it('onboarding allows 5 when the variable is 5', () => {
    const limit = defaultCompetitorLimit({ BETPROMO_COMPETITOR_LIMIT: '5' });
    const competitors = ['a', 'b', 'c', 'd', 'e'].map((d) => ({
      url: `https://${d}.com`,
      domain: `${d}.com`,
    }));
    const r = createInputSchema(limit).safeParse({
      company: 'Acme',
      region: 'UK',
      licences: [],
      products: ['casino'],
      files: [],
      competitors,
      hasWebsite: false,
    });
    expect(r.success).toBe(true);
  });
});
