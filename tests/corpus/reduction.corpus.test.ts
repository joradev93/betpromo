/**
 * Content reduction keeps every promotion-bearing part of each page (S03 phase test):
 * the name and every raw_text line of every expected promotion survive reduction.
 */
import { normaliseSpace, reduceHtml, reductionStats, untraceableLines } from '@betpromo/parser';
import { describe, expect, it } from 'vitest';
import { loadFixtures } from '../../scripts/eval/fixtures.ts';

const fixtures = loadFixtures().fixtures.filter((f) => f.source === 'page');

describe('content reduction on the corpus', () => {
  it.each(fixtures.map((f) => [f.id, f] as const))(
    '%s keeps every expected promotion',
    (_id, f) => {
      const reduced = reduceHtml(f.html);
      const text = normaliseSpace(reduced);
      for (const p of f.expected.promotions) {
        // Names match case-insensitively, as the scorer matches them.
        expect(text.toLowerCase(), `${f.id}: name "${p.name}"`).toContain(
          normaliseSpace(p.name).toLowerCase(),
        );
        expect(untraceableLines(p.raw_text, reduced), `${f.id}: raw_text of "${p.name}"`).toEqual(
          [],
        );
      }
    },
  );

  it('removes at least 90% of the page bytes on average', () => {
    const ratios = fixtures.map((f) => reductionStats(f.html, reduceHtml(f.html)).ratio);
    const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    console.log(`mean reduction ${(mean * 100).toFixed(1)}% over ${ratios.length} fixtures`);
    expect(mean).toBeGreaterThanOrEqual(0.9);
  });
});
