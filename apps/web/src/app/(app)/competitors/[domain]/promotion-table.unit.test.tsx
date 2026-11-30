import type { ParsedPromotion, PromotionRecord } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PromotionTable } from './promotion-table.tsx';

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
  it('expands a read promotion to its stated fields and the verbatim source text', () => {
    const html = renderToStaticMarkup(
      <PromotionTable records={[record({ id: 'p1', name: 'Welcome bonus', promotion: parsed })]} />,
    );
    expect(html).toContain('<details');
    expect(text(html)).toContain('Wagering requirement: 35x');
    expect(html).toContain(RAW);
    expect(html).toContain('data-vertical="casino"');
    expect(text(html)).toContain('casino');
  });

  it('links the terms page safely when stated', () => {
    const html = renderToStaticMarkup(
      <PromotionTable records={[record({ id: 'p1', name: 'Welcome bonus', promotion: parsed })]} />,
    );
    expect(html).toContain('href="https://alpha.example/terms"');
    expect(html).toContain('rel="noreferrer"');
    expect(html).toContain('target="_blank"');
  });

  it('says a list-only record has no own page read yet and does not expand it', () => {
    const html = renderToStaticMarkup(
      <PromotionTable records={[record({ id: 'p2', name: 'Listed only' })]} />,
    );
    expect(text(html)).toContain('Own page not read yet');
    expect(html).not.toContain('<details');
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
    const html = renderToStaticMarkup(
      <PromotionTable records={[record({ id: 'p1', name: 'Welcome bonus', promotion: parsed })]} />,
    );
    expect(html).not.toContain('undefined');
    expect(text(html)).not.toContain('Maximum bonus');
    expect(text(html)).not.toContain('Minimum deposit');
    expect(text(html)).not.toMatch(/: 0\b/);
  });

  it('says so when there are no records', () => {
    expect(text(renderToStaticMarkup(<PromotionTable records={[]} />))).toContain(
      'No promotions read yet.',
    );
  });
});
