import type { ParsedPromotion, PromotionRecord } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PromotionDetail, PromotionTable } from './promotion-table.tsx';

const RAW = 'Deposit 50 and get a 100% bonus. Wagering 35x applies to the bonus.';

const parsed: ParsedPromotion = {
  name: 'Welcome bonus',
  raw_text: RAW,
  terms_url: 'https://alpha.example/terms',
  verticals: ['casino'],
  components: [
    {
      vertical: 'casino',
      logic: {
        attaches_to: { value: 'deposit', evidence: 'Deposit 50' },
        effect: { value: 'deposit_match', evidence: 'a 100% bonus' },
      },
      wagering_requirement: 35,
    },
  ],
};

const base = {
  competitor_id: 'c1',
  first_seen: '2026-11-01T00:00:00Z',
  last_seen: '2026-11-30T00:00:00Z',
  anchors: [],
  known_fingerprints: [],
  known_names: [],
  rejected_matches: [],
  position: 0,
} as const;

const record = (over: Partial<PromotionRecord> & Pick<PromotionRecord, 'id' | 'name'>) =>
  ({ status: 'active', ...base, ...over }) as PromotionRecord;

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('PromotionTable', () => {
  it('lists a read promotion as a row that opens, with its verticals', () => {
    const html = renderToStaticMarkup(
      <PromotionTable records={[record({ id: 'p1', name: 'Welcome bonus', promotion: parsed })]} />,
    );
    expect(html).toContain('data-record="p1"');
    expect(html).toContain('<button');
    expect(html).toContain('data-vertical="casino"');
    expect(text(html)).toContain('casino');
    // The detail lives in the drawer, which is closed until the row is clicked.
    expect(html).not.toContain(RAW);
  });

  it('details a read promotion: its stated fields and the verbatim source text', () => {
    const html = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(text(html)).toContain('Wagering requirement 35x');
    expect(html).toContain(RAW);
    expect(html).toContain('data-vertical="casino"');
  });

  it('links the terms page safely when stated', () => {
    const html = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(html).toContain('href="https://alpha.example/terms"');
    expect(html).toContain('rel="noreferrer"');
    expect(html).toContain('target="_blank"');
  });

  it('says a list-only record has no own page read yet and does not expand it', () => {
    const html = renderToStaticMarkup(
      <PromotionTable records={[record({ id: 'p2', name: 'Listed only' })]} />,
    );
    expect(text(html)).toContain('Own page not read yet');
    expect(html).not.toContain('<button');
  });

  it('says why a list-only record has no detail', () => {
    const html = renderToStaticMarkup(
      <PromotionTable
        records={[record({ id: 'p4', name: 'Empty page' }), record({ id: 'p5', name: 'Unread' })]}
        listOnly={{ p4: 'nothing_found', p5: 'not_read' }}
      />,
    );
    expect(text(html)).toContain('No promotion found on its page');
    expect(text(html)).toContain('Own page not read yet');
  });

  it('lists rows that open first, then list-only rows, other products last', () => {
    const html = renderToStaticMarkup(
      <PromotionTable
        records={[
          record({ id: 'p6', name: 'Sport cashback' }),
          record({ id: 'p1', name: 'Welcome bonus', promotion: parsed }),
          record({ id: 'p7', name: 'Not read' }),
        ]}
        listOnly={{ p6: 'other_product', p7: 'not_read' }}
      />,
    );
    expect(text(html)).toContain('Not in your products');
    expect(html).toContain('data-list-only="other_product"');
    const order = [...html.matchAll(/data-record="(\w+)"/g)].map((m) => m[1]);
    expect(order).toEqual(['p1', 'p7', 'p6']);
  });

  it('labels a pending-removal record', () => {
    const html = renderToStaticMarkup(
      <PromotionTable
        records={[record({ id: 'p3', name: 'Gone', status: 'pending_removal', promotion: parsed })]}
      />,
    );
    expect(text(html)).toContain('Not seen in the last scan');
  });

  it('renders no field the promotion does not state', () => {
    const html = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(html).not.toContain('undefined');
    expect(text(html)).not.toContain('Maximum bonus');
    expect(text(html)).not.toContain('Minimum deposit');
    expect(text(html)).not.toMatch(/ 0\b/);
  });

  it('says so when there are no records', () => {
    expect(text(renderToStaticMarkup(<PromotionTable records={[]} />))).toContain(
      'No promotions read yet.',
    );
  });
});
