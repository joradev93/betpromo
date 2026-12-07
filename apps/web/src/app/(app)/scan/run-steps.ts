/**
 * The manual scan's log as blocks (S10f spec §6.4, §8), pure and client-safe: what each source and
 * check of the latest run shows, the run header, the earlier runs, and the polling helpers.
 *
 * Honesty (design brief §7a): a step is done only when its stored state is done; an item with no
 * step yet is one waiting line; an incomplete scan is "Partly read", never a tick; a number is
 * shown only from a stored event, and an unknown count is left out, never 0. Every word comes from
 * `copy.ts`; a step's codes are mapped there, and an unknown code gets a generic line.
 */
import type { CaptureCompetitor, CaptureSource } from '@/data/capture.ts';
import type { NotReadPage, RunFeed } from '@/data/manual-scan.ts';
import type { ScanLimits } from '../../../../../worker/src/manual/limits.ts';
import type { ItemKey, RunRow, StepRow } from '../../../../../worker/src/manual/store.ts';
import {
  ALREADY_LEARNED,
  CHECK_FAILED,
  CHECK_WAITING,
  COMPARISON_LABEL,
  COMPARISON_UPDATED,
  COMPLIANCE_LABEL,
  DOCUMENT_NOT_READ,
  LEARNED,
  NEEDS_EXTENSION_SKIP,
  NOT_CHECKED_RUN_ENDED,
  NOT_FINISHED_RUN_ENDED,
  NOT_READ_RUN_ENDED,
  NOT_READ_YET,
  READ_WAITING,
  REMOVED_SOURCE,
  RUN_DONE,
  RUN_STATE,
  SOURCE_FAILED,
  WAITING_FOR_WORKER,
  WAITING_TURN,
  YOUR_WEBSITE,
  alreadyRead,
  callsLine,
  checkSkipText,
  complianceChecked,
  documentRead,
  endReason,
  itemFailed,
  itemHalted,
  itemNoneOfYours,
  itemNoneRead,
  itemRead,
  itemSummary,
  itemUnchanged,
  listFailed,
  listRead,
  monthSpend,
  notLearned,
  outOfScopePart,
  partlyRead,
  readingItem,
  runSpend,
  skipText,
  storedFailure,
  unchangedPart,
} from './copy.ts';
import type { CaptureStep, ReadAgainTarget } from './steps.ts';
import { reconSteps } from './steps.ts';

export interface RunBlock {
  readonly key: ItemKey;
  readonly section: 'own' | 'competitors' | 'checks';
  readonly label: string;
  /** The website's address, under its label. */
  readonly detail?: string;
  readonly steps: readonly CaptureStep[];
  /** Indexes in `steps` of finished promotion pages, which the run log folds. */
  readonly foldable?: ReadonlySet<number>;
}

const ACTIVE: ReadonlySet<RunRow['status']> = new Set(['learning', 'queued', 'running']);

/** The run still moves: learning in the browser, waiting for the worker, or reading. */
export function isActive(run: RunRow | undefined): boolean {
  return run !== undefined && ACTIVE.has(run.status);
}

/** A whole number ≥ 0 from step data, or undefined: data is read, never trusted. */
function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
}
function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * The step kinds that end an item: a source's summary, skip, document outcome or failure, and a
 * check's outcome. An item of an ended run without one of them was cut off.
 */
const FINAL_KINDS: ReadonlySet<string> = new Set([
  'scan_applied',
  'skipped',
  'document_read',
  'already_read',
  'source_failed',
  'compliance',
  'comparison',
  'check_failed',
]);

/**
 * One `item_started` step (its end is written onto the same step). On an ended run a step still
 * in progress was never read: the worker died with it in hand (`failDeadRuns` ends the run, not
 * its steps), so it is shown as not read, never as being read.
 */
