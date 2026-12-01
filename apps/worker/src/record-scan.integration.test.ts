/**
 * S10b: `recordScan`, the one writer of a scan's run record and change log, used by the night run
 * and by the e2e seed. Real Postgres.
 */
import type { Scan } from '@betpromo/identity';
import { applyScan, emptyState } from '@betpromo/identity';
import { makePromotion } from '@betpromo/identity/test-support';
import type { ParsedPromotion } from '@betpromo/domain';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { recordScan } from './record-scan.ts';
import { freshDatabase } from './test/db.ts';

let db: { client: pg.Client; drop(): Promise<void> };
beforeAll(async () => {
  db = await freshDatabase('betpromo_s10b_record_scan');
});
afterAll(async () => {
  await db.drop();
});

const cashback = (name: string): ParsedPromotion =>
  makePromotion({
    name,
    description: 'Casino Cashback: full terms on this page.',
    components: [{ vertical: 'casino', answers: { effect: 'share_back' } }],
  });

function scanOf(at: string, pages: readonly (readonly [string, ParsedPromotion])[]): Scan {
  return {
    competitor_id: 'c1',
    scanned_at: at,
    complete: true,
    pages: pages.map(([url, promotion]) => ({
      url,
      kind: 'item',
      text_hash: `${url}#${promotion.name}`,
      observations: [{ kind: 'parsed', promotion }],
    })),
  };
}

describe('recordScan', () => {
  it('records the baseline run with its counts and no change, then the provisional change', async () => {
    const first = scanOf('2026-11-17T01:00:00.000Z', [
      ['https://c1.example/promo/cash', cashback('Casino Cashback')],
    ]);
    let n = 0;
    const newId = (): string => `p${String((n += 1))}`;
    const before = emptyState('c1');
    const one = applyScan(before, first, newId);
    const runId = await recordScan(db.client, {
      competitorId: 'c1',
      night: '2026-11-17',
      startedAt: '2026-11-17T01:00:00.000Z',
      finishedAt: '2026-11-17T01:05:00.000Z',
      report: { complete: true, reasons: [] },
      verticals: ['casino', 'live_casino'],
      before,
      scan: first,
      result: one,
    });
    const run = await db.client.query<{ id: string; complete: boolean; report: unknown }>(
      `SELECT id, complete, report FROM scan_runs`,
    );
    expect(run.rows).toEqual([
      {
        id: runId,
        complete: true,
        report: {
          complete: true,
          reasons: [],
          diffs: 1,
          verticals: { by_vertical: { casino: 1, live_casino: 0 }, unknown: 0 },
        },
      },
    ]);
    // The competitor's first scan is its baseline, not a change (D2).
    expect((await db.client.query(`SELECT 1 FROM promotion_changes`)).rows).toEqual([]);

    const second = scanOf('2026-11-18T01:00:00.000Z', [
      ['https://c1.example/promo/weekly', cashback('Weekly Slot Rebate')],
    ]);
    const two = applyScan(one.state, second, newId);
    expect(two.provisional).toHaveLength(1);
    const secondId = await recordScan(db.client, {
      competitorId: 'c1',
      night: '2026-11-18',
      startedAt: '2026-11-18T01:00:00.000Z',
      finishedAt: '2026-11-18T01:05:00.000Z',
      report: { complete: true, reasons: [] },
      verticals: ['casino', 'live_casino'],
      before: one.state,
      scan: second,
      result: two,
    });
    const changes = await db.client.query<{
      scan_run_id: string;
      night: string;
      promotion_id: string;
      provisional: unknown;
      recorded_at: Date;
    }>(
      `SELECT scan_run_id, to_char(night, 'YYYY-MM-DD') AS night, promotion_id, provisional,
              recorded_at
         FROM promotion_changes ORDER BY id`,
    );
    expect(changes.rows).toHaveLength(two.diffs.length);
    const match = two.provisional[0];
    for (const row of changes.rows) {
      expect(row.scan_run_id).toBe(secondId);
      expect(row.night).toBe('2026-11-18');
      expect(row.recorded_at.toISOString()).toBe('2026-11-18T01:05:00.000Z');
      expect(row.provisional).toEqual(
        row.promotion_id === match?.promotion_id
          ? { signature: match.signature, score: match.score }
          : null,
      );
    }
    expect(changes.rows.some((r) => r.provisional !== null)).toBe(true);
  });

  it('manual scans carry manual_scan_id; night scans leave it NULL', async () => {
    const { rows } = await db.client.query<{ id: string }>(
      `INSERT INTO manual_scans (status, created_at, limits)
       VALUES ('running', now(), '{"run_usd":5,"month_usd":10,"model_calls":150}') RETURNING id`,
    );
    const manualId = Number(rows[0]?.id);
    const before = emptyState('c2');
    const scan: Scan = { ...scanOf('2026-11-30T10:00:00.000Z', []), competitor_id: 'c2' };
    const result = applyScan(before, scan, () => 'q1');
    const record = {
      competitorId: 'c2',
      startedAt: '2026-11-30T10:00:00.000Z',
      finishedAt: '2026-11-30T10:05:00.000Z',
      report: { complete: true },
      verticals: ['casino'] as const,
      before,
      scan,
      result,
    };
    const nightId = await recordScan(db.client, { ...record, night: '2026-11-29' });
    const manualRunId = await recordScan(db.client, {
      ...record,
      night: '2026-11-30',
      manualScanId: manualId,
    });
    const stored = await db.client.query<{ id: string; manual_scan_id: string | null }>(
      `SELECT id, manual_scan_id FROM scan_runs WHERE competitor_id = 'c2' ORDER BY id`,
    );
    expect(stored.rows).toEqual([
      { id: nightId, manual_scan_id: null },
      { id: manualRunId, manual_scan_id: String(manualId) },
    ]);
  });
});
