/**
 * Service worker: runs one reconnaissance when the app asks (decision 12; owner decisions D1–D7)
 * and posts the manifest to the app (D8). It opens the competitor's page in a background tab,
 * records the network (D2), clicks cards that have no link (D4), opens only the tabs of the
 * operator's verticals (D7), visits up to two promotions' own pages, repeats candidate requests
 * with no cookies (D3), and hands everything to the pure analysis in recon/.
 */
import { activeVerticals } from '@betpromo/domain';
import type { Product } from '@betpromo/domain';
import { bareHost, inDomain, labelText } from '@betpromo/manifest';
import type { Collected, ContentCommand } from './content.ts';
import type { AppMessage, ExtensionReply, RunState } from './messages.ts';
import { parseAppMessage } from './messages.ts';
import { NetworkRecorder } from './observe.ts';
import { assembleManifest } from './recon/assemble.ts';
import { replayCandidates } from './recon/endpoint.ts';
import type { ItemVisit, NetworkEntry, Observation } from './recon/observation.ts';
import { itemLinkGroup } from './recon/links.ts';
import { scopeTabs } from './recon/scope.ts';

const GAP_MS = 1000;
const MAX_REPLAYS = 12;
const MAX_CARD_CLICKS = 3;
const MAX_ITEM_VISITS = 2;
const ITEM_REPLAYS = 3;
/** A reconnaissance that takes longer than this is stopped and named (G4 run 3). */
const RUN_LIMIT_MS = 4 * 60_000;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function setRun(runId: string, state: RunState): Promise<void> {
  await chrome.storage.session.set({ [`run:${runId}`]: state });
}

async function getRun(runId: string): Promise<RunState | undefined> {
  const got = await chrome.storage.session.get(`run:${runId}`);
  return got[`run:${runId}`] as RunState | undefined;
}

async function waitForLoad(tabId: number, maxMs = 20_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < maxMs) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete') return;
    await sleep(250);
  }
}

async function inject(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
}

async function ask<T>(tabId: number, command: ContentCommand): Promise<T> {
  return (await chrome.tabs.sendMessage(tabId, command)) as T;
}

/** A request repeated with no cookies (D3). */
async function plain(
  method: 'GET' | 'POST',
  url: string,
  body?: string,
  contentType?: string,
): Promise<{ status: number; body: string }> {
  try {
    const res = await fetch(url, {
      method,
      credentials: 'omit',
      ...(body === undefined ? {} : { body }),
      ...(contentType === undefined ? {} : { headers: { 'content-type': contentType } }),
    });
    return { status: res.status, body: await res.text() };
  } catch (e) {
    return { status: 0, body: e instanceof Error ? e.message : '' };
  }
}

