/**
 * From recorded visits to a site manifest (S07). Pure: the browser side only collects the
 * observations. A manifest is returned only when its own rules re-read the recorded list to at
 * least one promotion; otherwise a named failure (never an empty manifest, never a zero count).
 */
import type { Vertical } from '@betpromo/domain';
import { VERTICALS } from '@betpromo/domain';
import type { ItemSource, ListResource, Paging, SiteManifest } from '@betpromo/manifest';
import {
  canonicalUrl,
  extractItemsReport,
  labelText,
  pageRequest,
  parseManifest,
  verticalOf,
} from '@betpromo/manifest';
import { deriveTemplate } from './derive.ts';
import type { ListEndpoint } from './endpoint.ts';
import { findListEndpoint, scalarPaths } from './endpoint.ts';
import { identifies } from './identify.ts';
import { classifyItem } from './item.ts';
import { deriveSelector, itemLinkGroup } from './links.ts';
import type { FailureReason, LogEvent } from './log.ts';
import { logLine } from './log.ts';
import type { Observation } from './observation.ts';
import { detectPaging, sameEndpoint } from './paging.ts';
import { detectPatterns } from './patterns.ts';
import { scopeTabs } from './scope.ts';

export interface AssembleInput {
  readonly domain: string;
  readonly now: string;
  readonly active: ReadonlySet<Vertical>;
  /** The visit to the pasted promotions page (D1). */
  readonly start: Observation;
  /** One visit per tab that was opened (only tabs of active verticals are opened, D7). */
  readonly tabs?: readonly { readonly label: string; readonly observation: Observation }[];
}

export type AssembleResult =
  | { readonly ok: true; readonly manifest: SiteManifest }
  | { readonly ok: false; readonly reason: FailureReason; readonly log: string[] };

type Built =
  | { ok: true; list: ListResource; no_own_page: SiteManifest['no_own_page']; events: LogEvent[] }
  | { ok: false; reason: FailureReason; events: LogEvent[] };

