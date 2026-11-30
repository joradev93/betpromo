import { ROW_NAMES } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ActivityItem } from '@/data/changes.ts';
import { ActivityPanel, changeText } from './activity-panel.tsx';

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const item = (over: Partial<ActivityItem> & Pick<ActivityItem, 'id' | 'diff'>): ActivityItem => ({
  domain: 'leovegas.com',
  promotionId: over.diff.promotion_id,
  name: 'Weekend reload',
  recordedAt: '2026-11-29T02:00:00.000Z',
  ...over,
});

describe('changeText', () => {
  it('says a changed field in words, by its label and its kind', () => {
    expect(
      changeText({
        kind: 'changed',
        promotion_id: 'p',
        field: 'wagering_requirement',
        from: 35,
        to: 40,
      }),
    ).toBe('Wagering requirement: 35x → 40x');
  });

  it('names the component of a component-level change', () => {
    expect(
      changeText({
        kind: 'changed',
        promotion_id: 'p',
        field: 'match_percent',
        component: { row: 'deposit_offer', vertical: 'casino', index: 0 },
        from: 100,
        to: 150,
      }),
    ).toBe(`Deposit match (Casino · ${ROW_NAMES.deposit_offer}): 100% → 150%`);
  });

  it('says which side is not stated instead of inventing a value', () => {
    expect(changeText({ kind: 'changed', promotion_id: 'p', field: 'min_deposit', to: 20 })).toBe(
      'Minimum deposit: not stated before → 20',
    );
    expect(changeText({ kind: 'changed', promotion_id: 'p', field: 'min_deposit', from: 20 })).toBe(
      'Minimum deposit: 20 → no longer stated',
    );
  });

  it('says new, expired, added and removed', () => {
    expect(changeText({ kind: 'new', promotion_id: 'p', name: 'X' })).toBe('New promotion');
    expect(changeText({ kind: 'expired', promotion_id: 'p', name: 'X' })).toBe('Expired');
    const component = { row: 'deposit_offer', vertical: 'live_casino', index: 1 } as const;
    expect(changeText({ kind: 'component_added', promotion_id: 'p', component })).toBe(
      `Added: Live casino · ${ROW_NAMES.deposit_offer}`,
    );
    expect(changeText({ kind: 'component_removed', promotion_id: 'p', component })).toBe(
      `Removed: Live casino · ${ROW_NAMES.deposit_offer}`,
    );
  });
});

describe('ActivityPanel', () => {
  it('waits for a second scan when no competitor has history (spec stage 09)', () => {
    const html = renderToStaticMarkup(<ActivityPanel hasHistory={false} items={[]} />);
    expect(text(html)).toContain('Activity appears after the next scan.');
    expect(text(html)).not.toMatch(/\d/);
  });

  it('says the window was quiet when there is history and no change', () => {
    const html = renderToStaticMarkup(<ActivityPanel hasHistory items={[]} />);
    expect(text(html)).toContain('No changes in the last 7 days.');
  });

  it('shows one line per change: domain, promotion name and the change in words', () => {
    const html = renderToStaticMarkup(
      <ActivityPanel
        hasHistory
        items={[
          item({
            id: 1,
            diff: { kind: 'changed', promotion_id: 'p-1', field: 'min_deposit', from: 10, to: 20 },
          }),
          item({
            id: 2,
            domain: 'casumo.com',
            name: 'Daily spins',
            diff: { kind: 'new', promotion_id: 'p-2', name: 'Daily spins' },
          }),
        ]}
      />,
    );
    expect(html.match(/data-activity-item=/g)).toHaveLength(2);
    const t = text(html);
    expect(t).toContain('leovegas.com');
    expect(t).toContain('Weekend reload');
    expect(t).toContain('Minimum deposit: 10 → 20');
    expect(t).toContain('casumo.com');
    expect(t).toContain('Daily spins');
    expect(t).toContain('New promotion');
    expect(html).not.toContain('data-honesty="provisional"');
  });

  it('renders a provisional change through ProvisionalMatch with confirm and reject', () => {
    const html = renderToStaticMarkup(
      <ActivityPanel
        hasHistory
        items={[
          item({
            id: 3,
            diff: {
              kind: 'changed',
              promotion_id: 'p-1',
              field: 'name',
              from: 'Weekend reload',
              to: 'Weekend reload bonus',
            },
            provisional: { signature: 'sig', score: 0.45 },
          }),
        ]}
      />,
    );
    expect(html).toContain('data-honesty="provisional"');
    expect(text(html)).toContain('Name: Weekend reload → Weekend reload bonus');
    expect(text(html)).toMatch(/Confirm.*Reject/);
  });

  it('shows a decided provisional change with its decision and no buttons', () => {
    const html = renderToStaticMarkup(
      <ActivityPanel
        hasHistory
        items={[
          item({
            id: 4,
            diff: { kind: 'changed', promotion_id: 'p-1', field: 'name', from: 'A', to: 'B' },
            provisional: { signature: 'sig', score: 0.45 },
            decision: 'rejected',
          }),
        ]}
      />,
    );
    expect(html).toContain('data-honesty="provisional"');
    expect(text(html)).toContain('Rejected');
    expect(html).not.toContain('<button');
  });
});
