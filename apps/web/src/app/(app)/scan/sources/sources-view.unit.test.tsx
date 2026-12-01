import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { forbiddenClaimsIn } from '@/copy/forbidden.ts';
import type { SourceRow } from '@/data/sources.ts';
import * as copy from './copy.ts';
import { SourcesEmpty, SourcesList } from './sources-view.tsx';

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const rows: SourceRow[] = [
  { name: 'https://acme.example/promotions', kind: 'website', status: 'waiting' },
  { name: 'q3-promos.pdf', kind: 'document', status: 'waiting' },
  {
    name: 'leovegas.com',
    kind: 'competitor',
    status: 'read',
    counts: { by_vertical: { casino: 7 }, unknown: 0 },
  },
];

describe('SourcesList', () => {
  const html = renderToStaticMarkup(
    <SourcesList rows={rows} verticals={['casino', 'live_casino']} />,
  );

  it('one row per source with its status', () => {
    expect(
      [...html.matchAll(/data-testid="source-row" data-status="(\w+)"/g)].map((m) => m[1]),
    ).toEqual(['waiting', 'waiting', 'read']);
    expect(text(html)).toContain('leovegas.com');
    expect(text(html)).toContain(copy.STATUS_LABEL.read);
    expect(text(html)).toContain(copy.STATUS_LABEL.waiting);
  });

  it('a waiting row shows no digit in its count slots, only a dash and the caption', () => {
    const row = '<li' + (html.split('<li')[1] ?? '');
    expect(text(row.replace(/https:\/\/acme\.example\/promotions/g, '')).match(/\d/)).toBeNull();
    expect(text(row)).toContain(copy.NOT_READ_YET);
    expect(text(row)).toContain('—');
  });

  it('a read row shows its count for a counted vertical and a dash for one it did not count', () => {
    const read = '<li' + (html.split('<li')[3] ?? '');
    expect(text(read)).toContain('7');
    expect(text(read)).toContain(copy.NOT_COUNTED);
    expect(text(read)).not.toContain(copy.NOT_READ_YET);
  });

  it('one count pill per active vertical, with its name, on a competitor row', () => {
    expect((html.match(/data-vertical="casino"/g) ?? []).length).toBe(1);
    expect((html.match(/data-vertical="live_casino"/g) ?? []).length).toBe(1);
  });

  it('an own source shows one promotion count once read, and a dash before (S10f)', () => {
    const own = renderToStaticMarkup(
      <SourcesList
        rows={[
          {
            name: 'https://acme.example/promotions',
            kind: 'website',
            status: 'read',
            promotions: 12,
          },
          { name: 'empty.pdf', kind: 'document', status: 'read', promotions: 0 },
          { name: 'later.pdf', kind: 'document', status: 'waiting' },
        ]}
        verticals={['casino', 'live_casino']}
      />,
    );
    const [web, empty, waiting] = own
      .split('<li')
      .slice(1)
      .map((r) => text(`<li${r}`));
    expect(web).toContain(copy.promotionsCount(12));
    // A file read with no promotion in it: a real zero, from the stored rows.
    expect(empty).toContain(copy.promotionsCount(0));
    expect(waiting).toContain('—');
    expect(waiting).toContain(copy.NOT_READ_YET);
    expect(waiting?.match(/\d/)).toBeNull();
    expect(own).not.toContain('data-vertical');
  });

  it('copy passes the forbidden claims', () => {
    expect(forbiddenClaimsIn(text(html))).toEqual([]);
    expect(forbiddenClaimsIn(text(renderToStaticMarkup(<SourcesEmpty />)))).toEqual([]);
    expect(
      forbiddenClaimsIn(
        Object.values(copy)
          .filter((v) => typeof v === 'string')
          .join(' '),
      ),
    ).toEqual([]);
  });
});

describe('SourcesEmpty', () => {
  it('is a plain line', () => {
    expect(text(renderToStaticMarkup(<SourcesEmpty />))).toContain(copy.NO_SOURCES);
  });
});
