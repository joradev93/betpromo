import { describe, expect, it } from 'vitest';
import { loadFixtures } from '../../scripts/eval/fixtures.ts';

/**
 * The frozen corpus (gate G1). fixtures/<domain>-<YYYY-MM-DD>/ holds page.html, meta.json
 * and a hand-written expected.json. expected.json is read-only for agents (AGENTS.md rule 4).
 */
const { fixtures, problems } = loadFixtures();

describe('fixture corpus', () => {
  it('has at least one fixture (gate G1)', () => {
    expect(fixtures.length + problems.length).toBeGreaterThan(0);
  });

  it('every fixture has page.html, meta.json and a schema-valid expected.json', () => {
    expect(problems).toEqual([]);
  });
});
