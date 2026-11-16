import type { ListedPromotion, ParsedPromotion } from '@betpromo/domain';
import { parsePromotion, rowOf } from '@betpromo/domain';
import type { DiffItem, PageObservation, ScanPage, ScanResult } from '@betpromo/identity';
import { applyScan, emptyState } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import type { Fixture } from '../../scripts/eval/fixtures.ts';
import { loadFixtures } from '../../scripts/eval/fixtures.ts';
import { competitorOf, idCounter, scanOf, scanPageOf } from '../../scripts/identity/scan-of.ts';

/**
 * S04 gate (G7): one known change → exactly one diff of the expected shape (owner decision D8).
 * Scan 1 is the fixture's expected.json; scan 2 is a copy with one change. The expected item is
 * written from the spec's diff shapes, not from the engine's output.
 */
const { fixtures } = loadFixtures();

function fixture(id: string): Fixture {
  const f = fixtures.find((x) => x.id === id);
  if (f === undefined) throw new Error(`fixture ${id} not found`);
  return f;
}

type Input = Record<string, unknown> & { components: Record<string, unknown>[] };

/** A deep copy of the fixture's only promotion as schema input (no derived `verticals`). */
function inputOf(id: string): Input {
  const [promotion] = scanPageOf(fixture(id), 'expected').observations ?? [];
  if (promotion?.kind !== 'parsed') throw new Error(`${id}: not an item page`);
  const copy: Record<string, unknown> = structuredClone(promotion.promotion);
  delete copy['verticals'];
  return copy as Input;
}

function itemPage(id: string, promotion: ParsedPromotion): ScanPage {
  const base = scanPageOf(fixture(id), 'expected');
  return {
    ...base,
    text_hash: `${base.text_hash}-mutated`,
    observations: [{ kind: 'parsed', promotion }],
  };
}

function listPage(id: string, change: (cards: ListedPromotion[]) => ListedPromotion[]): ScanPage {
  const base = scanPageOf(fixture(id), 'expected');
  const cards = (base.observations ?? []).flatMap((o) => (o.kind === 'listed' ? [o.listed] : []));
  const observations: PageObservation[] = change(cards).map((listed) => ({
    kind: 'listed',
    listed,
  }));
  return { ...base, text_hash: `${base.text_hash}-mutated`, observations };
}

/** Scan 1 = the fixture, then every later page in order; returns every result. */
function scans(id: string, ...later: ScanPage[]): ScanResult[] {
  const competitor = competitorOf(fixture(id));
  const newId = idCounter();
  const results: ScanResult[] = [];
  let state = emptyState(competitor);
  [scanPageOf(fixture(id), 'expected'), ...later].forEach((page, i) => {
    const at = `2026-11-${String(16 + i)}T02:00:00.000Z`;
    const result = applyScan(state, scanOf(competitor, [page], at), newId);
    results.push(result);
    state = result.state;
  });
  return results;
}

/** The diffs of the last scan. */
const lastDiffs = (results: readonly ScanResult[]): readonly DiffItem[] =>
  results[results.length - 1]?.diffs ?? [];

function componentOf(input: Input, index: number) {
  const c = input.components[index] as unknown as ParsedPromotion['components'][number];
  return { row: rowOf(c.logic), vertical: c.vertical, index };
}

