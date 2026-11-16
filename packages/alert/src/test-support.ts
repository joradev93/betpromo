/**
 * Test-only builders for alert tests: run scans through the S04 engine from an empty state and
 * return the alert input of the last scan. Promotions are built with identity's test builders.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import type { CompetitorState, Scan, ScanPage } from '@betpromo/identity';
import { applyScan, emptyState } from '@betpromo/identity';
import type { AlertInput } from './changes.ts';

export { ODDS_BOOST, defined, makePromotion } from '../../identity/src/test-support.ts';

export const COMPETITOR = 'x.am';
export const LIST = 'https://x.am/promotions';

export const listPage = (names: readonly string[], hash = names.join('|')): ScanPage => ({
  url: LIST,
  kind: 'list',
  text_hash: hash,
  observations: names.map((name) => ({ kind: 'listed', listed: { name } })),
});

export const itemPage = (
  url: string,
  promotions: readonly ParsedPromotion[],
  hash = `${url}#${promotions.map((p) => JSON.stringify(p)).join('|')}`,
): ScanPage => ({
  url,
  kind: 'item',
  text_hash: hash,
  observations: promotions.map((promotion) => ({ kind: 'parsed', promotion })),
});

export interface ScanSpec {
  readonly pages: readonly ScanPage[];
  readonly complete?: boolean;
}

/** Scans in order from an empty state, one day apart; the alert input of the last scan. */
export function lastScan(specs: readonly ScanSpec[]): AlertInput {
  let n = 0;
  const newId = () => `p-${String((n += 1)).padStart(4, '0')}`;
  let before: CompetitorState = emptyState(COMPETITOR);
  let input: AlertInput | undefined;
  specs.forEach((spec, i) => {
    const scan: Scan = {
      competitor_id: COMPETITOR,
      scanned_at: `2026-11-${String(16 + i)}T02:00:00.000Z`,
      complete: spec.complete ?? true,
      pages: spec.pages,
    };
    const result = applyScan(before, scan, newId);
    input = { competitor: COMPETITOR, before, scan, result };
    before = result.state;
  });
  if (input === undefined) throw new Error('lastScan needs at least one scan');
  return input;
}
