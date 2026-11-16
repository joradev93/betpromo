import { activeVerticals } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { LOG_FORBIDDEN, logLine } from './log.ts';
import type { LogEvent } from './log.ts';
import { detectPatterns } from './patterns.ts';
import { scopeTabs } from './scope.ts';
import { SPA_SHELL, jsonEntry, observation } from './test-support.ts';

describe('scopeTabs (D7, decision 18)', () => {
  it('reads only the casino tab for a casino-only operator and says why the others were skipped', () => {
    const tabs = [
      { label: 'Sports' },
      { label: 'Casino', href: '/casino' },
      { label: 'Live Casino' },
      { label: 'Poker' },
    ];
    const { read, skipped } = scopeTabs(tabs, activeVerticals(['casino']));
    expect(read).toEqual([{ label: 'Casino', href: '/casino', vertical: 'casino' }]);
    expect(skipped).toEqual([
      { label: 'Sports', vertical: 'sports', reason: 'inactive_vertical' },
      { label: 'Live Casino', vertical: 'live_casino', reason: 'inactive_vertical' },
      { label: 'Poker', vertical: 'poker', reason: 'inactive_vertical' },
    ]);
  });

  it('always reads a tab that names no vertical (All, Promotions) as multi', () => {
    const { read, skipped } = scopeTabs(
      [{ label: 'Բոլորը' }, { label: 'Սպորտ' }],
      activeVerticals(['casino']),
    );
    expect(read).toEqual([{ label: 'Բոլորը', vertical: 'multi' }]);
    expect(skipped).toEqual([{ label: 'Սպորտ', vertical: 'sports', reason: 'inactive_vertical' }]);
  });

  it('reads a tab by its URL when the label is silent (?tab=sport)', () => {
    const { read } = scopeTabs(
      [{ label: '1', href: 'https://x.am/p?tab=sport' }],
      activeVerticals(['sports_betting']),
    );
    expect(read).toEqual([{ label: '1', href: 'https://x.am/p?tab=sport', vertical: 'sports' }]);
  });
});

describe('detectPatterns', () => {
  it('names the patterns the observation shows', () => {
    expect(
      detectPatterns(
        observation({
          start_url: 'https://www.vbet.am/hy/promotions/all',
          raw: { status: 200, body: SPA_SHELL },
        }),
        'endpoint',
      ),
    ).toContain('client_rendered');
    const toto = observation({
      start_url: 'https://totogaming.am/hy/promotions/all',
      network: [
        jsonEntry('https://totogaming.am/NewsPromo/GetData', '{}', {
          request: {
            method: 'POST',
            url: 'https://totogaming.am/NewsPromo/GetData',
            body: 'Page=1',
          },
        }),
        jsonEntry('https://totogaming.am/NewsPromo/GetData', '{}', {
          request: {
            method: 'POST',
            url: 'https://totogaming.am/NewsPromo/GetData',
            body: 'Page=2',
          },
        }),
      ],
      tabs: [{ label: 'Casino' }, { label: 'Sport' }],
    });
    expect(detectPatterns(toto, 'endpoint', true)).toEqual(
      expect.arrayContaining(['paginated', 'tab_filter']),
    );
    expect(
      detectPatterns(
        observation({
          start_url: 'https://x.am',
          opened: [{ from_card: 0, url: 'https://x.am/a' }],
        }),
        'endpoint',
      ),
    ).toContain('modal');
    expect(
      detectPatterns(
        observation({
          start_url: 'https://x.am',
          signals: { login_form: true, load_more: false, modal: false, drawer: false },
        }),
        'browser',
      ),
    ).toContain('login_gated');
    expect(
      detectPatterns(observation({ start_url: 'https://daznbet.fr/promotions' }), 'ssr'),
    ).toEqual(['static_grid']);
  });
});

describe('logLine (decision 13: plain language, never a selector)', () => {
  const events: LogEvent[] = [
    { kind: 'opened', url: 'https://totogaming.am/hy/promotions/all' },
    { kind: 'tabs', labels: ['Casino', 'Sport'] },
    { kind: 'skipped', label: 'Sport', vertical: 'sports' },
    { kind: 'found', count: 12 },
    { kind: 'pages', count: 2 },
    { kind: 'clicked', count: 3 },
    { kind: 'list_source', tier: 'endpoint' },
    { kind: 'list_source', tier: 'ssr' },
    { kind: 'list_source', tier: 'browser' },
    { kind: 'item_source', tier: 'ssr' },
    { kind: 'item_source', tier: 'endpoint' },
    { kind: 'item_source', tier: 'browser' },
    { kind: 'no_own_page', count: 2 },
    { kind: 'failed', reason: 'no_promotions_found' },
    { kind: 'failed', reason: 'no_item_links' },
    { kind: 'failed', reason: 'login_required' },
  ];

  it('reads as plain sentences', () => {
    expect(logLine(events[0] as LogEvent)).toBe('Opened totogaming.am/hy/promotions/all');
    expect(logLine({ kind: 'skipped', label: 'Sport', vertical: 'sports' })).toBe(
      "Skipped Sport — you don't run it",
    );
    expect(logLine({ kind: 'found', count: 12 })).toBe('Found 12 promotions');
    expect(logLine({ kind: 'found', count: 1 })).toBe('Found 1 promotion');
  });

  it('never shows a selector, a regex or a JSON path', () => {
    for (const e of events) expect(logLine(e)).not.toMatch(LOG_FORBIDDEN);
    expect('.gallery a[href]').toMatch(LOG_FORBIDDEN);
    expect('data.data').toMatch(LOG_FORBIDDEN);
    expect('/^a+$/').toMatch(LOG_FORBIDDEN);
  });
});
