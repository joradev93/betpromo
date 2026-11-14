import type { ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { mergePromotions, splitAtHeadings } from './chunk.ts';

const page = (n: number): string =>
  Array.from({ length: n }, (_, i) => `# Promo ${i + 1}\nGet ${i + 1}0% back\n- terms apply`).join(
    '\n\n',
  );

describe('splitAtHeadings', () => {
  it('returns the text unchanged when it fits', () => {
    expect(splitAtHeadings('# A\nx', 100)).toEqual(['# A\nx']);
  });

  it('splits before headings, keeps every line, and stays within the limit', () => {
    const text = page(20);
    const chunks = splitAtHeadings(text, 120);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(120);
    const seen = new Set(chunks.flatMap((c) => c.split('\n')));
    for (const line of text.split('\n')) expect(seen.has(line), line).toBe(true);
  });

  it('starts every chunk after the first at a heading', () => {
    for (const c of splitAtHeadings(page(10), 100).slice(1)) expect(c.startsWith('#')).toBe(true);
  });

  it('splits a block larger than the limit by lines, never inside a line', () => {
    const block = `# Long\n${Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n')}`;
    const chunks = splitAtHeadings(block, 60);
    const lines = chunks.flatMap((c) => c.split('\n'));
    expect(lines.filter((l) => l.startsWith('line '))).toHaveLength(30);
  });
});

const promo = (name: string, extra: Record<string, unknown> = {}): ParsedPromotion =>
  parsePromotion({
    name,
    raw_text: name,
    components: [{ type: 'cashback', vertical: 'sports', ...extra }],
  });

describe('mergePromotions', () => {
  it('keeps one of each name, in first-seen order', () => {
    const merged = mergePromotions([
      [promo('A'), promo('B')],
      [promo('b'), promo('C')],
    ]);
    expect(merged.map((p) => p.name)).toEqual(['A', 'B', 'C']);
  });

  it('keeps the duplicate that states more fields', () => {
    const merged = mergePromotions([[promo('A')], [promo('a', { cashback_percent: 10 })]]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.components[0]).toHaveProperty('cashback_percent', 10);
  });

  it('keeps identical cards within one answer (a list page repeats teaser cards)', () => {
    const merged = mergePromotions([[promo('Slot Tournament'), promo('Slot Tournament')]]);
    expect(merged).toHaveLength(2);
  });

  it('keeps promotions that share a name but not their raw_text (repeated card titles)', () => {
    const slot = (raw: string) => ({ ...promo('Slot Tournament'), raw_text: raw });
    const merged = mergePromotions([
      [slot('Slot Tournament 1-7 Nov'), slot('Slot Tournament 8-14 Nov')],
    ]);
    expect(merged.map((p) => p.raw_text)).toEqual([
      'Slot Tournament 1-7 Nov',
      'Slot Tournament 8-14 Nov',
    ]);
  });
});
