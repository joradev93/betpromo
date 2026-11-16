import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ItemFetch } from '@betpromo/manifest';
import { canonicalUrl } from '@betpromo/manifest';
import { describe, expect, it } from 'vitest';
import { corpusUrls, planCapture, writeEndpointItem } from './capture-items.ts';

const item = (key: string, url: string, kind: 'html' | 'json'): ItemFetch => ({
  list_id: 'all',
  key,
  page_url: url,
  tier: kind === 'json' ? 'endpoint' : 'ssr',
  request: { method: 'GET', url: kind === 'json' ? `https://cms.x.am/promotions/${key}` : url },
  content: kind === 'json' ? { kind: 'json', fields: ['data.content'] } : { kind: 'html' },
});

describe('capture-items (owner decision D14)', () => {
  it('knows the item pages already in the corpus (from meta.json urls)', () => {
    const urls = corpusUrls();
    const c = (u: string): string => canonicalUrl(u, u);
    expect(urls.has(c('https://totogaming.am/hy/sections/promotion/cashbacksport'))).toBe(true);
    expect(urls.has(c('https://www.daznbet.fr/multiboost'))).toBe(true);
  });

  it('plans endpoint items to save and html items to capture in Chrome, skipping the corpus', () => {
    const plan = planCapture(
      [
        item('1', 'https://www.vbet.am/hy/promotions/all/1', 'json'),
        item('2', 'https://daznbet.fr/multiboost', 'html'),
        item('3', 'https://daznbet.fr/new-offer', 'html'),
      ],
      new Set(['https://daznbet.fr/multiboost']),
    );
    expect(plan.endpoint.map((i) => i.key)).toEqual(['1']);
    expect(plan.chrome.map((i) => i.page_url)).toEqual(['https://daznbet.fr/new-offer']);
  });

  it('saves an endpoint item as an endpoint fixture without ground truth, outside the corpus', () => {
    const dir = mkdtempSync(join(tmpdir(), 'betpromo-capture-'));
    const id = writeEndpointItem(
      dir,
      'vbet.am',
      item('7', 'https://www.vbet.am/hy/promotions/all/7', 'json'),
      '{"data":{}}',
      '2026-11-17T10:00:00.000Z',
      new Set(),
    );
    expect(id).toBe('vbet.am-2026-11-17');
    expect(readdirSync(join(dir, id)).sort()).toEqual(['meta.json', 'response.json']);
    expect(JSON.parse(readFileSync(join(dir, id, 'meta.json'), 'utf8'))).toEqual({
      source: 'endpoint',
      url: 'https://cms.x.am/promotions/7',
      method: 'GET',
      captured_at: '2026-11-17T10:00:00.000Z',
    });
  });
});
