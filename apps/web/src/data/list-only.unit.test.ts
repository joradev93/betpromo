import type { ParsedPromotion, PromotionRecord } from '@betpromo/domain';
import type { CompetitorState } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import { listOnlyReasons } from './competitors.ts';

const LIST = 'https://alpha.example/promotions';
const url = (slug: string) => `https://alpha.example/promo/${slug}`;

const parsed: ParsedPromotion = {
  name: 'Welcome',
  raw_text: 'Welcome bonus.',
  verticals: ['casino'],
  components: [
    {
      vertical: 'casino',
      logic: { attaches_to: { value: 'deposit', evidence: 'Welcome bonus' } },
    },
  ],
};

const record = (id: string, slug: string, promotion?: ParsedPromotion): PromotionRecord => ({
  id,
  competitor_id: 'c1',
  first_seen: '2026-11-01T00:00:00Z',
  last_seen: '2026-11-30T00:00:00Z',
  status: 'active',
  anchors: [{ kind: 'page_url', value: url(slug) }],
  known_fingerprints: [],
  known_names: [],
  rejected_matches: [],
  name: id,
  position: 0,
  ...(promotion === undefined ? {} : { promotion }),
});

const state: CompetitorState = {
  competitor_id: 'c1',
  promotions: [
    record('read', 'read', parsed),
    record('sport', 'sport'),
    record('live', 'live'),
    record('filed-casino', 'filed-casino'),
    record('empty', 'empty'),
    record('other-page', 'other-page'),
    record('unread', 'unread'),
  ],
  pages: [
    {
      url: LIST,
      text_hash: 'l',
      observations: [
        { kind: 'listed', listed: { name: 'read', url: url('read'), vertical: 'casino' } },
        { kind: 'listed', listed: { name: 'sport', url: url('sport'), vertical: 'sports' } },
        { kind: 'listed', listed: { name: 'live', url: url('live'), vertical: 'live_casino' } },
        {
          kind: 'listed',
          listed: { name: 'filed-casino', url: url('filed-casino'), vertical: 'casino' },
        },
        { kind: 'listed', listed: { name: 'empty', url: url('empty') } },
        { kind: 'listed', listed: { name: 'other-page', url: url('other-page') } },
        { kind: 'listed', listed: { name: 'unread', url: url('unread') } },
      ],
    },
    { url: url('read'), text_hash: 'a', observations: [{ kind: 'parsed', promotion: parsed }] },
    { url: url('empty'), text_hash: 'b', observations: [] },
    {
      url: url('other-page'),
      text_hash: 'c',
      observations: [{ kind: 'other_products', count: 1 }],
    },
  ],
};

describe('listOnlyReasons', () => {
  const reasons = listOnlyReasons(state, ['casino']);

  it('gives no reason for a record with a parsed promotion', () => {
    expect(reasons).not.toHaveProperty('read');
  });

  it('marks a card the list files under a product the operator does not run', () => {
    expect(reasons['sport']).toBe('other_product');
    expect(reasons['live']).toBe('other_product');
  });

  it('keeps a card filed under an active product as not read', () => {
    expect(reasons['filed-casino']).toBe('not_read');
  });

  it('marks a card whose own page held only other products', () => {
    expect(reasons['other-page']).toBe('other_product');
  });

  it('marks a card whose own page was read and held nothing', () => {
    expect(reasons['empty']).toBe('nothing_found');
  });

  it('says not read when the list names no product and no own page is stored', () => {
    expect(reasons['unread']).toBe('not_read');
  });

  it('follows the operator products: live casino active, its card is not set back', () => {
    expect(listOnlyReasons(state, ['casino', 'live_casino'])['live']).toBe('not_read');
  });
});
