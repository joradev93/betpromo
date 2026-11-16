/**
 * Fixture A and a changed copy A′ → the alert email (phase S05 CLI, `pnpm alert render`). A is a
 * fixture id or a JSON file; A′ is a JSON file. Both have the expected.json shape
 * (`{ page, promotions }`). A is scan 1 and A′ is scan 2 of the same page.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { RenderedAlert } from '@betpromo/alert';
import { composeAlert, loadPalette } from '@betpromo/alert';
import { parseListed, parsePromotion } from '@betpromo/domain';
import type { PageObservation, Scan, ScanPage } from '@betpromo/identity';
import { applyScan, emptyState } from '@betpromo/identity';
import { loadFixtures } from '../eval/fixtures.ts';
import { competitorOf, idCounter, scanPageOf } from '../identity/scan-of.ts';

export interface PairArgs {
  readonly before: string;
  readonly after: string;
  readonly appUrl?: string;
}

interface PageFile {
  readonly page: 'item' | 'list';
  readonly promotions: readonly unknown[];
}

function readPageFile(path: string): { file: PageFile; hash: string } {
  const text = readFileSync(path, 'utf8');
  const file = JSON.parse(text) as PageFile;
  if (file.page !== 'item' && file.page !== 'list') {
    throw new Error(`${path}: "page" must be "item" or "list"`);
  }
  if (!Array.isArray(file.promotions)) throw new Error(`${path}: "promotions" must be a list`);
  return { file, hash: createHash('sha256').update(text).digest('hex') };
}

/** `verticals` is derived; the input schema does not accept it. */
function withoutVerticals(p: unknown): unknown {
  if (typeof p !== 'object' || p === null) return p;
  return Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'verticals'));
}

function observations(file: PageFile): PageObservation[] {
  return file.page === 'list'
    ? file.promotions.map((p) => ({ kind: 'listed', listed: parseListed(p) }))
    : file.promotions.map((p) => ({
        kind: 'parsed',
        promotion: parsePromotion(withoutVerticals(p)),
      }));
}

const isFile = (ref: string): boolean => ref.endsWith('.json') || existsSync(ref);

/** Scan 1 of A: the competitor, the page, its URL and kind (which A′ reuses). */
function firstPage(ref: string): { competitor: string; page: ScanPage } {
  if (isFile(ref)) {
    const { file, hash } = readPageFile(ref);
    return {
      competitor: 'local',
      page: {
        url: 'local://page',
        kind: file.page,
        text_hash: hash,
        observations: observations(file),
      },
    };
  }
  const fixture = loadFixtures().fixtures.find((f) => f.id === ref);
  if (fixture === undefined) throw new Error(`fixture ${ref} not found (or give a .json file)`);
  return { competitor: competitorOf(fixture), page: scanPageOf(fixture, 'expected') };
}

export function renderPair(args: PairArgs): RenderedAlert | undefined {
  const { competitor, page } = firstPage(args.before);
  const { file, hash } = readPageFile(args.after);
  if (file.page !== page.kind)
    throw new Error(`A is a ${page.kind} page but A′ is a ${file.page} page`);
  const second: ScanPage = { ...page, text_hash: hash, observations: observations(file) };

  const newId = idCounter();
  const scan = (pages: readonly ScanPage[], at: string): Scan => ({
    competitor_id: competitor,
    scanned_at: at,
    complete: true,
    pages,
  });
  const first = applyScan(emptyState(competitor), scan([page], '2026-11-16T02:00:00.000Z'), newId);
  const secondScan = scan([second], '2026-11-17T02:00:00.000Z');
  const result = applyScan(first.state, secondScan, newId);
  const palette = loadPalette();
  return composeAlert(
    { competitor, before: first.state, scan: secondScan, result },
    args.appUrl === undefined ? { palette } : { palette, appUrl: args.appUrl },
  );
}
