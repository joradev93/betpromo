import { describe, expect, it } from 'vitest';
import { dashboardSubtitle, limitUsage } from './subtitle.ts';

describe('dashboardSubtitle', () => {
  it('names the products in words and the competitor count (spec stage 09)', () => {
    expect(dashboardSubtitle(['sports_betting', 'casino'], 3)).toBe(
      'Sports and casino · 3 competitors',
    );
    expect(dashboardSubtitle(['casino', 'live_casino'], 2)).toBe(
      'Casino and live casino · 2 competitors',
    );
  });

  it('lists three or more products with commas', () => {
    expect(dashboardSubtitle(['casino', 'live_casino', 'poker'], 0)).toBe(
      'Casino, live casino and poker · 0 competitors',
    );
  });

  it('uses the singular for one competitor', () => {
    expect(dashboardSubtitle(['casino'], 1)).toBe('Casino · 1 competitor');
  });

  it('says when no product is set', () => {
    expect(dashboardSubtitle([], 0)).toBe('No products set · 0 competitors');
  });
});

describe('limitUsage', () => {
  it('reads "<n> of <limit> used"', () => {
    expect(limitUsage(3, 3)).toBe('3 of 3 used');
    expect(limitUsage(1, 5)).toBe('1 of 5 used');
  });
});
