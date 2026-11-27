import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PARSER_MODEL, PRICES, activeVerticals } from '@betpromo/domain';
import type { ModelClient, ModelRequest } from '@betpromo/parser';
import { ITEM_PASSES, listOutputJsonSchema } from '@betpromo/parser';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PageFixture } from './fixtures.ts';
import type { Recording } from './recording.ts';
import { inputHashOf, isStale, readRecording, recordingPath, writeRecording } from './recording.ts';
import { runFixtures } from './live.ts';
import { THRESHOLDS, checkThresholds, ratifiedS03Thresholds } from './thresholds.ts';
import { emptyScore } from './score.ts';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'betpromo-runs-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const rec = (over: Partial<Recording> = {}): Recording => ({
  fixtureId: 'vbet.am-2026-11-14-2',
  set: 'sample',
  runKind: 'full',
  model: 'm',
  effort: 'medium',
  instructionsHash: 'a'.repeat(64),
  inputHash: 'b'.repeat(64),
  createdAt: '2026-11-14T10:00:00.000Z',
  batch: false,
  promotions: [],
  report: { chunks: 1, repairs: 0, dropped: [], usage: [] },
  replies: [],
  costUsd: 0.01,
  ...over,
});

describe('recordings', () => {
  it('lives at <set>/<runKind>/<fixtureId>.json', () => {
    expect(recordingPath(root, 'acceptance', 'full', 'x.com-2026-11-13')).toBe(
      join(root, 'acceptance', 'full', 'x.com-2026-11-13.json'),
    );
  });

  it('round-trips through disk, and a missing one reads as undefined', () => {
    writeRecording(root, rec());
    expect(readRecording(root, 'sample', 'full', 'vbet.am-2026-11-14-2')).toEqual(rec());
    expect(readRecording(root, 'sample', 'full', 'nope.com-2026-11-13')).toBeUndefined();
  });

  it('is stale when the instructions or the page input changed (Review Focus 5)', () => {
    const r = rec({ verticals: ['casino', 'multi'] });
    const v = activeVerticals(['casino']);
    expect(isStale(r, r.instructionsHash, r.inputHash, v)).toBe(false);
    expect(isStale(r, 'c'.repeat(64), r.inputHash, v)).toBe(true);
    expect(isStale(r, r.instructionsHash, 'c'.repeat(64), v)).toBe(true);
  });

  it('hashes inputs with sha256', () => {
    expect(inputHashOf('abc')).toMatch(/^[0-9a-f]{64}$/);
    expect(inputHashOf('abc')).not.toBe(inputHashOf('abd'));
  });
});

describe('thresholds', () => {
  it('equal the ratified S03 rows of the execution plan', () => {
    expect(THRESHOLDS).toEqual(ratifiedS03Thresholds());
  });

  const score = (field: number, row: number) => ({
    ...emptyScore(),
    fieldsExpected: 10_000,
    fieldsCorrect: Math.round(field * 10_000),
    componentsExpected: 10_000,
    rowsCorrect: Math.round(row * 10_000),
    promotionsMatched: 1,
    rawTextPresent: 1,
    evidenceTotal: 10,
    evidenceTraced: 10,
  });

  it('passes exactly at the boundary and fails just below, naming each miss', () => {
    expect(checkThresholds(score(0.9, 0.95), { expected: 35, actual: 35 })).toEqual([]);
    const misses = checkThresholds(score(0.8999, 0.9499), { expected: 35, actual: 34 });
    expect(misses.join('\n')).toMatch(/field accuracy/);
    expect(misses.join('\n')).toMatch(/row accuracy/);
    expect(misses.join('\n')).toMatch(/truncation/);
  });

  it('fails on any invented field, missing raw_text and untraced evidence', () => {
    const s = { ...score(1, 1), invented: ['f/x/currency'], rawTextPresent: 0, evidenceTraced: 9 };
    const misses = checkThresholds(s, { expected: 1, actual: 1 }).join('\n');
    expect(misses).toMatch(/invented/);
    expect(misses).toMatch(/raw_text/);
    expect(misses).toMatch(/evidence/);
  });
});

