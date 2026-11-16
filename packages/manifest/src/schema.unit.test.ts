import { describe, expect, it } from 'vitest';
import type { SiteManifest } from './schema.ts';
import { PAGE_PATTERNS, TIERS, parseManifest, serialiseManifest } from './schema.ts';

/** A vbet.am manifest as S02 measured it (fixtures/probe/verdicts.md). */
function vbet(): SiteManifest {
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
          url: 'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions?paginate=1&limit=100&use_webp=1&platform=0&exclude=content&with_meta=1&country=AM',
        },
        items: { kind: 'json', list_at: 'data.data', key_at: 'id', name_at: 'title' },
        item: {
          page_url: 'https://www.vbet.am/hy/promotions/all/{id}',
          fetch: {
            tier: 'endpoint',
            request: {
              method: 'GET',
              url: 'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions/{id}?use_webp=1&platform=0&with_meta=1&country=AM',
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
  };
}

const withList = (patch: Record<string, unknown>): unknown => {
  const m = vbet();
  return { ...m, lists: [{ ...m.lists[0], ...patch }] };
};

describe('SiteManifest format', () => {
  it('lists the three cascade tiers and the seven page patterns of the spec', () => {
    expect(TIERS).toEqual(['ssr', 'endpoint', 'browser']);
    expect(PAGE_PATTERNS).toEqual([
      'static_grid',
      'tab_filter',
      'modal',
      'side_drawer',
      'paginated',
      'client_rendered',
      'login_gated',
    ]);
  });

  it('round-trips through its serialised form', () => {
    const m = vbet();
    const text = serialiseManifest(m);
    expect(parseManifest(JSON.parse(text))).toEqual(m);
    expect(serialiseManifest(parseManifest(JSON.parse(text)))).toBe(text);
    expect(text.endsWith('}\n')).toBe(true);
  });

  it('serialises with a stable key order whatever order the input had', () => {
    const m = vbet();
    const reordered = JSON.parse(JSON.stringify(m, Object.keys(m).reverse())) as SiteManifest;
    const shuffled = { ...reordered, lists: m.lists } as SiteManifest;
    expect(serialiseManifest(shuffled)).toBe(serialiseManifest(m));
  });

  it('rejects an unknown tier and names the path', () => {
    expect(() => parseManifest(withList({ tier: 'headless' }))).toThrow(/lists\.0\.tier/);
  });

  it('rejects another version, too many pages, extra keys, no lists and a negative count', () => {
    expect(() => parseManifest({ ...vbet(), version: 2 })).toThrow();
    expect(() =>
      parseManifest(
        withList({
          paging: {
            in: 'query',
            param: 'page',
            first: 1,
            end: { empty_list: true },
            max_pages: 21,
          },
        }),
      ),
    ).toThrow(/max_pages/);
    expect(() => parseManifest({ ...vbet(), extra: true })).toThrow();
    expect(() => parseManifest(withList({ extra: true }))).toThrow();
    expect(() => parseManifest({ ...vbet(), lists: [] })).toThrow();
    expect(() => parseManifest(withList({ observed_count: -1 }))).toThrow();
  });

  it('rejects a template with an unknown filter or an unbalanced brace', () => {
    const base = vbet().lists[0]?.item;
    const item = (page_url: string): unknown => withList({ item: { ...base, page_url } });
    expect(() => parseManifest(item('https://x.vbet.am/{route|nope}'))).toThrow(/filter/);
    expect(() => parseManifest(item('https://x.vbet.am/{route'))).toThrow(/brace/);
    expect(() => parseManifest(item('https://x.vbet.am/{route|last_segment|lower}'))).not.toThrow();
  });

  it('rejects a list request that is not an absolute http(s) URL', () => {
    expect(() =>
      parseManifest(withList({ request: { method: 'GET', url: '/api/promotions' } })),
    ).toThrow();
    expect(() =>
      parseManifest(withList({ request: { method: 'GET', url: 'javascript:alert(1)' } })),
    ).toThrow();
  });
});