function itemStep(step: StepRow, active: boolean): CaptureStep {
  const i = count(step.data['index']);
  const n = count(step.data['total']);
  if (i === undefined || n === undefined) {
    return { state: step.state === 'done' ? 'failed' : step.state, text: SOURCE_FAILED };
  }
  const name = text(step.data['name']);
  const end = step.data['end'];
  if (step.state === 'in_progress') {
    return active
      ? { state: 'in_progress', text: readingItem(i, n, name) }
      : { state: 'skipped', text: itemHalted(i, n, name) };
  }
  if (step.state === 'skipped') return { state: 'skipped', text: itemHalted(i, n, name) };
  if (step.state === 'failed') {
    const failure = end === 'item_failed' ? String(step.data['failure']) : 'internal';
    return { state: 'failed', text: itemFailed(i, n, name, failure) };
  }
  if (end === 'item_unchanged') return { state: 'done', text: itemUnchanged(i, n, name) };
  if (end === 'item_parsed') {
    if (count(step.data['kept']) !== 0) return { state: 'done', text: itemRead(i, n, name) };
    // "None of your products" only when the parser left at least one out as another product;
    // kept 0 with none left out (or an unknown count) is no evidence why (§7a).
    const outOfScope = count(step.data['outOfScope']);
    return {
      state: 'done',
      text:
        outOfScope !== undefined && outOfScope > 0
          ? itemNoneOfYours(i, n, name)
          : itemNoneRead(i, n, name),
    };
  }
  return { state: 'done', text: itemRead(i, n, name) };
}

/**
 * The per-site summary after reading, computed from the stored numbers only (spec §6.4). A run
 * that reads one page again is incomplete by design (the other pages are not read): its summary
 * is not "Partly read".
 */
function appliedStep(step: StepRow, readsOnePage: boolean): CaptureStep {
  const read = count(step.data['read']);
  const unchanged = count(step.data['unchanged']);
  const kept = count(step.data['kept']);
  if (
    read === undefined ||
    unchanged === undefined ||
    kept === undefined ||
    unchanged > read ||
    kept > read - unchanged
  ) {
    return { state: 'failed', text: SOURCE_FAILED };
  }
  // Pages sent to the model this time; each kept page is one of them.
  const parsed = read - unchanged;
  const parts = [itemSummary(read, parsed, kept)];
  if (unchanged > 0) parts.push(unchangedPart(unchanged));
  // Only when every parsed page reported it; unknown is left out, never 0 (rule 6).
  const outOfScope =
    step.data['outOfScopeKnown'] === true ? count(step.data['outOfScope']) : undefined;
  if (outOfScope !== undefined && outOfScope > 0) parts.push(outOfScopePart(outOfScope));
  const summary = parts.join(' · ');
  return step.data['complete'] === true || readsOnePage
    ? { state: 'done', text: summary }
    : { state: 'partial', text: partlyRead(summary) };
}

/** A read or check step in words. */
function stepLine(
  step: StepRow,
  limits: ScanLimits,
  active: boolean,
  readsOnePage = false,
): CaptureStep {
  const reason = String(step.data['reason']);
  switch (step.kind) {
    case 'item_started':
      return itemStep(step, active);
    case 'list_read': {
      const n = count(step.data['count']);
      const inProducts = count(step.data['inProducts']);
      const unmarked = count(step.data['unmarked']);
      // Steps stored before the split was recorded say the total only.
      const split =
        inProducts === undefined || unmarked === undefined ? undefined : { inProducts, unmarked };
      return n === undefined
        ? { state: 'failed', text: listFailed('other') }
        : { state: step.state, text: listRead(n, split) };
    }
    case 'list_failed':
      return { state: 'failed', text: listFailed(String(step.data['failure'])) };
    case 'halted':
      return { state: 'skipped', text: endReason(reason, limits) };
    case 'scan_applied':
      return appliedStep(step, readsOnePage);
    case 'document_read': {
      const n = count(step.data['promotions']);
      return step.state === 'done' && n !== undefined
        ? { state: 'done', text: documentRead(n) }
        : { state: 'failed', text: DOCUMENT_NOT_READ };
    }
    case 'already_read': {
      const at = text(step.data['readAt']);
      const date = at === undefined ? undefined : runDate(at);
      return date === undefined
        ? { state: 'failed', text: DOCUMENT_NOT_READ }
        : { state: 'done', text: alreadyRead(date) };
    }
    case 'skipped':
      return { state: 'skipped', text: skipText(reason, limits) };
    case 'compliance': {
      if (step.state === 'skipped') return { state: 'skipped', text: checkSkipText(reason) };
      const n = count(step.data['checked']);
      return step.state === 'done' && n !== undefined
        ? { state: 'done', text: complianceChecked(n) }
        : { state: 'failed', text: CHECK_FAILED };
    }
    case 'comparison':
      if (step.state === 'skipped') return { state: 'skipped', text: checkSkipText(reason) };
      return step.state === 'done'
        ? { state: 'done', text: COMPARISON_UPDATED }
        : { state: 'failed', text: CHECK_FAILED };
    case 'check_failed':
      return { state: 'failed', text: CHECK_FAILED };
    default:
      // 'source_failed' and any kind this page does not know: never shown as done, and never in
      // progress once the run ended.
      return {
        state:
          step.state === 'done'
            ? 'failed'
            : step.state === 'in_progress' && !active
              ? 'skipped'
              : step.state,
        text: step.phase === 'check' ? CHECK_FAILED : SOURCE_FAILED,
      };
  }
}

