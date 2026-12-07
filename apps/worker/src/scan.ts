/**
 * One competitor's scan (S08): replay the site manifest server-side, re-read every list (the only
 * way a new promotion becomes visible), fetch every promotion's own page, and build the `Scan` the
 * S04 identity engine takes.
 *
 * - A list gives names, links and presence only; it is never parsed by the AI. Logic comes only
 *   from a promotion's own page (docs/logic-taxonomy.md rule 2.4).
 * - An item page whose cleaned text, active verticals and parser version are those of the stored
 *   result is not parsed again (D11, parseKey).
 * - A resource that fails at its tier is retried at the next tier and marked (resource health).
 * - The scan is complete only when the manifest is valid and covers the operator's verticals,
 *   every active list loaded completely and every planned item page loaded. Only a complete scan
 *   may remove anything (decision 39); an item page that failed never changes its promotion.
 * - Inactive verticals are never fetched (CLAUDE.md rule 8). A list card is left out of the scan
 *   when its own item page held only other products: the parser kept none of its promotions and
 *   reported at least one out of scope. The page is stored with an `other_products` marker, so the
 *   verdict holds while the page is unchanged (D11), failed or not reached; a page that kept none
 *   with no such report (0 or unknown) is no evidence, and its card stays.
 * - S10f: an optional `onProgress` receives typed events (no prose: the words live in the web app)
 *   and an optional `halt` is asked before each list and each item. A halt, or a `ScanHalted` the
 *   parser throws (the budget guard), ends the scan; what was read stays read, and the scan is
 *   incomplete, so it removes nothing. Without both, the scan behaves exactly as before.
 */
import type { ListedPromotion, Vertical } from '@betpromo/domain';
import type { CompetitorState, PageObservation, Scan, ScanPage } from '@betpromo/identity';
import { endpointTextHash } from '@betpromo/identity';
import type { ItemFetch, ListResource, ListResult, SiteManifest, Tier } from '@betpromo/manifest';
import {
  canonicalUrl,
  covers,
  parseManifest,
  planItemFetches,
  replayList,
} from '@betpromo/manifest';
import type { ParseReport, Parser } from '@betpromo/parser';
import type { Egress } from './egress.ts';
import type { Outcome, ResourceHealth } from './health.ts';
import { effectiveTier, nextHealth, resourceId } from './health.ts';
import { itemPage, parseKey, redirectReason } from './item-page.ts';
import type { HaltReason } from './manual/budget.ts';
import { ScanHalted } from './manual/budget.ts';
import type { Clock } from './pacer.ts';
import type { TierFetchers } from './tiers.ts';
import { DEMOTION, fetchAt } from './tiers.ts';

export interface ScanTarget {
  readonly competitor_id: string;
  readonly domain: string;
  readonly active_verticals: readonly Vertical[];
  readonly egress: Egress;
}

export interface ScanDeps {
  /** Paced (TierFetchers with a Pacer): requests are spread over time, never one burst. */
  readonly fetchers: TierFetchers;
  readonly parser: Parser;
  readonly clock: Clock;
  /** Part of the D11 key: a changed parser reads unchanged pages again (parser-version.ts). */
  readonly parserVersion: string;
  /** Progress of the scan, awaited in order (S10f §6.4). */
  readonly onProgress?: (e: ScanEvent) => void | Promise<void>;
  /** Asked before each list and each item; a reason ends the scan there (Stop, a limit). */
  readonly halt?: () => HaltReason | undefined;
  /**
   * The parse report of the page the parser just read, taken once (`parseReportBox` in
   * live-parser.ts, filled by the parser's `onReport`). Gives `item_parsed` its out-of-scope count;
   * without it the count is left out, never guessed (rule 6). `Parser` itself stays unchanged.
   */
  readonly takeReport?: () => ParseReport | undefined;
  /**
   * Read only this item page again (a "Not read" line's button, owner request 2026-12-03): the
   * lists are read as always, every other item page is left as stored, and the scan is incomplete,
   * so nothing is removed (decision 39).
   */
  readonly only?: string;
}

export type ListFailure = 'blocked' | 'geo_refused' | 'timeout' | 'layout_changed' | 'other';

