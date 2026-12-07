/**
 * One site's scan events as steps of a manual run (S10f spec §6.4). Events are written as they
 * arrive: `item_started` stores an `in_progress` step; the page's end (`item_parsed`,
 * `item_unchanged`, `item_failed`) sets that same step `done` / `done` / `failed` and adds its
 * numbers. A halt ends the page in hand as `skipped`, never as done. After the scan the summary
 * step `scan_applied` is computed from these events only, never estimated (CLAUDE.md rule 6).
 *
 * Step data holds codes and numbers only: the words live in the web app (`scan/copy.ts`). A
 * promotion name in `item_started` is the competitor's own card text, as the list gave it.
 */
import type { ScanEvent } from '../scan.ts';
import type { StepState } from './store.ts';

type Data = Record<string, unknown>;

export interface StepSink {
  add(kind: string, state: StepState, data: Data): Promise<number>;
  set(id: number, state: StepState, data: Data): Promise<void>;
}

export interface SiteSteps {
  onProgress(e: ScanEvent): Promise<void>;
  /**
   * The summary of the site's reading: `read` pages read (parsed or unchanged), `unchanged` of
   * them not sent to the model (D11), `kept` parsed pages with at least one promotion of the
   * operator's verticals, and `outOfScope` the promotions dropped as other products, only when
   * every parsed page reported it (`outOfScopeKnown`); unknown is left out, never 0.
   */
  applied(complete: boolean): Promise<void>;
  /** After an unexpected error: a page step left in progress ends as failed ('internal'). */
  abandon(): Promise<void>;
}

export function siteSteps(sink: StepSink): SiteSteps {
  let open: { id: number; index: number; data: Data } | undefined;
  let read = 0;
  let unchanged = 0;
  let parsed = 0;
  let kept = 0;
  let outOfScope = 0;
  let reported = 0;

  const end = async (index: number, state: StepState, data: Data): Promise<void> => {
    const page = open;
    if (page !== undefined && page.index === index) {
      open = undefined;
      await sink.set(page.id, state, { ...page.data, ...data });
    } else {
      // An end without its start (not sent by scanCompetitor): stored on its own, still exact.
      await sink.add('item_started', state, { index, ...data });
    }
  };

  return {
    async onProgress(e) {
      switch (e.kind) {
        case 'list_read':
          await sink.add('list_read', 'done', {
            listId: e.listId,
            count: e.count,
            inProducts: e.inProducts,
            unmarked: e.unmarked,
          });
          return;
        case 'list_failed':
          await sink.add('list_failed', 'failed', { listId: e.listId, failure: e.failure });
          return;
        case 'item_started': {
          const data = {
            index: e.index,
            total: e.total,
            ...(e.name === undefined ? {} : { name: e.name }),
          };
          open = { id: await sink.add('item_started', 'in_progress', data), index: e.index, data };
          return;
        }
        case 'item_unchanged':
          read += 1;
          unchanged += 1;
          await end(e.index, 'done', { end: 'item_unchanged' });
          return;
        case 'item_parsed':
          read += 1;
          parsed += 1;
          if (e.kept > 0) kept += 1;
          if (e.outOfScope !== undefined) {
            reported += 1;
            outOfScope += e.outOfScope;
          }
          await end(e.index, 'done', {
            end: 'item_parsed',
            kept: e.kept,
            ...(e.outOfScope === undefined ? {} : { outOfScope: e.outOfScope }),
          });
          return;
        case 'item_failed':
          await end(e.index, 'failed', { end: 'item_failed', failure: e.failure });
          return;
        case 'halted':
          // The page in hand was not read: its step ends, not as done.
          if (open !== undefined) await end(open.index, 'skipped', { end: 'halted' });
          await sink.add('halted', 'skipped', { reason: e.reason });
          return;
      }
    },
    async applied(complete) {
      const known = reported === parsed;
      await sink.add('scan_applied', 'done', {
        complete,
        read,
        unchanged,
        kept,
        outOfScopeKnown: known,
        ...(known ? { outOfScope } : {}),
      });
    },
    async abandon() {
      const page = open;
      open = undefined;
      if (page !== undefined) await sink.set(page.id, 'failed', { ...page.data, end: 'internal' });
    },
  };
}