/** The learning part of a site learned in this run (spec §6.2). */
function learnLines(steps: readonly StepRow[], learning: boolean): CaptureStep[] {
  const lines = steps
    .filter((s) => s.kind === 'recon_line')
    .flatMap((s) => {
      const t = text(s.data['text']);
      return t === undefined ? [] : [t];
    });
  const outcome = steps.findLast((s) => s.kind === 'learn_outcome');
  if (outcome === undefined) {
    return lines.length === 0
      ? learning
        ? [{ state: 'waiting', text: WAITING_TURN }]
        : []
      : reconSteps(lines, learning);
  }
  const kind = outcome.data['kind'];
  if (kind === 'learned') return [...reconSteps(lines, false), { state: 'done', text: LEARNED }];
  if (kind === 'skipped')
    return [...reconSteps(lines, false), { state: 'skipped', text: NEEDS_EXTENSION_SKIP }];
  // Failed (or an outcome this page does not know): the stored plain reason, shown once.
  const reason = storedFailure(String(outcome.data['reason']));
  const log = lines.at(-1) === reason ? lines.slice(0, -1) : lines;
  return [...reconSteps(log, false), { state: 'failed', text: notLearned(reason) }];
}

interface Labelled {
  readonly section: RunBlock['section'];
  readonly label: string;
  readonly detail?: string;
  /** A competitor with a stored site manifest. */
  readonly learned?: boolean;
}

function labelOf(
  key: ItemKey,
  sources: readonly CaptureSource[],
  competitors: readonly CaptureCompetitor[],
): Labelled {
  if (key === 'compliance') return { section: 'checks', label: COMPLIANCE_LABEL };
  if (key === 'comparison') return { section: 'checks', label: COMPARISON_LABEL };
  if (key === 'own-website') {
    const site = sources.find((s) => s.kind === 'website');
    return site === undefined
      ? { section: 'own', label: YOUR_WEBSITE }
      : { section: 'own', label: YOUR_WEBSITE, detail: site.name };
  }
  if (key.startsWith('doc:')) {
    const id = key.slice('doc:'.length);
    const doc = sources.find((s) => s.kind === 'document' && s.id === id);
    return { section: 'own', label: doc?.name ?? REMOVED_SOURCE };
  }
  const id = key.slice('competitor:'.length);
  const c = competitors.find((x) => x.id === id);
  return c === undefined
    ? { section: 'competitors', label: REMOVED_SOURCE }
    : { section: 'competitors', label: c.domain, learned: c.learned };
}

/** Before the first run: each own source and competitor, not read yet (spec §8). */
function noRunBlocks(
  sources: readonly CaptureSource[],
  competitors: readonly CaptureCompetitor[],
): RunBlock[] {
  const waiting: readonly CaptureStep[] = [{ state: 'waiting', text: NOT_READ_YET }];
  const blocks: RunBlock[] = [];
  const site = sources.find((s) => s.kind === 'website');
  if (site !== undefined) {
    blocks.push({
      key: 'own-website',
      section: 'own',
      label: YOUR_WEBSITE,
      detail: site.name,
      steps: waiting,
    });
  }
  for (const s of sources) {
    if (s.kind === 'document') {
      blocks.push({ key: `doc:${s.id}`, section: 'own', label: s.name, steps: waiting });
    }
  }
  for (const c of competitors) {
    blocks.push({
      key: `competitor:${c.id}`,
      section: 'competitors',
      label: c.domain,
      steps: waiting,
    });
  }
  return blocks;
}