/**
 * Events of one scan. `index` counts item pages from 1 in reading order, `total` is the number
 * planned. `item_parsed.kept` is the promotions the parser returned for the page; `outOfScope` the
 * promotions it left out as other products (ParseReport), absent when no report was given.
 * `list_read.inProducts` counts the list's cards of a vertical the operator runs, `unmarked` the
 * cards the site files under no single vertical (`multi`): their own page decides.
 */
export type ScanEvent =
  | { kind: 'list_read'; listId: string; count: number; inProducts: number; unmarked: number }
  | { kind: 'list_failed'; listId: string; failure: ListFailure }
  | { kind: 'item_started'; index: number; total: number; name?: string }
  | { kind: 'item_unchanged'; index: number }
  | { kind: 'item_parsed'; index: number; kept: number; outOfScope?: number }
  | {
      kind: 'item_failed';
      index: number;
      failure: 'unreadable' | 'redirected' | 'parse_failed' | 'not_sure' | 'not_listed';
      /** The page that was not read. */
      url?: string;
      /**
       * Why, in the words of the fetcher or the parser (page URL first). Worker only: stored for
       * diagnosis (manual_scan_failures), never written to a step or shown on a page.
       */
      detail?: string;
    }
  | { kind: 'halted'; reason: HaltReason };

/**
 * The plain class of a list that did not load, from its per-tier errors (`<tier>: <reason>`). A
 * refusal outranks what a later tier saw: a browser that got a block page finds no promotions, but
 * the site refused, the layout did not change.
 */
export function listFailureOf(errors: readonly string[]): ListFailure {
  const all = errors.join('\n');
  if (/\bHTTP 451\b/.test(all)) return 'geo_refused';
  if (/\bHTTP (403|429)\b/.test(all)) return 'blocked';
  if (/timeout|timed out/i.test(all)) return 'timeout';
  if (/no list at |list body is not JSON|no promotions found in the list/.test(all)) {
    return 'layout_changed';
  }
  return 'other';
}

export interface ResourceReport {
  readonly resource_id: string;
  readonly outcome: Outcome;
  /** Promotions found; only for a list that loaded completely (em-dash otherwise, rule 6). */
  readonly count?: number;
}

export interface ScanReport {
  readonly complete: boolean;
  /** Why the scan is incomplete; empty for a complete scan. */
  readonly reasons: readonly string[];
  readonly resources: readonly ResourceReport[];
  readonly items_planned: number;
  readonly items_fetched: number;
  readonly ai_calls: number;
  readonly ai_skipped: number;
  readonly browser_launches: number;
  /** Why the scan was ended before its end (S10f); the scan is then incomplete. */
  readonly halted?: HaltReason;
}

export interface ScanOutput {
  readonly scan: Scan;
  readonly report: ScanReport;
  /** The new health of every resource this scan touched (upsert with saveHealth). */
  readonly health: ResourceHealth[];
  /**
   * Health rows the valid manifest no longer has (delete with deleteHealth): the `manifest` row a
   * broken manifest left, and rows of lists a newer reconnaissance removed. Rows of lists still in
   * the manifest stay, also for an inactive vertical. Empty for a broken manifest.
   */
  readonly removed_health: readonly string[];
}

