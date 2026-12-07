import { ROW_NAMES } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ActivityGroup } from './activity-groups.ts';
import { changeText } from './activity-groups.ts';
import { ActivityPanel } from './activity-panel.tsx';

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const group = (
  over: Partial<ActivityGroup> & Pick<ActivityGroup, 'key' | 'kind'>,
): ActivityGroup => ({
  domain: 'leovegas.com',
  name: 'Weekend reload',
  when: '2 days ago',
  changes: [],
  openHref: '/competitors/leovegas.com',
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
    const html = renderToStaticMarkup(<ActivityPanel hasHistory={false} groups={[]} />);
    expect(text(html)).toContain('Activity appears after the next scan.');
    expect(html).not.toContain('data-filter=');
  });

  it('says the window was quiet when there is history and no change', () => {
    const html = renderToStaticMarkup(<ActivityPanel hasHistory groups={[]} />);
    expect(text(html)).toContain('No changes in the last 7 days.');
  });

  it('explains what the panel is in its header', () => {
    const t = text(renderToStaticMarkup(<ActivityPanel hasHistory groups={[]} />));
    expect(t).toContain('Competitor changes · last 7 days');
    expect(t).toContain('What your competitors added, ended or changed since the previous scan.');
  });

  it('shows one row per promotion: kind, domain, time, name and its changes', () => {
    const html = renderToStaticMarkup(
      <ActivityPanel
        hasHistory
        groups={[
          group({
            key: 'p-1',
            kind: 'changed',
            changes: [{ id: 1, text: 'Minimum deposit: 10 → 20', provisional: false }],
          }),
          group({
            key: 'p-2',
            kind: 'new',
            domain: 'casumo.com',
            name: 'Daily spins',
            summary: 'Casino · Free spins',
            counterHref: '/compare/casino/free_spins/free_spins?tab=draft',
          }),
        ]}
      />,
    );
    expect(html.match(/data-activity-group=/g)).toHaveLength(2);
    const t = text(html);
    expect(t).toContain('Changed');
    expect(t).toContain('leovegas.com · 2 days ago');
    expect(t).toContain('Weekend reload');
    expect(t).toContain('Minimum deposit: 10 → 20');
    expect(t).toContain('New');
    expect(t).toContain('Casino · Free spins');
    expect(html).toContain('href="/competitors/leovegas.com"');
    expect(html).toContain('href="/compare/casino/free_spins/free_spins?tab=draft"');
    expect(html).not.toContain('data-honesty="provisional"');
  });

  it('counts each kind in the filter', () => {
    const html = renderToStaticMarkup(
      <ActivityPanel
        hasHistory
        groups={[
          group({ key: 'a', kind: 'new' }),
          group({ key: 'b', kind: 'new' }),
          group({ key: 'c', kind: 'changed' }),
        ]}
      />,
    );
    const t = text(html);
    expect(t).toContain('All 3');
    expect(t).toContain('New 2');
    expect(t).toContain('Changed 1');
    expect(t).toContain('Ended 0');
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-filter="all"/);
  });

  it('shows two changes and hides the rest behind "+N more"', () => {
    const changes = [1, 2, 3, 4].map((id) => ({
      id,
      text: `Change ${String(id)}`,
      provisional: false,
    }));
    const html = renderToStaticMarkup(
      <ActivityPanel hasHistory groups={[group({ key: 'p', kind: 'changed', changes })]} />,
    );
    expect(html.match(/data-activity-item=/g)).toHaveLength(2);
    expect(text(html)).toContain('+2 more changes');
  });

  it('says why a new promotion has no detail', () => {
    const html = renderToStaticMarkup(
      <ActivityPanel
        hasHistory
        groups={[group({ key: 'p', kind: 'new', noDetail: 'No promotion found on its page' })]}
      />,
    );
    expect(text(html)).toContain('No promotion found on its page');
  });

  it('says an ended promotion is no longer on the page and offers no counter-offer', () => {
    const html = renderToStaticMarkup(
      <ActivityPanel hasHistory groups={[group({ key: 'p', kind: 'ended' })]} />,
    );
    expect(text(html)).toContain('Ended');
    expect(text(html)).toContain('No longer on the page');
    expect(text(html)).not.toContain('Counter-offer');
  });

  it('renders a provisional change through ProvisionalMatch, never hidden behind "+N more"', () => {
    const changes = [
      { id: 1, text: 'A', provisional: false },
      { id: 2, text: 'B', provisional: false },
      { id: 3, text: 'Name: Weekend reload → Weekend reload bonus', provisional: true },
    ];
    const html = renderToStaticMarkup(
      <ActivityPanel hasHistory groups={[group({ key: 'p', kind: 'changed', changes })]} />,
    );
    expect(html).toContain('data-honesty="provisional"');
    expect(text(html)).toContain('Name: Weekend reload → Weekend reload bonus');
    expect(text(html)).toMatch(/Confirm.*Reject/);
  });

  it('shows a decided provisional change with its decision and no confirm or reject', () => {
    const html = renderToStaticMarkup(
      <ActivityPanel
        hasHistory
        groups={[
          group({
            key: 'p',
            kind: 'changed',
            changes: [{ id: 4, text: 'Name: A → B', provisional: true, decision: 'rejected' }],
          }),
        ]}
      />,
    );
    expect(html).toContain('data-honesty="provisional"');
    expect(text(html)).toContain('Rejected');
    expect(text(html)).not.toMatch(/Confirm|Reject\b(?!ed)/);
  });
});