/**
 * The latest run as blocks, in run order (own website, documents, competitors, then the checks),
 * or, before any run, each source not read yet. `feed.steps` must hold the run's steps so far.
 */
export function runBlocks(
  feed: RunFeed,
  sources: readonly CaptureSource[],
  competitors: readonly CaptureCompetitor[],
): RunBlock[] {
  const run = feed.run;
  if (run === undefined) return noRunBlocks(sources, competitors);
  const active = isActive(run);
  const learning = run.status === 'learning';
  const notRead = notReadOf(feed, active);
  const blocks = run.items.map((item): RunBlock => {
    const { section, label, detail, learned } = labelOf(item.key, sources, competitors);
    const own = feed.steps.filter((s) => s.itemKey === item.key);
    const lines: CaptureStep[] = item.learn
      ? learnLines(
          own.filter((s) => s.phase === 'learn'),
          learning,
        )
      : learned === true
        ? [{ state: 'done', text: ALREADY_LEARNED }]
        : [];
    // A run that reads one page again also shows the full run's other pages still not read, each
    // with its button: they are the oldest lines.
    const retry = item.retry;
    if (retry !== undefined) {
      for (const page of notRead.pages.get(item.key) ?? []) {
        if (page.index !== retry.index) lines.push(notReadLine(page, notRead.target));
      }
    }
    // Finished promotion pages: the run log folds them (newest first, run-view.tsx).
    const foldable = new Set<number>();
    for (const raw of own) {
      if (raw.phase === 'learn') continue;
      // The page read again keeps the number, count and name the full run gave it.
      const s =
        retry === undefined
          ? raw
          : asFullRunPage(raw, retry.index, notRead.page(item.key, retry.index));
      const line = stepLine(s, run.limits, active, retry !== undefined);
      if (s.kind === 'item_started' && line.state === 'done') foldable.add(lines.length);
      const index = count(s.data['index']);
      const page =
        s.kind === 'item_started' && line.state === 'failed' && index !== undefined
          ? notRead.page(item.key, index)
          : undefined;
      // A button only on a page of this run's full run that is still not read.
      lines.push(
        page !== undefined && (retry !== undefined || notRead.run === run.id)
          ? { ...line, readAgain: notRead.target(page) }
          : line,
      );
    }
    const reached = own.some((s) => s.phase !== 'learn');
    const finished = own.some((s) => FINAL_KINDS.has(s.kind));
    if (active) {
      if (!reached && !lines.some((l) => l.state === 'waiting' || l.state === 'in_progress')) {
        lines.push({ state: 'waiting', text: section === 'checks' ? CHECK_WAITING : READ_WAITING });
      }
    } else if (!finished) {
      // The run ended before this item, or in the middle of it (a dead worker writes no end):
      // not read or not finished, never waiting and never done.
      lines.push({
        state: 'skipped',
        text: reached
          ? NOT_FINISHED_RUN_ENDED
          : section === 'checks'
            ? NOT_CHECKED_RUN_ENDED
            : NOT_READ_RUN_ENDED,
      });
    }
    return {
      key: item.key,
      section,
      label,
      ...(detail === undefined ? {} : { detail }),
      steps: lines,
      ...(foldable.size === 0 ? {} : { foldable }),
    };
  });
  // A run that reads one page again: the full run's pages still not read on other sources keep
  // their lines and buttons too, in a block of their own.
  if (run.items.some((i) => i.retry !== undefined)) {
    for (const [key, pages] of notRead.pages) {
      if (run.items.some((i) => i.key === key)) continue;
      const { section, label, detail } = labelOf(key, sources, competitors);
      blocks.push({
        key,
        section,
        label,
        ...(detail === undefined ? {} : { detail }),
        steps: pages.map((p) => notReadLine(p, notRead.target)),
      });
    }
  }
  const order: Readonly<Record<RunBlock['section'], number>> = {
    own: 0,
    competitors: 1,
    checks: 2,
  };
  return blocks
    .map((b, at) => ({ b, at }))
    .sort((x, y) => order[x.b.section] - order[y.b.section] || x.at - y.at)
    .map(({ b }) => b);
}