const EPOCH = '1970-01-01T00:00:00.000Z';
const noWait = (): Promise<void> => Promise.resolve();
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function scanCompetitor(
  target: ScanTarget,
  manifest: unknown,
  state: CompetitorState,
  health: readonly ResourceHealth[],
  deps: ScanDeps,
): Promise<ScanOutput> {
  const now = new Date(deps.clock.now()).toISOString();
  let m: SiteManifest;
  try {
    m = parseManifest(manifest);
  } catch (e) {
    return brokenManifest(target, manifest, health, deps, now, message(e));
  }

  const reasons: string[] = [];
  const resources: ResourceReport[] = [];
  const nextHealthOf: ResourceHealth[] = [];
  const prior = new Map(health.map((h) => [h.resource_id, h]));
  const record = (id: string, outcome: Outcome, count?: number): void => {
    resources.push({ resource_id: id, outcome, ...(count === undefined ? {} : { count }) });
    nextHealthOf.push(
      nextHealth(prior.get(id), outcome, {
        domain: target.domain,
        resource_id: id,
        manifest_learned_at: m.learned_at,
        now,
      }),
    );
  };

  const active = new Set(target.active_verticals);
  if (!covers(m, active)) {
    const missing = m.skipped
      .filter((s) => s.reason === 'inactive_vertical' && active.has(s.vertical))
      .map((s) => s.vertical);
    reasons.push(
      `the manifest does not cover ${[...new Set(missing)].join(', ')}: run reconnaissance again`,
    );
  }
  const lists = m.lists.filter((l) => l.vertical === 'multi' || active.has(l.vertical));
  if (lists.length === 0) reasons.push('the manifest has no list of an active vertical');

  const emit = async (e: ScanEvent): Promise<void> => {
    await deps.onProgress?.(e);
  };
  let halted: HaltReason | undefined;
  const stop = async (reason: HaltReason): Promise<void> => {
    halted = reason;
    reasons.push(`halted: ${reason}`);
    await emit({ kind: 'halted', reason });
  };
  /** True when the scan must end here; asks `halt` once per list or item. */
  const haltNow = async (): Promise<boolean> => {
    if (halted !== undefined) return true;
    const reason = deps.halt?.();
    if (reason !== undefined) await stop(reason);
    return halted !== undefined;
  };

  // Lists: re-read every run. Their cards are filtered after the item pages (otherProducts).
  const pages: ScanPage[] = [];
  const listCards: { at: number; listed: PageObservation[] }[] = [];
  const results: ListResult[] = [];
  // A promotion shown by two lists ("All" and a vertical tab) is one card, not two promotions.
  const seenCards = new Set<string>();
  // Item pages (canonical URL) whose promotions were all other products: the last verdict stored,
  // replaced by this scan's reading of the page.
  const otherProducts = new Set(
    state.pages
      .filter((p) => p.observations.some((o) => o.kind === 'other_products'))
      .map((p) => canonicalUrl(p.url, p.url)),
  );
  for (const list of lists) {
    if (await haltNow()) break;
    const id = resourceId(list.id, 'list');
    const tier = effectiveTier(list.tier, prior.get(id), m.learned_at);
    const read = await readList(list, tier, deps.fetchers);
    results.push(read.result);
    if (read.result.complete) {
      record(id, { ok: true, tier: read.tier, demoted: read.demoted }, read.result.count);
      const listed = listedOf(read.result, seenCards);
      listCards.push({ at: pages.length, listed });
      pages.push({
        url: list.page_url,
        kind: 'list',
        text_hash: endpointTextHash(listed),
        observations: listed,
      });
      const items = read.result.items;
      await emit({
        kind: 'list_read',
        listId: list.id,
        count: read.result.count,
        inProducts: items.filter((i) => i.vertical !== 'multi' && active.has(i.vertical)).length,
        unmarked: items.filter((i) => i.vertical === 'multi').length,
      });
    } else {
      record(id, { ok: false, error: read.errors.join('; ') });
      reasons.push(`list ${list.id} incomplete: ${read.errors.join('; ')}`);
      await emit({ kind: 'list_failed', listId: list.id, failure: listFailureOf(read.errors) });
    }
  }

  // Item pages: every promotion's own page, every run.
  const plan = planItemFetches(results, active);
  const byList = new Map<string, ItemFetch[]>();
  for (const item of plan) byList.set(item.list_id, [...(byList.get(item.list_id) ?? []), item]);
  const listPages = m.lists.map((l) => l.page_url);
  let fetched = 0;
  let aiCalls = 0;
  let aiSkipped = 0;
  let index = 0;
  for (const [listId, items] of byList) {
    if (halted !== undefined) break;
    const id = resourceId(listId, 'item');
    const errors: string[] = [];
    let usedTier: Tier | undefined;
    let demoted = false;
    for (const item of items) {
      if (await haltNow()) break;
      index += 1;
      // Reading one page again: every other page keeps what is stored (the scan is incomplete).
      if (deps.only !== undefined && item.page_url !== deps.only) continue;
      await emit({
        kind: 'item_started',
        index,
        total: plan.length,
        ...(item.name === undefined ? {} : { name: item.name }),
      });
      const tier = effectiveTier(item.tier, prior.get(id), m.learned_at);
      const res = await fetchAt(
        deps.fetchers,
        tier,
        item.request,
        (r) => {
          const p = itemPage(item.content, r.body, item.page_url);
          return p.ok ? undefined : p.reason;
        },
        // A redirect away from the promotion fails at every tier: no browser is started for it.
        (r) => redirectReason(item.request.url, r.url, listPages),
      );
      const page = res.ok ? itemPage(item.content, res.body, item.page_url) : undefined;
      if (!res.ok || page === undefined || !page.ok) {
        const detail = `${item.page_url}: ${res.ok ? 'unreadable' : res.errors.join('; ')}`;
        errors.push(detail);
        const redirected = !res.ok && res.errors.some((e) => e.includes(': redirected to '));
        await emit({
          kind: 'item_failed',
          index,
          failure: redirected ? 'redirected' : 'unreadable',
          url: item.page_url,
          detail,
        });
        continue;
      }
      if (usedTier === undefined || res.tier === 'browser') usedTier = res.tier;
      demoted ||= res.demoted;
      const key = parseKey(page.text_hash, target.active_verticals, deps.parserVersion);
      const known = state.pages.some((p) => p.url === item.page_url && p.text_hash === key);
      if (known) {
        aiSkipped += 1;
        fetched += 1;
        pages.push({ url: item.page_url, kind: 'item', text_hash: key });
        await emit({ kind: 'item_unchanged', index });
        continue;
      }
      // A report left from an earlier page is never counted for this one.
      deps.takeReport?.();
      let promotions;
      try {
        aiCalls += 1;
        promotions = await deps.parser(page.page);
      } catch (e) {
        // Stop or a limit, not a failure of this page: the scan ends, the page stays unread.
        if (e instanceof ScanHalted) {
          await stop(e.reason);
          break;
        }
        const detail = `${item.page_url}: parser failed: ${message(e)}`;
        errors.push(detail);
        await emit({
          kind: 'item_failed',
          index,
          failure: 'parse_failed',
          url: item.page_url,
          detail,
        });
        continue;
      }
      const parseReport = deps.takeReport?.();
      const outOfScope = parseReport?.outOfScope;
      // The two readings saw a promotion of the page but disagreed on what it is. Storing the page
      // without it would let an unchanged page (not parsed again, D11) hide it until a complete
      // scan removes it. So the page fails: no D11 key, read again next scan, and the scan is
      // incomplete, so nothing is removed (decision 39).
      const unsure = parseReport?.unsure ?? [];
      if (unsure.length > 0) {
        const detail = `${item.page_url}: the two readings disagreed on ${unsure.join(', ')}`;
        errors.push(detail);
        await emit({ kind: 'item_failed', index, failure: 'not_sure', url: item.page_url, detail });
        continue;
      }
      const onlyOther = promotions.length === 0 && outOfScope !== undefined && outOfScope > 0;
      const observations: PageObservation[] = onlyOther
        ? [{ kind: 'other_products', count: outOfScope }]
        : promotions.map((promotion) => ({ kind: 'parsed', promotion }));
      const itemKey = canonicalUrl(item.page_url, item.page_url);
      if (onlyOther) otherProducts.add(itemKey);
      else otherProducts.delete(itemKey);
      fetched += 1;
      pages.push({ url: item.page_url, kind: 'item', text_hash: key, observations });
      await emit({
        kind: 'item_parsed',
        index,
        kept: promotions.length,
        ...(outOfScope === undefined ? {} : { outOfScope }),
      });
    }
    if (errors.length > 0) {
      record(id, {
        ok: false,
        error: `${String(errors.length)} of ${String(items.length)} item pages failed: ${errors.join('; ')}`,
      });
      reasons.push(...errors.map((e) => `item failed: ${e}`));
    } else if ((halted === undefined && deps.only === undefined) || usedTier !== undefined) {
      // Reading one page again says nothing about a list none of whose pages was read.
      // A group ended by a halt before any page loaded says nothing about its health.
      record(id, { ok: true, tier: usedTier ?? 'ssr', demoted });
    }
  }

  // Rule 8: a card whose own page held only other products is not a promotion of the operator's.
  for (const { at, listed } of listCards) {
    const page = pages[at];
    if (page === undefined) continue;
    pages[at] = {
      ...page,
      observations: listed.filter(
        (o) =>
          o.kind !== 'listed' ||
          o.listed.url === undefined ||
          !otherProducts.has(canonicalUrl(o.listed.url, o.listed.url)),
      ),
    };
  }

  if (deps.only !== undefined) {
    // A page no longer in the lists cannot be read again: said, never silent.
    if (halted === undefined && !plan.some((i) => i.page_url === deps.only)) {
      await emit({
        kind: 'item_failed',
        index: 0,
        failure: 'not_listed',
        url: deps.only,
        detail: `${deps.only}: not in the lists any more`,
      });
    }
    reasons.push('one page read again: the other pages were not read');
  }
  const complete = reasons.length === 0;
  return {
    scan: { competitor_id: target.competitor_id, scanned_at: now, complete, pages },
    report: {
      complete,
      reasons,
      resources,
      items_planned: plan.length,
      items_fetched: fetched,
      ai_calls: aiCalls,
      ai_skipped: aiSkipped,
      browser_launches: deps.fetchers.launches,
      ...(halted === undefined ? {} : { halted }),
    },
    health: nextHealthOf,
    removed_health: removedHealth(m, health),
  };
}

