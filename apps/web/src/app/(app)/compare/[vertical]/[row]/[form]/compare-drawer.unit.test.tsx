/** The comparison table as shown (owner request, 2026-12-03). */
import { parsePromotion } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CompareTable } from './compare-drawer.tsx';
import type { CompareColumn } from './compare-table.ts';

const promo = (name: string, fields: Record<string, unknown>) =>
  parsePromotion({
    name,
    raw_text: `${name}\nPlay and rank. Win cash prizes.`,
    currency: 'AMD',
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'play', evidence: 'Play' },
          earned_when: { value: 'rank', evidence: 'rank' },
          reward_form: { value: 'cash', evidence: 'cash prizes' },
        },
        ...fields,
      },
    ],
  });

const columns: CompareColumn[] = [
  {
    id: 'c',
    kind: 'competitor',
    party: 'toto.example',
    promotion: promo('Slot royal', { places_paid: 500 }),
    onLine: [0],
  },
  {
    id: 'y',
    kind: 'you',
    party: 'You',
    promotion: promo('Dice fest', { prize_pool: 1000 }),
    onLine: [0],
  },
  {
    id: 'draft',
    kind: 'draft',
    party: 'Your draft',
    promotion: promo('Draft', { places_paid: 100 }),
    onLine: [0],
  },
];

describe('CompareTable', () => {
  const html = renderToStaticMarkup(<CompareTable columns={columns} />);
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  it('heads the columns with the draft, then yours, then the competitors', () => {
    const heads = [...html.matchAll(/data-column="(\w+)"/g)].map((m) => m[1]);
    expect(heads).toEqual(['draft', 'you', 'competitor']);
    expect(text).toMatch(/Term Your draft Draft You Dice fest toto\.example Slot royal/);
  });

  it('shows each term in a row, saying "Not set" for the draft and "not stated" for the others', () => {
    expect(text).toContain('Places paid differs 100 not stated 500');
    expect(text).toContain('Prize pool Not set 1,000 AMD not stated');
  });

  it('titles its sections like the promotion views', () => {
    expect(text.indexOf('Why it is on this line')).toBeLessThan(text.indexOf('Whole offer'));
    expect(text.indexOf('Whole offer')).toBeLessThan(text.indexOf('Values'));
  });

  it('marks the terms that differ between the promotions (user test 7)', () => {
    expect(html).toMatch(/data-row="[^"]*places_paid"[^>]*data-differs=""/);
    expect(html).not.toMatch(/data-row="offer\.currency"[^>]*data-differs/);
  });

  it('is about terms only: the money is in the calculator', () => {
    expect(text).not.toContain('Money (estimate)');
  });
});
