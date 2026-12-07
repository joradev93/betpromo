import type { ParsedPromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import type { ActivityItem } from '@/data/changes.ts';
import { groupActivity } from './activity-groups.ts';

const NOW = new Date('2026-12-07T12:00:00.000Z');
const DAY = 86_400_000;
const ago = (days: number): string => new Date(NOW.getTime() - days * DAY).toISOString();

let nextId = 1;
const item = (over: Partial<ActivityItem> & Pick<ActivityItem, 'diff'>): ActivityItem => ({
  id: nextId++,
  domain: 'leovegas.com',
  promotionId: over.diff.promotion_id,
  name: 'Weekend reload',
  recordedAt: ago(1),
  ...over,
});

/** A one-component casino deposit match, enough for its line and its pill. */
const depositMatch = {
  name: 'Weekend reload',
  raw_text: 'Weekend reload',
  verticals: ['casino'],
  components: [
    {
      vertical: 'casino',
      logic: {
        attaches_to: { value: 'deposit', evidence: 'deposit' },
        effect: { value: 'deposit_match', evidence: 'match' },
        reward_form: { value: 'bonus', evidence: 'bonus' },
      },
    },
  ],
} as unknown as ParsedPromotion;

const options = { verticals: ['casino', 'live_casino'] as const, now: NOW };

describe('groupActivity', () => {
  it('makes one group per promotion, newest first, with its newest time', () => {
    const groups = groupActivity(
      [
        item({ diff: { kind: 'new', promotion_id: 'p-2', name: 'Spins' }, recordedAt: ago(0) }),
        item({
          diff: { kind: 'changed', promotion_id: 'p-1', field: 'min_deposit', from: 10, to: 20 },
          recordedAt: ago(1),
        }),
        item({
          diff: { kind: 'changed', promotion_id: 'p-1', field: 'max_bonus', from: 100, to: 200 },
          recordedAt: ago(3),
        }),
      ],
      options,
    );
    expect(groups.map((g) => g.key)).toEqual(['p-2', 'p-1']);
    expect(groups[1]?.changes.map((c) => c.text)).toEqual([
      'Minimum deposit: 10 → 20',
      'Maximum bonus: 100 → 200',
    ]);
    expect(groups[1]?.when).toBe('1 day ago');
  });

  it('labels a group New, Changed or Ended by what happened to the promotion', () => {
    const groups = groupActivity(
      [
        item({ diff: { kind: 'new', promotion_id: 'p-new', name: 'A' } }),
        item({ diff: { kind: 'expired', promotion_id: 'p-end', name: 'B' } }),
        item({
          diff: { kind: 'changed', promotion_id: 'p-chg', field: 'name', from: 'C', to: 'D' },
        }),
      ],
      options,
    );
    expect(Object.fromEntries(groups.map((g) => [g.key, g.kind]))).toEqual({
      'p-new': 'new',
      'p-end': 'ended',
      'p-chg': 'changed',
    });
  });

  it('does not repeat the same change recorded by two scans', () => {
    const diff = {
      kind: 'changed',
      promotion_id: 'p-1',
      field: 'min_deposit',
      from: 10,
      to: 20,
    } as const;
    const groups = groupActivity([item({ diff }), item({ diff, recordedAt: ago(2) })], options);
    expect(groups[0]?.changes).toHaveLength(1);
  });

  it('names the part of the offer only when changes touch more than one part', () => {
    const casino = { row: 'deposit_offer', vertical: 'casino', index: 0 } as const;
    const live = { row: 'deposit_offer', vertical: 'live_casino', index: 1 } as const;
    const one = groupActivity(
      [
        item({
          diff: {
            kind: 'changed',
            promotion_id: 'p-1',
            field: 'min_deposit',
            component: casino,
            from: 10,
            to: 20,
          },
        }),
      ],
      options,
    );
    expect(one[0]?.changes[0]?.text).toBe('Minimum deposit: 10 → 20');
    const two = groupActivity(
      [
        item({
          diff: {
            kind: 'changed',
            promotion_id: 'p-1',
            field: 'min_deposit',
            component: casino,
            from: 10,
            to: 20,
          },
        }),
        item({
          diff: {
            kind: 'changed',
            promotion_id: 'p-1',
            field: 'min_deposit',
            component: live,
            from: 5,
            to: 8,
          },
        }),
      ],
      options,
    );
    expect(two[0]?.changes.map((c) => c.text)).toEqual([
      expect.stringMatching(/^Minimum deposit \(Casino · Deposit offer\): 10 → 20$/),
      expect.stringMatching(/^Minimum deposit \(Live casino · .+\): 5 → 8$/),
    ]);
  });

  it('describes a new promotion by its parts and links a counter-offer to its line', () => {
    const [group] = groupActivity(
      [
        item({
          diff: { kind: 'new', promotion_id: 'p-1', name: 'Weekend reload' },
          current: depositMatch,
        }),
      ],
      options,
    );
    expect(group?.summary).toBe('Casino · Deposit offer');
    expect(group?.changes).toEqual([]);
    expect(group?.counterHref).toBe('/compare/casino/deposit_offer/bonus?tab=draft');
    expect(group?.openHref).toBe('/competitors/leovegas.com');
  });

  it('offers no counter-offer for an ended promotion or one with nothing parsed', () => {
    const groups = groupActivity(
      [
        item({ diff: { kind: 'expired', promotion_id: 'p-1', name: 'A' }, current: depositMatch }),
        item({ diff: { kind: 'new', promotion_id: 'p-2', name: 'B' } }),
      ],
      options,
    );
    expect(groups.map((g) => g.counterHref)).toEqual([undefined, undefined]);
    // Seen only by its name on a list: says why instead of describing it.
    expect(groups.map((g) => g.noDetail)).toEqual([undefined, 'Own page not read yet']);
    const found = groupActivity([item({ diff: { kind: 'new', promotion_id: 'p-3', name: 'C' } })], {
      ...options,
      listOnly: { 'p-3': 'nothing_found' },
    });
    expect(found[0]?.noDetail).toBe('No promotion found on its page');
  });

  it('keeps a provisional change with its decision, so it can still be answered', () => {
    const [group] = groupActivity(
      [
        item({
          diff: { kind: 'changed', promotion_id: 'p-1', field: 'name', from: 'A', to: 'B' },
          provisional: { signature: 'sig', score: 0.45 },
          decision: 'rejected',
        }),
      ],
      options,
    );
    expect(group?.changes[0]).toMatchObject({ provisional: true, decision: 'rejected' });
  });

  it('keeps at most `limit` promotions', () => {
    const items = Array.from({ length: 5 }, (_, i) =>
      item({ diff: { kind: 'new', promotion_id: `p-${String(i)}`, name: 'A' } }),
    );
    expect(groupActivity(items, { ...options, limit: 3 })).toHaveLength(3);
  });
});