function removedHealth(m: SiteManifest, health: readonly ResourceHealth[]): string[] {
  const kept = new Set(
    m.lists.flatMap((l) => [resourceId(l.id, 'list'), resourceId(l.id, 'item')]),
  );
  return health
    .map((h) => h.resource_id)
    .filter((id) => !kept.has(id))
    .sort();
}

/**
 * Reads a list at `tier`; when the response was unusable, once more at the demoted tier. A list
 * stopped by its own rule (the page limit) is not retried: a browser reads the same pages.
 */
async function readList(
  list: ListResource,
  tier: Tier,
  fetchers: TierFetchers,
): Promise<{ result: ListResult; tier: Tier; demoted: boolean; errors: string[] }> {
  const errors: string[] = [];
  let demoted = false;
  for (let t: Tier | undefined = tier; ;) {
    const result = await replayList(list, fetchers.at(t), noWait);
    if (result.complete) return { result, tier: t, demoted, errors };
    errors.push(`${t}: ${result.reason}`);
    if (result.cause === 'rule') return { result, tier: t, demoted, errors };
    const next: Tier | undefined = DEMOTION[t];
    if (next === undefined) return { result, tier: t, demoted, errors };
    t = next;
    demoted = true;
  }
}

/**
 * Card observations of a list: name, own-page link and the product the list files it under (when
 * the list names one), for items that have a name. A card already given by an earlier list of this
 * scan (same canonical page URL) is not given again.
 */
