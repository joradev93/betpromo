/**
 * Gate G4 tools (S07; owner decisions D12–D14). Live commands reach real sites and are run by the
 * owner, never by an agent on its own (AGENTS.md rule 9):
 *
 *   pnpm manifest export <domain>          site_manifests row → fixtures/recon/<domain>.manifest.json
 *   pnpm manifest replay <domain> [--times 5]   live: replays the manifest, writes <domain>.replays.json
 *   pnpm manifest capture-items <domain>   live: saves new endpoint items to fixtures/recon/captured/,
 *                                          lists new HTML item pages to capture in Chrome
 *   pnpm manifest check                    offline: the S07 G7 thresholds over the records,
 *                                          writes reports/s07-acquisition.md
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Fetcher, SiteManifest } from '@betpromo/manifest';
import {
  REQUEST_GAP_MS,
  loadManifest,
  parseManifest,
  planItemFetches,
  replaySite,
  serialiseManifest,
  siteItems,
} from '@betpromo/manifest';
import { nodeFetcher } from '@betpromo/worker';
import pg from 'pg';
import { databaseUrl } from '../../db/config.ts';
import { browserFetcher } from './browser-fetch.ts';
import { corpusIds, corpusUrls, planCapture, writeEndpointItem } from './capture-items.ts';
import { check } from './check.ts';
import type { Run } from './records.ts';
import { LIVE_DOMAINS, RECON_DIR, readJson, recordPath, replaysSchema } from './records.ts';

const REPORT = fileURLToPath(new URL('../../reports/s07-acquisition.md', import.meta.url));
const CAPTURED = join(RECON_DIR, 'captured');
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function domainArg(arg: string | undefined): string {
  if (arg === undefined || !(LIVE_DOMAINS as readonly string[]).includes(arg)) {
    throw new Error(`name one of: ${LIVE_DOMAINS.join(', ')}`);
  }
  return arg;
}

function recordedManifest(domain: string): SiteManifest {
  const raw = readJson(recordPath(RECON_DIR, domain, 'manifest'));
  if (raw === undefined)
    throw new Error(`no ${domain}.manifest.json — run "pnpm manifest export ${domain}" first`);
  return parseManifest(raw);
}

async function exportManifest(domain: string): Promise<void> {
  const client = new pg.Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    const m = await loadManifest(client, domain);
    if (m === undefined)
      throw new Error(`no manifest for ${domain} in the database — run reconnaissance first`);
    writeFileSync(recordPath(RECON_DIR, domain, 'manifest'), serialiseManifest(m));
    console.log(`Wrote ${domain}.manifest.json (${m.lists.length} list(s))`);
  } finally {
    await client.end();
  }
}

/** Runs `fn` with a browser for `browser`-tier lists, launched only when the manifest has one. */
async function withBrowser<T>(m: SiteManifest, fn: (browser?: Fetcher) => Promise<T>): Promise<T> {
  if (!m.lists.some((l) => l.tier === 'browser')) return fn();
  const browser = await browserFetcher();
  try {
    return await fn(browser.fetch);
  } finally {
    await browser.close();
  }
}

async function replay(domain: string, times: number): Promise<void> {
  const m = recordedManifest(domain);
  const fetcher = nodeFetcher();
  const runs: Run[] = [];
  for (let n = 0; n < times; n += 1) {
    if (n > 0) await sleep(REQUEST_GAP_MS * 5);
    const results = await withBrowser(m, (browser) => replaySite(m, fetcher, undefined, browser));
    const complete = results.every((r) => r.complete);
    // A promotion listed by two tabs is one promotion (review I3).
    const items = siteItems(results).map((i) => ({
      key: i.key,
      ...(i.name === undefined ? {} : { name: i.name }),
      page_url: i.page_url,
    }));
    const unrendered = results.flatMap((r) => r.unrendered);
    runs.push({
      at: new Date().toISOString(),
      complete,
      ...(complete ? { count: items.length } : {}),
      items,
      unrendered,
    });
    const why = results.filter((r) => !r.complete).map((r) => ('reason' in r ? r.reason : ''));
    console.log(
      `Run ${n + 1}: ${complete ? `${items.length} promotions` : `incomplete (${why.join('; ')})`}`,
    );
  }
  writeFileSync(recordPath(RECON_DIR, domain, 'replays'), `${JSON.stringify({ runs }, null, 2)}\n`);
}

async function captureItems(domain: string): Promise<void> {
  const m = recordedManifest(domain);
  const raw = readJson(recordPath(RECON_DIR, domain, 'replays'));
  if (raw === undefined)
    throw new Error(`no ${domain}.replays.json — run "pnpm manifest replay ${domain}" first`);
  replaysSchema.parse(raw);
  const results = await withBrowser(m, (browser) =>
    replaySite(m, nodeFetcher(), undefined, browser),
  );
  const plan = planCapture(planItemFetches(results), corpusUrls());
  const fetcher = nodeFetcher();
  const taken = corpusIds();
  for (const item of plan.endpoint) {
    await sleep(REQUEST_GAP_MS);
    const res = await fetcher(item.request);
    if (res.status >= 400) {
      console.log(`Skipped ${item.page_url}: HTTP ${res.status}`);
      continue;
    }
    const id = writeEndpointItem(CAPTURED, domain, item, res.body, new Date().toISOString(), taken);
    console.log(`Saved ${id} (${item.page_url})`);
  }
  if (plan.chrome.length > 0) {
    console.log(
      `Capture these ${plan.chrome.length} page(s) in Chrome with the capture tool (pnpm capture):`,
    );
    for (const i of plan.chrome) console.log(`  ${i.page_url}`);
  }
}

async function main(): Promise<void> {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  switch (cmd) {
    case 'export':
      return exportManifest(domainArg(arg));
    case 'replay': {
      const at = rest.indexOf('--times');
      const times = at === -1 ? 5 : Number(rest[at + 1]);
      if (!Number.isInteger(times) || times < 1) throw new Error('--times needs a whole number');
      return replay(domainArg(arg), times);
    }
    case 'capture-items':
      return captureItems(domainArg(arg));
    case 'check': {
      const { misses, report } = check();
      writeFileSync(REPORT, `${report}\n`);
      for (const m of misses) console.error(`MISS ${m}`);
      if (misses.length > 0) process.exit(1);
      console.log('S07 G7 thresholds met on every live site.');
      return;
    }
    default:
      throw new Error('usage: pnpm manifest export|replay|capture-items <domain> | check');
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
