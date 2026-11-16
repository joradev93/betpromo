import { describe, expect, it } from 'vitest';
import type { ResourceHealth } from './health.ts';
import { effectiveTier, needsReconnaissance, nextHealth, resourceId } from './health.ts';

const LEARNED = '2026-11-10T10:00:00.000Z';
const NEWER = '2026-11-15T10:00:00.000Z';
const NOW = '2026-11-16T02:00:00.000Z';
const ctx = { domain: 'x.test', resource_id: 'list:all', manifest_learned_at: LEARNED, now: NOW };

const prev = (over: Partial<ResourceHealth>): ResourceHealth => ({
  domain: 'x.test',
  resource_id: 'list:all',
  state: 'working',
  manifest_learned_at: LEARNED,
  consecutive_failures: 0,
  ...over,
});

describe('resourceId', () => {
  it('names a list and the item pages it leads to apart', () => {
    expect(resourceId('all', 'list')).toBe('list:all');
    expect(resourceId('all', 'item')).toBe('item:all');
  });
});

describe('nextHealth', () => {
  it('a resource read at its own tier is working', () => {
    expect(nextHealth(undefined, { ok: true, tier: 'endpoint', demoted: false }, ctx)).toEqual({
      domain: 'x.test',
      resource_id: 'list:all',
      state: 'working',
      manifest_learned_at: LEARNED,
      consecutive_failures: 0,
      last_ok_at: NOW,
    });
  });

  it('a resource that only loaded after demotion needs the browser, and keeps it', () => {
    const h = nextHealth(undefined, { ok: true, tier: 'browser', demoted: true }, ctx);
    expect(h).toEqual(
      expect.objectContaining({ state: 'needs_browser', tier_override: 'browser' }),
    );
    // Next night it is read at the override tier, not demoted again: it still needs the browser.
    expect(nextHealth(h, { ok: true, tier: 'browser', demoted: false }, ctx)).toEqual(
      expect.objectContaining({ state: 'needs_browser', tier_override: 'browser' }),
    );
  });

  it('a failed resource is stale, counts failures and keeps its last success', () => {
    const once = nextHealth(
      prev({ last_ok_at: '2026-11-15T02:00:00.000Z' }),
      { ok: false, error: 'HTTP 403' },
      ctx,
    );
    expect(once).toEqual(
      expect.objectContaining({
        state: 'stale',
        consecutive_failures: 1,
        last_error: 'HTTP 403',
        last_ok_at: '2026-11-15T02:00:00.000Z',
      }),
    );
    expect(nextHealth(once, { ok: false, error: 'HTTP 403' }, ctx).consecutive_failures).toBe(2);
    expect(needsReconnaissance(once)).toBe(true);
  });

  it('a stale resource that loads again is working, its error cleared', () => {
    const h = nextHealth(
      prev({ state: 'stale', consecutive_failures: 3, last_error: 'HTTP 500' }),
      { ok: true, tier: 'ssr', demoted: false },
      ctx,
    );
    expect(h.state).toBe('working');
    expect(h.consecutive_failures).toBe(0);
    expect(h).not.toHaveProperty('last_error');
    expect(needsReconnaissance(h)).toBe(false);
  });

  it('a newer reconnaissance forgets the old demotion and failures', () => {
    const old = prev({ state: 'needs_browser', tier_override: 'browser', consecutive_failures: 0 });
    const h = nextHealth(
      old,
      { ok: true, tier: 'endpoint', demoted: false },
      { ...ctx, manifest_learned_at: NEWER },
    );
    expect(h).toEqual(expect.objectContaining({ state: 'working', manifest_learned_at: NEWER }));
    expect(h).not.toHaveProperty('tier_override');
  });
});

describe('effectiveTier', () => {
  it('uses the manifest tier when nothing was demoted', () => {
    expect(effectiveTier('endpoint', undefined, LEARNED)).toBe('endpoint');
    expect(effectiveTier('ssr', prev({}), LEARNED)).toBe('ssr');
  });

  it('uses the stored override for the same manifest', () => {
    expect(effectiveTier('endpoint', prev({ tier_override: 'browser' }), LEARNED)).toBe('browser');
  });

  it('ignores an override recorded against an older manifest', () => {
    expect(effectiveTier('endpoint', prev({ tier_override: 'browser' }), NEWER)).toBe('endpoint');
  });
});