function listedOf(result: ListResult, seen: Set<string>): PageObservation[] {
  return result.items.flatMap((i): PageObservation[] => {
    const key = canonicalUrl(i.page_url, i.page_url);
    if (seen.has(key)) return [];
    seen.add(key);
    if (i.name === undefined) return [];
    const listed: ListedPromotion = {
      name: i.name,
      url: i.page_url,
      ...(i.vertical === 'multi' ? {} : { vertical: i.vertical }),
    };
    return [{ kind: 'listed', listed }];
  });
}

/** A manifest that does not validate: nothing is fetched, every known resource goes stale. */
function brokenManifest(
  target: ScanTarget,
  manifest: unknown,
  health: readonly ResourceHealth[],
  deps: ScanDeps,
  now: string,
  error: string,
): ScanOutput {
  const failed: Outcome = { ok: false, error: `manifest invalid: ${error}` };
  const learned = (manifest as { learned_at?: unknown } | null)?.learned_at;
  const known: readonly ResourceHealth[] =
    health.length > 0
      ? health
      : [
          {
            domain: target.domain,
            resource_id: 'manifest',
            state: 'working',
            manifest_learned_at:
              typeof learned === 'string' && !Number.isNaN(Date.parse(learned)) ? learned : EPOCH,
            consecutive_failures: 0,
          },
        ];
  const next = known.map((h) =>
    nextHealth(h, failed, {
      domain: target.domain,
      resource_id: h.resource_id,
      manifest_learned_at: h.manifest_learned_at,
      now,
    }),
  );
  return {
    scan: { competitor_id: target.competitor_id, scanned_at: now, complete: false, pages: [] },
    report: {
      complete: false,
      reasons: [`manifest invalid: ${error}`],
      resources: next.map((h) => ({ resource_id: h.resource_id, outcome: failed })),
      items_planned: 0,
      items_fetched: 0,
      ai_calls: 0,
      ai_skipped: 0,
      browser_launches: deps.fetchers.launches,
    },
    health: next,
    removed_health: [],
  };
}
