/**
 * The ten alert scenarios of phase S05 (plan Task 6; owner decision D10). Each starts from a real
 * fixture's expected.json and changes it in code, then runs the scans through the S04 engine. The
 * changes are test inputs, not observations: no fixture or recording is modified.
 */
import type { AlertInput, RenderedAlert } from '@betpromo/alert';
import { composeAlert, loadPalette } from '@betpromo/alert';
import type { ListedPromotion, ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import type { CompetitorState, Scan, ScanPage } from '@betpromo/identity';
import { applyScan, emptyState } from '@betpromo/identity';
import type { Fixture } from '../eval/fixtures.ts';
import { loadFixtures } from '../eval/fixtures.ts';
import { competitorOf, idCounter, scanPageOf } from '../identity/scan-of.ts';

export interface Scenario {
  readonly id: string;
  readonly title: string;
  build(): AlertInput;
}

let corpus: readonly Fixture[] | undefined;

function fixture(id: string): Fixture {
  corpus ??= loadFixtures().fixtures;
  const f = corpus.find((x) => x.id === id);
  if (f === undefined) throw new Error(`fixture ${id} not found`);
  return f;
}

type Input = Record<string, unknown> & { components: Record<string, unknown>[] };

/** A deep copy of an item fixture's only promotion, as schema input. */
function inputOf(id: string): Input {
  const [obs] = scanPageOf(fixture(id), 'expected').observations ?? [];
  if (obs?.kind !== 'parsed') throw new Error(`${id}: not an item page`);
  const copy: Record<string, unknown> = structuredClone(obs.promotion);
  delete copy['verticals'];
  return copy as Input;
}

function componentOf(input: Input, index: number): Record<string, unknown> {
  const c = input.components[index];
  if (c === undefined) throw new Error(`no component ${String(index)}`);
  return c;
}

/** Sets a value after checking the fixture states the value the scenario expects. */
function change(target: Record<string, unknown>, field: string, from: unknown, to: unknown): void {
  if (target[field] !== from) {
    throw new Error(`expected ${field} = ${String(from)}, found ${String(target[field])}`);
  }
  target[field] = to;
}

/** The fixture's page as read. */
const page = (id: string): ScanPage => scanPageOf(fixture(id), 'expected');

/** The fixture's page, showing a changed promotion (and so a changed text hash). */
function changedPage(id: string, promotion: ParsedPromotion, url?: string): ScanPage {
  const base = page(id);
  return {
    ...base,
    url: url ?? base.url,
    text_hash: `${base.text_hash}-mutated`,
    observations: [{ kind: 'parsed', promotion }],
  };
}

function changedList(
  id: string,
  change: (cards: ListedPromotion[]) => ListedPromotion[],
): ScanPage {
  const base = page(id);
  const cards = (base.observations ?? []).flatMap((o) => (o.kind === 'listed' ? [o.listed] : []));
  return {
    ...base,
    text_hash: `${base.text_hash}-mutated`,
    observations: change(cards).map((listed) => ({ kind: 'listed', listed })),
  };
}

interface Step {
  readonly pages: readonly ScanPage[];
  readonly complete?: boolean;
}

/** Scans one competitor in order from an empty state; the alert input of the last scan. */
function lastOf(competitor: string, steps: readonly Step[]): AlertInput {
  const newId = idCounter();
  let before: CompetitorState = emptyState(competitor);
  let input: AlertInput | undefined;
  steps.forEach((step, i) => {
    const scan: Scan = {
      competitor_id: competitor,
      scanned_at: `2026-11-${String(16 + i)}T02:00:00.000Z`,
      complete: step.complete ?? true,
      pages: step.pages,
    };
    const result = applyScan(before, scan, newId);
    input = { competitor, before, scan, result };
    before = result.state;
  });
  if (input === undefined) throw new Error('no scan');
  return input;
}

const VBET = 'vbet.am-2026-11-14';
const competitor = (id: string): string => competitorOf(fixture(id));

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 's01-wagering-change',
    title: 'Wagering requirement raised on a casino welcome offer',
    build() {
      const id = `${VBET}-8`;
      const after = inputOf(id);
      change(componentOf(after, 0), 'wagering_requirement', 3, 5);
      return lastOf(competitor(id), [
        { pages: [page(id)] },
        { pages: [changedPage(id, parsePromotion(after))] },
      ]);
    },
  },
  {
    id: 's02-new-on-list-incomplete',
    title: 'A new card on the list page, found by a scan that did not finish',
    build() {
      const id = VBET;
      return lastOf(competitor(id), [
        { pages: [page(id)] },
        {
          pages: [changedList(id, (cards) => [{ name: 'Weekend Free Spins' }, ...cards])],
          complete: false,
        },
      ]);
    },
  },
  {
    id: 's03-expired',
    title: 'A casino offer gone from two complete scans in a row',
    build() {
      const keep = page(`${VBET}-7`);
      return lastOf(competitor(VBET), [
        { pages: [keep, page(`${VBET}-8`)] },
        { pages: [keep] },
        { pages: [keep] },
      ]);
    },
  },
  {
    id: 's04-component-added',
    title: 'Free spins added to a casino welcome offer',
    build() {
      const id = `${VBET}-8`;
      const before = inputOf(id);
      before.components.splice(1, 1);
      return lastOf(competitor(id), [
        { pages: [changedPage(id, parsePromotion(before))] },
        { pages: [page(id)] },
      ]);
    },
  },
  {
    id: 's05-component-removed',
    title: 'The ice hockey part removed from a sports guarantee',
    build() {
      const id = 'daznbet.fr-2026-11-13-5';
      const after = inputOf(id);
      after.components.splice(2, 1);
      return lastOf(competitor(id), [
        { pages: [page(id)] },
        { pages: [changedPage(id, parsePromotion(after))] },
      ]);
    },
  },
  {
    id: 's06-amount-change',
    title: 'Maximum deposit bonus doubled',
    build() {
      const id = `${VBET}-7`;
      const after = inputOf(id);
      change(componentOf(after, 2), 'max_bonus', 50000, 100000);
      return lastOf(competitor(id), [
        { pages: [page(id)] },
        { pages: [changedPage(id, parsePromotion(after))] },
      ]);
    },
  },
  {
    id: 's07-reword-and-percent',
    title: 'Headline reworded and cashback halved: only the cashback is reported',
    build() {
      const id = 'promos.www.adjarabet.am-2026-11-13';
      const after = inputOf(id);
      change(after, 'name', 'Turbo Start', 'Turbo Start Plus');
      change(componentOf(after, 0), 'cashback_percent', 100, 50);
      return lastOf(competitor(id), [
        { pages: [page(id)] },
        { pages: [changedPage(id, parsePromotion(after))] },
      ]);
    },
  },
  {
    id: 's08-provisional-match',
    title: 'Renamed and moved to a new page: matched, but provisionally',
    build() {
      const id = `${VBET}-7`;
      const after = inputOf(id);
      after['name'] = 'Sport Triple Bonus';
      change(componentOf(after, 0), 'reward_amount', 1000, 1500);
      const input = lastOf(competitor(id), [
        { pages: [page(id)] },
        {
          pages: [
            changedPage(
              id,
              parsePromotion(after),
              'https://www.vbet.am/hy/promotions/all/999001/sport-triple-bonus',
            ),
          ],
        },
      ]);
      if (input.result.provisional.length !== 1) {
        throw new Error('s08: the engine did not report a provisional match');
      }
      return input;
    },
  },
  {
    id: 's09-newly-stated-value',
    title: 'An end date stated for the first time',
    build() {
      const id = `${VBET}-7`;
      const after = inputOf(id);
      change(after, 'ends_on', undefined, '2026-12-31');
      return lastOf(competitor(id), [
        { pages: [page(id)] },
        { pages: [changedPage(id, parsePromotion(after))] },
      ]);
    },
  },
  {
    id: 's10-busy-night',
    title: 'A busy night: a new sports offer, and changes in sports and casino',
    build() {
      const sports = inputOf(`${VBET}-7`);
      change(componentOf(sports, 1), 'min_odds', 1.5, 1.7);
      const casino = inputOf(`${VBET}-8`);
      change(componentOf(casino, 0), 'wagering_requirement', 3, 5);
      return lastOf(competitor(VBET), [
        { pages: [page(`${VBET}-7`), page(`${VBET}-8`)] },
        {
          pages: [
            changedPage(`${VBET}-7`, parsePromotion(sports)),
            changedPage(`${VBET}-8`, parsePromotion(casino)),
            page(`${VBET}-9`),
          ],
        },
      ]);
    },
  },
];

/** The scenario's email. Every scenario must produce one. */
export function renderScenario(scenario: Scenario, appUrl?: string): RenderedAlert {
  const palette = loadPalette();
  const out = composeAlert(
    scenario.build(),
    appUrl === undefined ? { palette } : { palette, appUrl },
  );
  if (out === undefined) throw new Error(`${scenario.id}: no significant change, no email`);
  return out;
}
