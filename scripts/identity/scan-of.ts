/**
 * Fixture → identity scan input (S04). A fixture is one page of one competitor. Its observations
 * come from expected.json (agent run 1, by owner decision 2026-11-16) or from the agent recording
 * (run 2), never from a live model call.
 */
import type { PageObservation, Scan, ScanPage } from '@betpromo/identity';
import { endpointTextHash, pageTextHash } from '@betpromo/identity';
import { parseListed, parsePromotion } from '@betpromo/domain';
import type { Fixture } from '../eval/fixtures.ts';
import { RUNS_ROOT, readRecording } from '../eval/recording.ts';

export type Source = 'expected' | 'recording';

/** The competitor a fixture belongs to: its id without the date. */
export const competitorOf = (fixture: Fixture): string =>
  fixture.id.replace(/-\d{4}-\d{2}-\d{2}(?:-\d+)?$/, '');

export function observationsOf(fixture: Fixture, source: Source): PageObservation[] {
  const raw: readonly unknown[] =
    source === 'expected' ? fixture.expected.promotions : recorded(fixture.id);
  return fixture.expected.page === 'list'
    ? raw.map((p) => ({ kind: 'listed', listed: parseListed(p) }))
    : raw.map((p) => ({ kind: 'parsed', promotion: parsePromotion(withoutVerticals(p)) }));
}

function recorded(fixtureId: string): readonly unknown[] {
  const rec = readRecording(RUNS_ROOT, 'agent', 'full', fixtureId);
  if (rec === undefined) throw new Error(`${fixtureId}: no recording in parser-runs/agent/full`);
  return rec.promotions;
}

/** expected.json is validated with the derived `verticals`; the input schema does not allow it. */
function withoutVerticals(p: unknown): unknown {
  if (typeof p !== 'object' || p === null) return p;
  return Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'verticals'));
}

export function textHashOf(fixture: Fixture): string {
  return fixture.source === 'page' ? pageTextHash(fixture.html) : endpointTextHash(fixture.json);
}

export function scanPageOf(fixture: Fixture, source: Source): ScanPage {
  return {
    url: fixture.meta.url,
    kind: fixture.expected.page,
    text_hash: textHashOf(fixture),
    observations: observationsOf(fixture, source),
  };
}

export function scanOf(
  competitorId: string,
  pages: readonly ScanPage[],
  scannedAt: string,
  complete = true,
): Scan {
  return { competitor_id: competitorId, scanned_at: scannedAt, complete, pages };
}

/** Deterministic ids for corpus runs: p-0001, p-0002, … */
export function idCounter(): () => string {
  let n = 0;
  return () => `p-${String((n += 1)).padStart(4, '0')}`;
}
