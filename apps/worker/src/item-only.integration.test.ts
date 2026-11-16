/**
 * Phase S07, "Tests owed": for a fixture list page, the manifest yields an item-page resource per
 * listed promotion, and logic is read from those item pages only (docs/logic-taxonomy.md rule
 * 2.4). The parser is not run (S03 is blocked); its recorded output for each item fixture stands
 * in for it, looked up by the item page's URL.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ListResource } from '@betpromo/manifest';
import { canonicalUrl, planItemFetches, replayList } from '@betpromo/manifest';
import { afterEach, describe, expect, it } from 'vitest';
import { startFixtureServer } from '../../../tests/support/fixture-server.ts';
import { nodeFetcher } from './fetch-resource.ts';

const FIXTURES = fileURLToPath(new URL('../../../fixtures/', import.meta.url));
const RECORDINGS = join(FIXTURES, 'parser-runs/agent/full');
const readJson = (path: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;

const LIST_URL = 'https://totogaming.am/hy/promotions/all';

/** Item fixtures of totogaming.am: canonical URL → fixture id, page.html and recorded promotions. */
function itemCorpus(): Map<string, { id: string; html: string; promotions: unknown[] }> {
  const out = new Map<string, { id: string; html: string; promotions: unknown[] }>();
  for (const id of readdirSync(FIXTURES).filter((d) =>
    /^totogaming\.am-\d{4}-\d{2}-\d{2}-\d+$/.test(d),
  )) {
    const expected = readJson(join(FIXTURES, id, 'expected.json'));
    if (expected['page'] !== 'item') continue;
    const url = readJson(join(FIXTURES, id, 'meta.json'))['url'] as string;
    const rec = readJson(join(RECORDINGS, `${id}.json`));
    out.set(canonicalUrl(url, LIST_URL), {
      id,
      html: readFileSync(join(FIXTURES, id, 'page.html'), 'utf8'),
      promotions: rec['promotions'] as unknown[],
    });
  }
  return out;
}

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

describe('list finds, item page tells (rule 2.4)', () => {
  it('plans one item fetch per listed promotion and takes logic only from item recordings', async () => {
    const listBody = readFileSync(join(FIXTURES, 'totogaming.am-2026-11-14/response.json'), 'utf8');
    const listed = (JSON.parse(listBody) as { Data: { Url: string }[] }).Data;
    const corpus = itemCorpus();

    const site = await startFixtureServer((req) => {
      if (req.method === 'POST' && req.path === '/NewsPromo/GetData')
        return { type: 'application/json', body: listBody };
      // The local copy answers by the page's canonical address on the real site.
      const hit = corpus.get(canonicalUrl(`https://totogaming.am${req.path}`, LIST_URL));
      return hit === undefined ? undefined : { type: 'text/html', body: hit.html };
    });
    close = site.close;

    const list: ListResource = {
      id: 'all',
      page_url: LIST_URL,
      vertical: 'multi',
      tier: 'endpoint',
      request: { method: 'POST', url: `${site.origin}/NewsPromo/GetData`, body: 'Page=1' },
      items: { kind: 'json', list_at: 'Data', key_at: 'Url' },
      item: {
        page_url: '{Url}',
        fetch: { tier: 'ssr', request: { method: 'GET', url: '{Url}' }, content: { kind: 'html' } },
      },
      observed_count: listed.length,
      patterns: [],
    };
    const fetcher = nodeFetcher({ allowLocal: true });
    const result = await replayList(list, fetcher, () => Promise.resolve());
    const plan = planItemFetches([result]);

    // One item-page resource per listed promotion (item-page coverage, G7 100%).
    expect(plan.map((p) => canonicalUrl(p.page_url, LIST_URL))).toEqual([
      ...new Set(listed.map((l) => canonicalUrl(l.Url, LIST_URL))),
    ]);
    // The list side carries finding data only: no logic, amounts or terms.
    for (const item of result.items) {
      expect(Object.keys(item).sort()).toEqual(['fetch', 'key', 'page_url', 'vertical']);
    }

    // Each planned item page is fetched (from the local copy) and its logic taken from its recording.
    const components: unknown[] = [];
    const notInCorpus: string[] = [];
    for (const p of plan) {
      const local = new URL(p.request.url);
      const answer = await fetcher({
        ...p.request,
        url: `${site.origin}${local.pathname}${local.search}`,
      });
      const entry = corpus.get(canonicalUrl(p.page_url, LIST_URL));
      if (entry === undefined) {
        expect(answer.status).toBe(404);
        notInCorpus.push(p.page_url);
        continue;
      }
      expect(answer.body).toBe(entry.html);
      for (const promo of entry.promotions as { components?: unknown[] }[]) {
        components.push(...(promo.components ?? []));
      }
    }
    expect(notInCorpus.length).toBeGreaterThan(0);
    expect(notInCorpus.length).toBeLessThan(plan.length);
    expect(components.length).toBeGreaterThan(0);
  });
});