const looksJson = (e: NetworkEntry): boolean =>
  e.mime.includes('json') || /^\s*[[{]/.test(e.body.slice(0, 20));

/**
 * Repeats recorded requests with no cookies (D3), each request once per reconnaissance, and only
 * the ones worth it (review I1): list candidates whose body already identifies the cards, and on
 * an item page the responses that carry its text. Lists and item pages have separate budgets.
 */
class Replayer {
  private readonly cache = new Map<string, { status: number; body: string }>();
  private listLeft = MAX_REPLAYS;

  private async replay(e: NetworkEntry): Promise<NetworkEntry> {
    const key = `${e.request.method} ${e.request.url} ${e.request.body ?? ''}`;
    let got = this.cache.get(key);
    if (got === undefined) {
      await sleep(GAP_MS);
      got = await plain(e.request.method, e.request.url, e.request.body, e.request.content_type);
      this.cache.set(key, got);
    }
    return { ...e, replay: got };
  }

  async lists(
    entries: readonly NetworkEntry[],
    identifiers: readonly string[],
  ): Promise<NetworkEntry[]> {
    const wanted = new Set(replayCandidates(entries, identifiers));
    const out: NetworkEntry[] = [];
    for (const e of entries) {
      if (wanted.has(e) && this.listLeft > 0) {
        this.listLeft -= 1;
        out.push(await this.replay(e));
      } else out.push(e);
    }
    return out;
  }

  async item(entries: readonly NetworkEntry[], lines: readonly string[]): Promise<NetworkEntry[]> {
    const proof = lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length >= 12);
    let left = ITEM_REPLAYS;
    const out: NetworkEntry[] = [];
    for (const e of entries) {
      const carries =
        looksJson(e) &&
        e.status < 400 &&
        proof.some((l) => labelText(e.body).includes(l.slice(0, 40)));
      if (carries && left > 0) {
        left -= 1;
        out.push(await this.replay(e));
      } else out.push(e);
    }
    return out;
  }
}

async function navigate(tabId: number, url: string, rec: NetworkRecorder): Promise<void> {
  await chrome.tabs.update(tabId, { url });
  await waitForLoad(tabId);
  await rec.settle();
}

/** The pages that identify the cards: what clicked cards opened, else the card links. */
function cardUrls(obs: Observation): string[] {
  const opened = obs.opened.map((o) => o.url);
  return opened.length >= 2 ? opened : (itemLinkGroup(obs)?.links.map((l) => l.href) ?? []);
}

async function observe(
  tabId: number,
  rec: NetworkRecorder,
  startUrl: string,
  collected: Collected,
  opened: Observation['opened'],
  replayer: Replayer,
): Promise<Observation> {
  const tab = await chrome.tabs.get(tabId);
  const finalUrl = tab.url ?? startUrl;
  await sleep(GAP_MS);
  const draft: Observation = {
    start_url: startUrl,
    final_url: finalUrl,
    raw: await plain('GET', finalUrl),
    ...(collected.rendered === '' ? {} : { rendered: collected.rendered }),
    dom_links: collected.dom_links,
    tabs: collected.tabs,
    network: rec.all(),
    opened,
    item_visits: [],
    signals: collected.signals,
  };
  return { ...draft, network: await replayer.lists(draft.network, cardUrls(draft)) };
}

/** Clicks up to three cards without links and records where each one leads (D4). */
async function clickCards(
  tabId: number,
  rec: NetworkRecorder,
  startUrl: string,
  count: number,
): Promise<{ from_card: number; url: string }[]> {
  const opened: { from_card: number; url: string }[] = [];
  for (let n = 0; n < Math.min(count, MAX_CARD_CLICKS); n += 1) {
    const before = new Set(await ask<string[]>(tabId, { cmd: 'iframes' }));
    let newTab: chrome.tabs.Tab | undefined;
    const onCreated = (t: chrome.tabs.Tab): void => {
      if (t.openerTabId === tabId) newTab = t;
    };
    chrome.tabs.onCreated.addListener(onCreated);
    await ask(tabId, { cmd: 'click_card', n });
    await rec.settle(1200, 6000);
    chrome.tabs.onCreated.removeListener(onCreated);
    const now = await chrome.tabs.get(tabId);
    if (newTab?.id !== undefined) {
      const t = await chrome.tabs.get(newTab.id);
      const url = t.pendingUrl ?? t.url;
      if (url !== undefined) opened.push({ from_card: n, url });
      await chrome.tabs.remove(newTab.id);
    } else if (now.url !== undefined && now.url !== startUrl) {
      opened.push({ from_card: n, url: now.url });
      await navigate(tabId, startUrl, rec);
      await inject(tabId);
      await ask<Collected>(tabId, { cmd: 'collect' });
    } else {
      const after = await ask<string[]>(tabId, { cmd: 'iframes' });
      const domain = bareHost(new URL(startUrl).hostname);
      // An iframe of another site (an ad, a chat widget) is not where the card leads.
      const fresh = after.find((src) => !before.has(src) && inDomain(src, domain));
      if (fresh !== undefined) opened.push({ from_card: n, url: fresh });
    }
  }
  return opened;
}

async function visitItems(
  tabId: number,
  rec: NetworkRecorder,
  urls: readonly string[],
  replayer: Replayer,
): Promise<ItemVisit[]> {
  const visits: ItemVisit[] = [];
  for (const pageUrl of urls.slice(0, MAX_ITEM_VISITS)) {
    const mark = rec.mark();
    await navigate(tabId, pageUrl, rec);
    await inject(tabId);
    // The promotion's text may live in a frame of the same site: then the frame page is read.
    const frame = await ask<string | null>(tabId, {
      cmd: 'main_frame',
      domain: bareHost(new URL(pageUrl).hostname),
    });
    const url = frame ?? pageUrl;
    if (frame !== null) {
      await navigate(tabId, frame, rec);
      await inject(tabId);
    }
    const lines = await ask<string[]>(tabId, { cmd: 'text_lines' });
    await sleep(GAP_MS);
    visits.push({
      url,
      raw: await plain('GET', url),
      text_lines: lines,
      network: await replayer.item(rec.since(mark).filter(looksJson), lines),
    });
  }
  return visits;
}

/** Session rule 1: the extension's own requests (the no-cookie repeats) carry no Origin header. */
const NO_ORIGIN_RULE = 1;

/**
 * The no-cookie repeat must look like the nightly server fetch, which sends no Origin header
 * (G4: adjarabet's feed answers 400 to the extension's Origin and 200 without one). Requests to
 * the app keep their Origin: the app checks it.
 */
async function dropOriginExcept(appHost: string): Promise<void> {
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [NO_ORIGIN_RULE],
    addRules: [
      {
        id: NO_ORIGIN_RULE,
        priority: 1,
        action: {
          type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
          requestHeaders: [
            { header: 'origin', operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE },
          ],
        },
        condition: {
          initiatorDomains: [chrome.runtime.id],
          excludedRequestDomains: [appHost],
          resourceTypes: [chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST],
        },
      },
    ],
  });
}

