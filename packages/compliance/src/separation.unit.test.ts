/**
 * Compliance is separate from extraction (S06 task; docs/01-v1-specification.html stage 08):
 * changing a rule never requires re-reading a page. The engine reads a stored ParsedPromotion
 * and nothing else: no parser, no model SDK, no network.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkPromotion } from './engine.ts';
import { loadRuleset } from './load.ts';
import { ACME_INT_001, promo } from './test-support.ts';

const SRC = fileURLToPath(new URL('.', import.meta.url));
const sources = readdirSync(SRC)
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'test-support.ts')
  .map((f) => ({ f, text: readFileSync(join(SRC, f), 'utf8') }));

describe('compliance is separate from extraction', () => {
  it('reads the package sources', () => {
    expect(sources.map((s) => s.f)).toContain('engine.ts');
  });

  it.each([
    ['the parser', /from '@betpromo\/parser'/],
    ['a model SDK', /@anthropic-ai\//],
    ['the network', /\bfetch\(/],
  ])('no engine source imports or calls %s', (_label, pattern) => {
    expect(sources.filter((s) => pattern.test(s.text)).map((s) => s.f)).toEqual([]);
  });

  it('re-checks a stored promotion against a changed rule without reading the page again', async () => {
    const stored = promo([{ wagering_requirement: 40 }]);
    const check = (max: number) =>
      checkPromotion({
        promotion: stored,
        observedOn: '2026-11-27',
        jurisdictions: [],
        ruleset: loadRuleset({ internal: [{ ...ACME_INT_001, value: { max } }] }),
      });
    expect((await check(35)).results[0]?.outcome).toBe('breach');
    expect((await check(45)).results[0]?.outcome).toBe('no_breach');
  });
});
