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
 * - Inactive verticals are never fetched (CLAUDE.md rule 8).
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
import type { Parser } from '@betpromo/parser';
import type { Egress } from './egress.ts';
import type { Outcome, ResourceHealth } from './health.ts';
import { effectiveTier, nextHealth, resourceId } from './health.ts';
import { itemPage, parseKey, redirectReason } from './item-page.ts';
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

  // Lists: re-read every run.
  const pages: ScanPage[] = [];
  const results: ListResult[] = [];
  // A promotion shown by two lists ("All" and a vertical tab) is one card, not two promotions.
  const seenCards = new Set<string>();
  for (const list of lists) {
    const id = resourceId(list.id, 'list');
    const tier = effectiveTier(list.tier, prior.get(id), m.learned_at);
    const read = await readList(list, tier, deps.fetchers);
    results.push(read.result);
    if (read.result.complete) {
      record(id, { ok: true, tier: read.tier, demoted: read.demoted }, read.result.count);
      const listed = listedOf(read.result, seenCards);
      pages.push({
        url: list.page_url,
        kind: 'list',
        text_hash: endpointTextHash(listed),
        observations: listed,
      });
    } else {
      record(id, { ok: false, error: read.errors.join('; ') });
      reasons.push(`list ${list.id} incomplete: ${read.errors.join('; ')}`);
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
  for (const [listId, items] of byList) {
    const id = resourceId(listId, 'item');
    const errors: string[] = [];
    let usedTier: Tier | undefined;
    let demoted = false;
    for (const item of items) {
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
        errors.push(`${item.page_url}: ${res.ok ? 'unreadable' : res.errors.join('; ')}`);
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
        continue;
      }
      try {
        aiCalls += 1;
        const promotions = await deps.parser(page.page);
        const observations: PageObservation[] = promotions.map((promotion) => ({
          kind: 'parsed',
          promotion,
        }));
        fetched += 1;
        pages.push({ url: item.page_url, kind: 'item', text_hash: key, observations });
      } catch (e) {
        errors.push(`${item.page_url}: parser failed: ${message(e)}`);
      }
    }
    if (errors.length > 0) {
      record(id, {
        ok: false,
        error: `${String(errors.length)} of ${String(items.length)} item pages failed: ${errors.join('; ')}`,
      });
      reasons.push(...errors.map((e) => `item failed: ${e}`));
    } else {
      record(id, { ok: true, tier: usedTier ?? 'ssr', demoted });
    }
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
 * Card observations of a list: name and own-page link only, for items that have a name. A card
 * already given by an earlier list of this scan (same canonical page URL) is not given again.
 */
function listedOf(result: ListResult, seen: Set<string>): PageObservation[] {
  return result.items.flatMap((i): PageObservation[] => {
    const key = canonicalUrl(i.page_url, i.page_url);
    if (seen.has(key)) return [];
    seen.add(key);
    if (i.name === undefined) return [];
    const listed: ListedPromotion = { name: i.name, url: i.page_url };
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