/** How an entry without a key is named in `no_own_page`. */
export const NO_KEY = '(no key)';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const valueAtPath = (obj: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((cur, k) => (isRecord(cur) ? cur[k] : undefined), obj);

function uniqueUrls(urls: readonly string[], base: string): string[] {
  const seen = new Map<string, string>();
  for (const u of urls) {
    try {
      const c = canonicalUrl(u, base);
      if (!seen.has(c)) seen.set(c, u);
    } catch {
      /* not an http(s) URL */
    }
  }
  return [...seen.values()];
}

function nameField(items: readonly Record<string, unknown>[]): string | undefined {
  const first = items[0];
  if (first === undefined) return undefined;
  return scalarPaths(first).find((p) => /^(title|name)$/i.test(p) && typeof first[p] === 'string');
}

function verticalField(items: readonly Record<string, unknown>[]): string | undefined {
  const first = items[0];
  if (first === undefined) return undefined;
  return scalarPaths(first).find((p) => {
    const named = items.filter((i) => {
      const v = valueAtPath(i, p);
      return typeof v === 'string' && verticalOf(v) !== undefined;
    });
    return named.length * 2 >= items.length;
  });
}

function endpointItems(ep: ListEndpoint): Record<string, unknown>[] {
  const json =
    ep.entry.replay === undefined ? undefined : (JSON.parse(ep.entry.replay.body) as unknown);
  const list = valueAtPath(json, ep.list_at);
  return Array.isArray(list) ? list.filter(isRecord) : [];
}

function buildList(obs: Observation, vertical: Vertical, id: string): Built {
  const events: LogEvent[] = [];
  const group = itemLinkGroup(obs);
  const opened = uniqueUrls(
    obs.opened.map((o) => o.url),
    obs.final_url,
  );
  const linked = uniqueUrls(group?.links.map((l) => l.href) ?? [], obs.final_url);
  // Cards without links were clicked: what they opened identifies them (C2). Another link
  // group on the page (a hidden menu, betting outcomes) is not mixed in.
  const identifiers = opened.length >= 2 ? opened : linked;
  if (obs.opened.length > 0) events.push({ kind: 'clicked', count: obs.opened.length });
  if (identifiers.length < 2) {
    return {
      ok: false,
      reason: obs.signals.login_form ? 'login_required' : 'no_promotions_found',
      events,
    };
  }

  let tier: ListResource['tier'];
  let request: ListResource['request'];
  let items: ItemSource;
  let pageTemplate: string;
  let paging: Paging | undefined;
  let bodies: string[];
  let valuesFor: (url: string) => Record<string, unknown> | undefined;

  // The link group is the cards only when the cards were not clicked open (C2).
  const groupIsCards = opened.length < 2;
  const selector =
    group === undefined || !groupIsCards || obs.raw.status >= 400
      ? undefined
      : deriveSelector(group, obs.raw.body, obs.final_url);
  if (selector !== undefined) {
    tier = 'ssr';
    request = { method: 'GET', url: obs.final_url };
    items = { kind: 'html_links', selector };
    pageTemplate = '{href}';
    bodies = [obs.raw.body];
    valuesFor = (url) => ({ href: url });
  } else if (findListEndpoint(obs.network, identifiers) === undefined) {
    // Neither the raw page nor a data feed carries the cards: only a browser can read the list
    // (the last tier of the cascade). Its rule runs on the page as the browser built it.
    const rendered =
      group === undefined || !groupIsCards || obs.rendered === undefined
        ? undefined
        : deriveSelector(group, obs.rendered, obs.final_url);
    if (rendered === undefined) return { ok: false, reason: 'no_item_links', events };
    tier = 'browser';
    request = { method: 'GET', url: obs.final_url };
    items = { kind: 'html_links', selector: rendered };
    pageTemplate = '{href}';
    bodies = [obs.rendered ?? ''];
    valuesFor = (url) => ({ href: url });
  } else {
    const ep = findListEndpoint(obs.network, identifiers);
    if (ep === undefined) return { ok: false, reason: 'no_item_links', events };
    const template = deriveTemplate(ep.matches);
    if (template === undefined) return { ok: false, reason: 'no_item_links', events };
    const entries = endpointItems(ep);
    const name_at = nameField(entries);
    const vertical_at = verticalField(entries);
    const pages = sameEndpoint(obs.network, ep.entry).filter(
      (e) => e.replay !== undefined && e.replay.status < 400,
    );
    paging = detectPaging(pages);
    tier = 'endpoint';
    request =
      paging === undefined ? ep.entry.request : pageRequest(ep.entry.request, paging, paging.first);
    items = {
      kind: 'json',
      list_at: ep.list_at,
      key_at: ep.key_at,
      ...(name_at === undefined ? {} : { name_at }),
      ...(vertical_at === undefined ? {} : { vertical_at }),
    };
    pageTemplate = template;
    bodies = pages.map((e) => e.replay?.body ?? e.body);
    // Any page of a promotion (a visit may carry another slug than the card opened) maps to the
    // list entry its key identifies.
    valuesFor = (url) => entries.find((e) => identifies(valueAtPath(e, ep.key_at), url));
  }

  const fetch = classifyItem(obs.item_visits, pageTemplate, valuesFor);
  const draft = {
    page_url: obs.final_url,
    vertical,
    items,
    item: { page_url: pageTemplate, fetch },
  };
  const found = new Map<string, true>();
  const no_own_page: SiteManifest['no_own_page'] = [];
  for (const body of bodies) {
    const report = extractItemsReport(draft, body);
    for (const i of report.items) found.set(canonicalUrl(i.page_url, obs.final_url), true);
    // Only a listed promotion with no page address has "no own page"; one whose page is on
    // another site or cannot be fetched is not recorded here, so the G4 check sees it (I9).
    for (const u of report.unrendered.filter((x) => x.reason === 'no page URL')) {
      no_own_page.push({
        key: u.key === '' ? NO_KEY : u.key,
        ...(u.name === undefined ? {} : { name: u.name }),
        reason: u.reason,
      });
    }
  }
  if (found.size === 0) return { ok: false, reason: 'no_promotions_found', events };

  events.push({ kind: 'list_source', tier });
  if (bodies.length > 1) events.push({ kind: 'pages', count: bodies.length });
  events.push({ kind: 'found', count: found.size });
  events.push({ kind: 'item_source', tier: fetch.tier });
  if (no_own_page.length > 0) events.push({ kind: 'no_own_page', count: no_own_page.length });

  const list: ListResource = {
    id,
    page_url: obs.final_url,
    vertical,
    tier,
    request,
    ...(paging === undefined ? {} : { paging }),
    items,
    item: { page_url: pageTemplate, fetch },
    observed_count: found.size,
    patterns: detectPatterns(obs, tier, paging !== undefined),
  };
  return { ok: true, list, no_own_page, events };
}

const requestKey = (l: ListResource): string =>
  `${l.request.method} ${l.request.url} ${l.request.body ?? ''}`;

const slug = (label: string): string =>
  label
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'tab';

export function assembleManifest(input: AssembleInput): AssembleResult {
  const events: LogEvent[] = [{ kind: 'opened', url: input.start.start_url }];
  let targets: { id: string; label: string; vertical: Vertical; observation: Observation }[];
  const skipped: SiteManifest['skipped'] = [];

  if (input.tabs !== undefined && input.tabs.length > 0) {
    const scope = scopeTabs(
      input.tabs.map((t) => ({ label: t.label })),
      input.active,
    );
    skipped.push(...scope.skipped);
    events.push({ kind: 'tabs', labels: input.tabs.map((t) => t.label) });
    for (const s of skipped) events.push({ kind: 'skipped', label: s.label, vertical: s.vertical });
    targets = scope.read.flatMap((r) => {
      const tab = input.tabs?.find((t) => t.label === r.label);
      return tab === undefined
        ? []
        : [
            {
              id: slug(r.label),
              label: r.label,
              vertical: r.vertical,
              observation: tab.observation,
            },
          ];
    });
  } else {
    targets = [{ id: 'all', label: 'all', vertical: 'multi', observation: input.start }];
  }

  const lists: ListResource[] = [];
  const noOwnPage: SiteManifest['no_own_page'] = [];
  const failures: FailureReason[] = [];
  const take = (built: Built): void => {
    events.push(...built.events);
    if (!built.ok) {
      failures.push(built.reason);
      return;
    }
    if (lists.some((l) => requestKey(l) === requestKey(built.list))) return;
    lists.push(built.list);
    noOwnPage.push(...built.no_own_page);
  };
  for (const t of targets) {
    const built = buildList(t.observation, t.vertical, t.id);
    if (!built.ok && t.id !== 'all') {
      // A tab that could not be read is named, never dropped in silence (decision 13).
      events.push(...built.events, { kind: 'tab_failed', label: t.label, reason: built.reason });
      skipped.push({ label: t.label, vertical: t.vertical, reason: 'unreadable' });
      failures.push(built.reason);
      continue;
    }
    take(built);
  }
  // No tab gave a list: the page as first seen is read instead (C4).
  if (lists.length === 0 && targets.some((t) => t.id !== 'all'))
    take(buildList(input.start, 'multi', 'all'));

  if (lists.length === 0) {
    const reason: FailureReason = input.start.signals.login_form
      ? 'login_required'
      : failures.includes('no_item_links')
        ? 'no_item_links'
        : 'no_promotions_found';
    events.push({ kind: 'failed', reason });
    return { ok: false, reason, log: events.map(logLine) };
  }

  const manifest = parseManifest({
    version: 1,
    domain: input.domain,
    learned_at: input.now,
    lists,
    scope: VERTICALS.filter((v) => input.active.has(v)),
    skipped,
    no_own_page: noOwnPage,
    log: events.map(logLine),
  });
  return { ok: true, manifest };
}

/** Text of a label for display (re-exported for the browser side). */
export { labelText };