describe('identity mutations (one known change → exactly 1 diff)', () => {
  it('M1 bonus amount doubled', () => {
    const id = 'vbet.am-2026-11-14-7';
    const input = inputOf(id);
    const c0 = input.components[0] as Record<string, unknown>;
    expect(c0['reward_amount']).toBe(1000);
    c0['reward_amount'] = 2000;
    expect(lastDiffs(scans(id, itemPage(id, parsePromotion(input))))).toEqual([
      {
        kind: 'changed',
        promotion_id: 'p-0001',
        field: 'reward_amount',
        component: componentOf(inputOf(id), 0),
        from: 1000,
        to: 2000,
      },
    ]);
  });

  it('M2 wagering requirement raised', () => {
    const id = 'vbet.am-2026-11-14-8';
    const input = inputOf(id);
    const c0 = input.components[0] as Record<string, unknown>;
    expect(c0['wagering_requirement']).toBe(3);
    c0['wagering_requirement'] = 8;
    expect(lastDiffs(scans(id, itemPage(id, parsePromotion(input))))).toEqual([
      {
        kind: 'changed',
        promotion_id: 'p-0001',
        field: 'wagering_requirement',
        component: componentOf(inputOf(id), 0),
        from: 3,
        to: 8,
      },
    ]);
  });

  it('M3 end date moved', () => {
    const id = 'promos.www.adjarabet.am-2026-11-13';
    const input = inputOf(id);
    expect(input['ends_on']).toBe('2026-12-31');
    input['ends_on'] = '2027-01-07';
    expect(lastDiffs(scans(id, itemPage(id, parsePromotion(input))))).toEqual([
      {
        kind: 'changed',
        promotion_id: 'p-0001',
        field: 'ends_on',
        from: '2026-12-31',
        to: '2027-01-07',
      },
    ]);
  });

  it('M4 renamed', () => {
    const id = 'totogaming.am-2026-11-14-7';
    const input = inputOf(id);
    const before = input['name'];
    input['name'] = 'Սլոթ Ռոյալ Plus';
    expect(lastDiffs(scans(id, itemPage(id, parsePromotion(input))))).toEqual([
      {
        kind: 'changed',
        promotion_id: 'p-0001',
        field: 'name',
        from: before,
        to: 'Սլոթ Ռոյալ Plus',
      },
    ]);
  });

  it('M5 component added', () => {
    const id = 'daznbet.fr-2026-11-13-3';
    const input = inputOf(id);
    input.components.push({ ...structuredClone(input.components[0]), vertical: 'casino' });
    expect(lastDiffs(scans(id, itemPage(id, parsePromotion(input))))).toEqual([
      { kind: 'component_added', promotion_id: 'p-0001', component: componentOf(input, 1) },
    ]);
  });

  it('M6 component removed', () => {
    const id = 'vbet.am-2026-11-14-7';
    const input = inputOf(id);
    // Its index is its position in the earlier promotion (owner decision 2026-11-16, S05 review).
    const removed = componentOf(input, 1);
    input.components.splice(1, 1);
    expect(lastDiffs(scans(id, itemPage(id, parsePromotion(input))))).toEqual([
      { kind: 'component_removed', promotion_id: 'p-0001', component: removed },
    ]);
  });

  it('M7 promotion added to a list', () => {
    const id = 'totogaming.am-2026-11-14';
    const results = scans(
      id,
      listPage(id, (cards) => [...cards, { name: 'Test Promo M7' }]),
    );
    const firstCount = results[0]?.diffs.length ?? -1;
    expect(lastDiffs(results)).toEqual([
      {
        kind: 'new',
        promotion_id: `p-${String(firstCount + 1).padStart(4, '0')}`,
        name: 'Test Promo M7',
      },
    ]);
  });

  it('M8 promotion removed from a list: pending after one complete scan, expired after two', () => {
    const id = 'vbet.am-2026-11-14';
    const drop = (cards: ListedPromotion[]) => cards.filter((_, i) => i !== 2);
    const third = scanPageOf(fixture(id), 'expected').observations?.[2];
    const name = third?.kind === 'listed' ? third.listed.name : '';
    const results = scans(id, listPage(id, drop), listPage(id, drop));
    expect(results[1]?.diffs).toEqual([]);
    expect(results[2]?.diffs).toEqual([{ kind: 'expired', promotion_id: 'p-0003', name }]);
  });

  it('M9 a logic answer becomes stated: unclassified → a real row', () => {
    const id = 'vbet.am-2026-11-14-5';
    const full = inputOf(id);
    const partial = inputOf(id);
    const logic = (partial.components[0] as { logic: Record<string, unknown> }).logic;
    const effect = (logic['effect'] as { value: string }).value;
    delete logic['effect'];
    const before = parsePromotion(partial);
    expect(rowOf(before.components[0]?.logic ?? {})).toBe('unclassified'); // precondition
    const competitor = competitorOf(fixture(id));
    const newId = idCounter();
    const first = applyScan(
      emptyState(competitor),
      scanOf(competitor, [itemPage(id, before)], '2026-11-16T02:00:00.000Z'),
      newId,
    );
    const second = applyScan(
      first.state,
      scanOf(competitor, [itemPage(id, parsePromotion(full))], '2026-11-17T02:00:00.000Z'),
      newId,
    );
    expect(second.diffs).toEqual([
      {
        kind: 'changed',
        promotion_id: 'p-0001',
        field: 'logic.effect',
        component: componentOf(full, 0),
        to: effect,
      },
    ]);
  });

  it('M10 minimum deposit no longer stated', () => {
    const id = 'vbet.am-2026-11-14-8';
    const input = inputOf(id);
    const c1 = input.components[1] as Record<string, unknown>;
    expect(c1['min_deposit']).toBe(2000);
    delete c1['min_deposit'];
    expect(lastDiffs(scans(id, itemPage(id, parsePromotion(input))))).toEqual([
      {
        kind: 'changed',
        promotion_id: 'p-0001',
        field: 'min_deposit',
        component: componentOf(input, 1),
        from: 2000,
      },
    ]);
  });
});

describe('identity non-changes (→ 0 diffs)', () => {
  it('list cards in reverse order', () => {
    const id = 'vbet.am-2026-11-14-2';
    expect(
      lastDiffs(
        scans(
          id,
          listPage(id, (cards) => [...cards].reverse()),
        ),
      ),
    ).toEqual([]);
  });

  it('raw_text with one word added (D6)', () => {
    const id = 'vbet.am-2026-11-14-5';
    const input = inputOf(id);
    input['raw_text'] = `${String(input['raw_text'])} updated`;
    expect(lastDiffs(scans(id, itemPage(id, parsePromotion(input))))).toEqual([]);
  });
});
