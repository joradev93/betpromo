import { applyScan, emptyState } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import { loadFixtures } from '../../scripts/eval/fixtures.ts';
import type { Source } from '../../scripts/identity/scan-of.ts';
import { competitorOf, idCounter, scanOf, scanPageOf } from '../../scripts/identity/scan-of.ts';

/**
 * S04 gate (G7): scan an unchanged page twice → 0 diffs, on every fixture, for both recorded
 * parser runs. A failure prints the diff items: the phase file's stop condition asks for what
 * differed (a reordered list, a rotating banner, a session-dependent headline).
 */
const { fixtures, problems } = loadFixtures();
const SOURCES: readonly Source[] = ['expected', 'recording'];

describe('identity replay (unchanged page → 0 diffs)', () => {
  it('loads the corpus', () => {
    expect(problems).toEqual([]);
    expect(fixtures.length).toBeGreaterThan(0);
  });

  for (const source of SOURCES) {
    describe(source, () => {
      it.each(fixtures.map((f) => [f.id, f] as const))('%s', (_id, fixture) => {
        const competitor = competitorOf(fixture);
        const page = scanPageOf(fixture, source);
        const newId = idCounter();
        const first = applyScan(
          emptyState(competitor),
          scanOf(competitor, [page], '2026-11-16T02:00:00.000Z'),
          newId,
        );
        expect(first.diffs.every((d) => d.kind === 'new')).toBe(true);
        expect(first.diffs).toHaveLength(page.observations?.length ?? -1);

        const second = applyScan(
          first.state,
          scanOf(competitor, [page], '2026-11-17T02:00:00.000Z'),
          newId,
        );
        expect(second.diffs).toEqual([]);
        expect(second.provisional).toEqual([]);

        // D11: the same text hash, the AI not called, the stored observations reused.
        const unchanged = { url: page.url, kind: page.kind, text_hash: page.text_hash };
        const third = applyScan(
          first.state,
          scanOf(competitor, [unchanged], '2026-11-17T02:00:00.000Z'),
          newId,
        );
        expect(third.diffs).toEqual([]);
      });
    });
  }
});