async function runRecon(
  runId: string,
  m: Extract<AppMessage, { type: 'recon' }>,
  appOrigin: string,
): Promise<void> {
  const log = [`Reading ${bareHost(new URL(m.url).hostname)}`];
  await setRun(runId, { state: 'running', log });
  // Each step is written to the run state as it starts, so a stopped run shows where (G4 run 3).
  let step = 'starting';
  const progress = async (line: string): Promise<void> => {
    step = line;
    log.push(line);
    await setRun(runId, { state: 'running', log });
  };
  // MV3 may stop an idle service worker; a light call every 20 s keeps it alive during a run.
  const keepAlive = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000);
  const deadline = setTimeout(() => {
    void setRun(runId, { state: 'failed', log, reason: `timed out while: ${step}` });
  }, RUN_LIMIT_MS);
  const active = activeVerticals(m.products as Product[]);
  const created = await chrome.tabs.create({ url: 'about:blank', active: false });
  const tabId = created.id;
  if (tabId === undefined) {
    await setRun(runId, { state: 'failed', log, reason: 'no_tab' });
    return;
  }
  const rec = new NetworkRecorder(tabId);
  const replayer = new Replayer();
  try {
    await dropOriginExcept(new URL(appOrigin).hostname);
    await progress('Opening the page in a background tab');
    await rec.start();
    let startUrl = m.url;
    await navigate(tabId, startUrl, rec);
    await progress('Looking at the page');
    await inject(tabId);
    let collected = await ask<Collected>(tabId, { cmd: 'collect' });

    // D1: the pasted page shows no promotions → follow one "promotions" link, one level deep.
    if (
      collected.dom_links.length < 2 &&
      collected.cards < 2 &&
      collected.promo_link !== undefined
    ) {
      startUrl = collected.promo_link;
      await navigate(tabId, startUrl, rec);
      await inject(tabId);
      collected = await ask<Collected>(tabId, { cmd: 'collect' });
    }

    // Paginated lists load more when scrolled to the end.
    await progress('Scrolling to the end of the list');
    await ask(tabId, { cmd: 'scroll' });
    await rec.settle(1200, 6000);
    collected = await ask<Collected>(tabId, { cmd: 'collect' });

    await progress(
      `Found ${collected.dom_links.length} links and ${collected.cards} cards without links`,
    );
    if (collected.cards >= 2) await progress('Clicking up to 3 cards to see where they lead');
    const opened =
      collected.cards >= 2 ? await clickCards(tabId, rec, startUrl, collected.cards) : [];
    const domain = bareHost(new URL(startUrl).hostname);

    // Tabs: only those of the operator's verticals are opened (D7).
    const tabObservations: { label: string; observation: Observation }[] = [];
    if (collected.tabs.length >= 2) {
      for (const t of scopeTabs(collected.tabs, active).read) {
        await progress(`Opening the ${t.label} tab`);
        await ask(tabId, { cmd: 'click_tab', label: t.label });
        await rec.settle(1200, 8000);
        const now = await chrome.tabs.get(tabId);
        if (now.url === undefined || new URL(now.url).pathname !== new URL(startUrl).pathname) {
          // The click left the list (review C4): this tab is named as unreadable, and the list
          // page is opened again for the next one.
          await navigate(tabId, startUrl, rec);
          await inject(tabId);
          await ask<Collected>(tabId, { cmd: 'collect' });
          tabObservations.push({ label: t.label, observation: emptyObservation(startUrl) });
          continue;
        }
        const c = await ask<Collected>(tabId, { cmd: 'collect' });
        tabObservations.push({
          label: t.label,
          observation: await observe(tabId, rec, startUrl, c, [], replayer),
        });
      }
    }

    await progress('Repeating the data requests without cookies');
    const start = await observe(tabId, rec, startUrl, collected, opened, replayer);
    // The promotions' own pages to learn from: cards that opened a page, else the card links.
    const itemUrls = [...new Set(cardUrls(start))].filter((u) => u !== startUrl);
    await progress(`Opening ${Math.min(itemUrls.length, MAX_ITEM_VISITS)} promotion pages`);
    const visits = await visitItems(tabId, rec, itemUrls, replayer);
    await progress('Working out the rules');
    const startWithVisits: Observation = { ...start, item_visits: visits };
    const result = assembleManifest({
      domain,
      now: new Date().toISOString(),
      active,
      start: startWithVisits,
      ...(tabObservations.length > 0
        ? {
            tabs: tabObservations.map((t) => ({
              ...t,
              observation: { ...t.observation, item_visits: visits },
            })),
          }
        : {}),
    });
    if (!result.ok) {
      await setRun(runId, { state: 'failed', log: result.log, reason: result.reason });
      return;
    }
    const posted = await fetch(`${appOrigin}/api/extension/manifest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(result.manifest),
    });
    if (posted.status !== 201) {
      await setRun(runId, {
        state: 'failed',
        log: result.manifest.log,
        reason: `app refused the manifest (${posted.status})`,
      });
      return;
    }
    await setRun(runId, {
      state: 'done',
      log: result.manifest.log,
      domain: result.manifest.domain,
    });
  } catch (e) {
    await setRun(runId, {
      state: 'failed',
      log,
      reason: e instanceof Error ? e.message : 'reconnaissance stopped',
    });
  } finally {
    clearInterval(keepAlive);
    clearTimeout(deadline);
    await rec.stop();
    await chrome.tabs.remove(tabId).catch(() => undefined);
  }
}

function emptyObservation(url: string): Observation {
  return {
    start_url: url,
    final_url: url,
    raw: { status: 0, body: '' },
    dom_links: [],
    tabs: [],
    network: [],
    opened: [],
    item_visits: [],
    signals: { login_form: false, load_more: false, modal: false, drawer: false },
  };
}

chrome.runtime.onMessageExternal.addListener(
  (raw: unknown, sender, sendResponse: (r: ExtensionReply) => void) => {
    const m = parseAppMessage(raw);
    if (m === undefined) {
      sendResponse({ type: 'error', reason: 'unknown message' });
      return false;
    }
    if (m.type === 'ping') {
      sendResponse({ type: 'pong', version: chrome.runtime.getManifest().version });
      return false;
    }
    if (m.type === 'reload') {
      sendResponse({ type: 'reloading' });
      setTimeout(() => chrome.runtime.reload(), 100);
      return false;
    }
    if (m.type === 'recon') {
      // The manifest goes back to the page that asked, never to an origin named in the message
      // (review I6). externally_connectable already limits which pages can ask.
      const from =
        sender.origin ?? (sender.url === undefined ? undefined : new URL(sender.url).origin);
      if (from === undefined || from !== new URL(m.app_origin).origin) {
        sendResponse({ type: 'error', reason: 'app origin does not match the sender' });
        return false;
      }
      const runId = crypto.randomUUID();
      sendResponse({ type: 'recon_started', run_id: runId });
      void runRecon(runId, m, from);
      return false;
    }
    void getRun(m.run_id).then((s) =>
      sendResponse(
        s === undefined ? { type: 'error', reason: 'unknown run' } : { type: 'recon_status', ...s },
      ),
    );
    return true;
  },
);