interface NotReadView {
  /** The full run the latest run belongs to. */
  readonly run: number | undefined;
  /** Pages still not read, by source, in reading order. */
  readonly pages: ReadonlyMap<ItemKey, readonly NotReadPage[]>;
  readonly page: (key: ItemKey, index: number) => NotReadPage | undefined;
  readonly target: (page: NotReadPage) => ReadAgainTarget;
}

function notReadOf(feed: RunFeed, active: boolean): NotReadView {
  const pages = new Map<ItemKey, NotReadPage[]>();
  for (const p of feed.notRead?.pages ?? []) {
    pages.set(p.itemKey, [...(pages.get(p.itemKey) ?? []), p]);
  }
  for (const list of pages.values()) list.sort((a, b) => a.index - b.index);
  const run = feed.notRead?.run;
  return {
    run,
    pages,
    page: (key, index) => pages.get(key)?.find((p) => p.index === index),
    target: (page) => {
      // Pages come only from feed.notRead, which always names its run.
      if (run === undefined) throw new Error('a page not read without its run');
      return {
        run,
        itemKey: page.itemKey,
        index: page.index,
        ...(page.name === undefined ? {} : { name: page.name }),
        disabled: active,
      };
    },
  };
}

/** A page still not read, as its line was: failed, with its button. */
function notReadLine(page: NotReadPage, target: (p: NotReadPage) => ReadAgainTarget): CaptureStep {
  return {
    state: 'failed',
    text: itemFailed(page.index, page.total, page.name, page.failure),
    readAgain: target(page),
  };
}

/** A read-again run's page step with the number, count and name the full run gave the page. */
function asFullRunPage(step: StepRow, index: number, page: NotReadPage | undefined): StepRow {
  if (step.kind !== 'item_started') return step;
  const name = page?.name ?? text(step.data['name']);
  const total = page?.total ?? count(step.data['total']);
  return {
    ...step,
    data: {
      ...step.data,
      index,
      ...(total === undefined ? {} : { total }),
      ...(name === undefined ? {} : { name }),
    },
  };
}

/** Where an active run is: the source and the promotion page being read now. */
export interface RunProgress {
  readonly key: ItemKey;
  readonly index: number;
  readonly total: number;
}

/** The promotion page being read now, or undefined (not reading a page, or the run ended). */
export function runProgress(feed: RunFeed): RunProgress | undefined {
  const run = feed.run;
  if (run === undefined || !isActive(run)) return undefined;
  let latest: StepRow | undefined;
  for (const s of feed.steps) {
    if (s.kind === 'item_started' && s.state === 'in_progress' && (latest?.id ?? -1) < s.id) {
      latest = s;
    }
  }
  if (latest === undefined) return undefined;
  const index = count(latest.data['index']);
  const total = count(latest.data['total']);
  if (index === undefined || total === undefined || total === 0) return undefined;
  return { key: latest.itemKey, index, total };
}