describe('runFixtures', () => {
  const html = '<h1>Weekly Cashback</h1><p>Get 10% back</p>';
  const fixture: PageFixture = {
    source: 'page',
    id: 'shop.com-2026-11-13',
    dir: '/nowhere',
    html,
    meta: {
      url: 'https://shop.com/promotions',
      captured_at: '2026-11-13T09:00:00.000Z',
      viewport: { width: 1, height: 1 },
    },
    expected: { human_count: 1, page: 'item', promotions: [] },
  };
  const client: ModelClient = {
    complete: () =>
      Promise.resolve({
        ok: true,
        stopReason: 'end_turn',
        usage: { input_tokens: 1_000_000, output_tokens: 0 },
        text: JSON.stringify({
          promotions: [
            {
              name: 'Weekly Cashback',
              raw_text: 'Weekly Cashback\nGet 10% back',
              components: [{ vertical: 'casino', logic: {}, cashback_percent: 10 }],
            },
          ],
        }),
      }),
  };

  it('writes one fresh recording per fixture, with promotions, replies and cost', async () => {
    const out = await runFixtures([fixture], {
      client,
      root,
      set: 'sample',
      runKind: 'full',
      effort: 'medium',
      batch: false,
    });
    // Item mode reads the page ITEM_PASSES times (two-pass consensus): one reply and its cost each.
    expect(out.totalCostUsd).toBeCloseTo(ITEM_PASSES * PRICES[PARSER_MODEL].input, 10);
    const r = readRecording(root, 'sample', 'full', fixture.id);
    expect(r?.promotions).toHaveLength(1);
    expect(r?.replies).toHaveLength(ITEM_PASSES);
    expect(r?.costUsd).toBeCloseTo(ITEM_PASSES * PRICES[PARSER_MODEL].input, 10);
    expect(r?.batch).toBe(false);
    expect(r?.verticals).toEqual(['casino', 'live_casino', 'multi']);
  });

  it('never records a sports component: corpus runs parse in the MVP scope', async () => {
    const sports: ModelClient = {
      complete: () =>
        Promise.resolve({
          ok: true,
          stopReason: 'end_turn',
          usage: { input_tokens: 1, output_tokens: 1 },
          text: JSON.stringify({
            promotions: [
              {
                name: 'Weekly Cashback',
                raw_text: 'Weekly Cashback\nGet 10% back',
                components: [{ vertical: 'sports', logic: {}, cashback_percent: 10 }],
              },
            ],
          }),
        }),
    };
    await runFixtures([fixture], {
      client: sports,
      root,
      set: 'sample',
      runKind: 'full',
      effort: 'medium',
      batch: false,
    });
    expect(readRecording(root, 'sample', 'full', fixture.id)?.promotions).toEqual([]);
  });

  it('reads a list fixture in list mode and records names only', async () => {
    const seen: ModelRequest[] = [];
    const listClient: ModelClient = {
      complete: (req) => {
        seen.push(req);
        return Promise.resolve({
          ok: true,
          stopReason: 'end_turn',
          usage: { input_tokens: 1, output_tokens: 1 },
          text: JSON.stringify({ promotions: [{ name: 'Weekly Cashback' }] }),
        });
      },
    };
    const list: PageFixture = {
      ...fixture,
      expected: { human_count: 1, page: 'list', promotions: [{ name: 'Weekly Cashback' }] },
    };
    await runFixtures([list], {
      client: listClient,
      root,
      set: 'sample',
      runKind: 'full',
      effort: 'medium',
      batch: false,
    });
    expect(seen[0]?.schema).toEqual(listOutputJsonSchema());
    expect(readRecording(root, 'sample', 'full', list.id)?.promotions).toEqual([
      { name: 'Weekly Cashback' },
    ]);
  });

  it('halves the recorded cost for a batch run', async () => {
    const out = await runFixtures([fixture], {
      client,
      root,
      set: 'acceptance',
      runKind: 'full',
      effort: 'low',
      batch: true,
    });
    expect(out.totalCostUsd).toBeCloseTo((ITEM_PASSES * PRICES[PARSER_MODEL].input) / 2, 10);
  });
});
