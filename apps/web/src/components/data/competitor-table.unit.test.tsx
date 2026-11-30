import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CompetitorSummary } from '@/data/competitors.ts';
import { CompetitorTable } from './competitor-table.tsx';
import { NoWorkspace } from './no-workspace.tsx';

const NOW = new Date('2026-11-30T12:00:00Z');
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const rows: CompetitorSummary[] = [
  {
    id: 'a',
    domain: 'alpha.example',
    presence: { casino: 'absent', live_casino: 'present' },
    status: 'active',
    lastScanAt: '2026-11-30T10:00:00Z',
    completeScans: 2,
  },
  {
    id: 'b',
    domain: 'beta.example',
    presence: { casino: 'not_scanned', live_casino: 'unknown' },
    status: 'not_scanned',
    completeScans: 0,
  },
];

describe('CompetitorTable', () => {
  const html = renderToStaticMarkup(
    <CompetitorTable competitors={rows} verticals={['casino', 'live_casino']} now={NOW} />,
  );

  it('links each domain to its detail page', () => {
    expect(html).toContain('href="/competitors/alpha.example"');
  });

  it('encodes the domain in the link', () => {
    const odd = renderToStaticMarkup(
      <CompetitorTable
        competitors={[{ ...rows[1], id: 'o', domain: 'odd.example/a b?c#d' } as CompetitorSummary]}
        verticals={['casino']}
        now={NOW}
      />,
    );
    expect(odd).toContain('href="/competitors/odd.example%2Fa%20b%3Fc%23d"');
  });

  it('shows an absent vertical as a label, never an empty circle', () => {
    expect(html).toContain('no casino');
    expect(html).toContain('data-honesty="absent-vertical"');
    expect(html).not.toMatch(/rounded-full[^>]*border/);
  });

  it('gives every vertical badge its text', () => {
    for (const m of html.matchAll(/<span[^>]*data-vertical="[^"]+"[^>]*>([^<]*)<\/span>/g))
      expect(m[1]?.length).toBeGreaterThan(0);
    expect(html).toContain('data-vertical="live_casino"');
  });

  it('says not confirmed for an unknown presence, as /compare does, never not scanned yet', () => {
    const unknown = text(
      renderToStaticMarkup(
        <CompetitorTable
          competitors={[
            {
              id: 'c',
              domain: 'gamma.example',
              presence: { live_casino: 'unknown' },
              status: 'active',
              lastScanAt: '2026-11-30T10:00:00Z',
              completeScans: 1,
            },
          ]}
          verticals={['live_casino']}
          now={NOW}
        />,
      ),
    );
    expect(unknown).toContain('not confirmed');
    expect(unknown).not.toContain('not scanned yet');
  });

  it('says not scanned yet where there is no scan', () => {
    expect(text(html)).toContain('not scanned yet');
    expect(text(html)).toContain('Not scanned');
    expect(text(html)).toContain('Active');
  });

  it('shows the last scan as relative time', () => {
    expect(text(html)).toContain('2 hours ago');
  });
});

describe('NoWorkspace', () => {
  it('says what is missing', () => {
    expect(text(renderToStaticMarkup(<NoWorkspace />))).toContain(
      'No workspace yet. Onboarding sets up your product mix, licences and competitors.',
    );
  });
});