/** "2:05" or "1:02:05": how long a run has been running, from its start to `now`. */
export function elapsedText(startedAt: string | undefined, now: number): string | undefined {
  if (startedAt === undefined) return undefined;
  const start = new Date(startedAt).getTime();
  if (Number.isNaN(start)) return undefined;
  const total = Math.max(0, Math.floor((now - start) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, '0');
  return h > 0 ? `${String(h)}:${String(m).padStart(2, '0')}:${sec}` : `${String(m)}:${sec}`;
}

/** Reasons a step was cut off by the end of the run (not by the source itself). */
const ENDED_BY_RUN: ReadonlySet<string> = new Set([
  'run_ended',
  'stopped_by_you',
  'run_limit',
  'month_limit',
  'call_limit',
  'no_credit',
]);

/**
 * The items an ended run left unfinished because it ended: never reached or cut off in the middle,
 * stopped by a halt, or a check skipped because the run ended. A source that finished with some
 * pages it could not read is not in it: that is the source, not the stop. Empty for a finished
 * or active run.
 */
export function unfinishedKeys(feed: RunFeed): ReadonlySet<string> {
  const run = feed.run;
  if (run === undefined || isActive(run) || run.status === 'done') return new Set();
  const keys = new Set<string>();
  for (const item of run.items) {
    const own = feed.steps.filter((s) => s.itemKey === item.key && s.phase !== 'learn');
    const finished = own.some((s) => FINAL_KINDS.has(s.kind));
    const cut = own.some(
      (s) =>
        s.kind === 'halted' ||
        (s.kind === 'item_started' && s.data['end'] === 'halted') ||
        (s.state === 'skipped' && ENDED_BY_RUN.has(String(s.data['reason']))),
    );
    if (!finished || cut) keys.add(item.key);
  }
  return keys;
}

/** How a run ended, or where it stands. */
export function runStateText(run: RunRow, workerRunning: boolean): string {
  switch (run.status) {
    case 'learning':
      return RUN_STATE.learning;
    case 'queued':
      return workerRunning ? RUN_STATE.queued : WAITING_FOR_WORKER;
    case 'running':
      return RUN_STATE.running;
    case 'done':
      return RUN_DONE;
    default:
      return endReason(run.endReason, run.limits);
  }
}

export interface RunHeader {
  readonly state: string;
  /** Absent with no run ever: there is no history, so the page shows a dash (`HistoricValue`). */
  readonly spend?: string;
  readonly month?: string;
  readonly calls?: string;
}

/**
 * The run header (spec §6.4): state, this run's spend, the month's spend, model calls. A run that
 * spent nothing reads "$0.00" (a real zero); with no run ever, the amounts are absent and render
 * as a dash, never as a zero.
 */
export function runHeader(feed: RunFeed, monthLimitNow?: number): RunHeader {
  const run = feed.run;
  if (run === undefined) return { state: '' };
  // The run's spend and calls are measured against its own limits (fixed when it started). The
  // month is the current month: once the run ended, its limit is today's setting, which the owner
  // may have changed since; a running run is still held to the limit it started with.
  const monthLimit = isActive(run) ? run.limits.monthUsd : (monthLimitNow ?? run.limits.monthUsd);
  return {
    state: runStateText(run, feed.workerRunning),
    spend: runSpend(run.spentUsd, run.limits.runUsd),
    month: monthSpend(feed.monthSpent, monthLimit),
    calls: callsLine(run.modelCalls, run.limits.modelCalls),
  };
}

/** The ended runs listed under the log: the recent ones minus the run shown above, at most 5. */
export function earlierRuns(feed: RunFeed): RunRow[] {
  return feed.recent.filter((r) => r.id !== feed.run?.id).slice(0, 5);
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** "30 Nov 2026" in local time; undefined for a timestamp that does not parse. */
export function runDate(iso: string): string | undefined {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? undefined : DATE.format(date);
}

/**
 * Where the next poll starts. The worker ends a page's step in place (in progress → done), so the
 * poll goes back to the oldest step still in progress; otherwise it asks only for newer steps.
 */
export function feedCursor(steps: readonly StepRow[]): number {
  const open = steps.filter((s) => s.state === 'in_progress').map((s) => s.id);
  if (open.length > 0) return Math.min(...open) - 1;
  return steps.reduce((max, s) => Math.max(max, s.id), 0);
}

/** `next` replaces steps of the same id; the result is in id order. */
export function mergeSteps(prev: readonly StepRow[], next: readonly StepRow[]): StepRow[] {
  const byId = new Map(prev.map((s) => [s.id, s]));
  for (const s of next) byId.set(s.id, s);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/** One poll's answer merged into what the page holds: a new run replaces the old run's steps. */
export function mergeFeed(prev: RunFeed, next: RunFeed): RunFeed {
  if (next.run?.id !== prev.run?.id) return next;
  return { ...next, steps: mergeSteps(prev.steps, next.steps) };
}
