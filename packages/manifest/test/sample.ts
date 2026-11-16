/** A small valid manifest for tests (vbet.am as S02 measured it). Test support only. */
import type { SiteManifest } from '../src/schema.ts';

export function sampleManifest(overrides: Partial<SiteManifest> = {}): SiteManifest {
  return {
    version: 1,
    domain: 'vbet.am',
    learned_at: '2026-11-16T10:00:00.000Z',
    lists: [
      {
        id: 'all',
        page_url: 'https://www.vbet.am/hy/promotions/all',
        vertical: 'multi',
        tier: 'endpoint',
        request: {
          method: 'GET',
          url: 'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions?limit=100',
        },
        items: { kind: 'json', list_at: 'data.data', key_at: 'id', name_at: 'title' },
        item: {
          page_url: 'https://www.vbet.am/hy/promotions/all/{id}',
          fetch: {
            tier: 'endpoint',
            request: {
              method: 'GET',
              url: 'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions/{id}',
            },
            content: { kind: 'json', fields: ['data.title', 'data.content'] },
          },
        },
        observed_count: 28,
        patterns: ['client_rendered'],
      },
    ],
    scope: ['sports', 'virtuals', 'casino', 'live_casino', 'poker', 'bingo', 'multi'],
    skipped: [],
    no_own_page: [],
    log: ['Opened vbet.am/hy/promotions/all'],
    ...overrides,
  };
}
