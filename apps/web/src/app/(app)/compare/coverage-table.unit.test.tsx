import type { CoverageTable as Table } from '@betpromo/compare';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CoverageTable } from './coverage-table.tsx';

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const parties = [
  { id: 'a', label: 'alpha.example' },
  { id: 'b', label: 'beta.example' },
];

const table: Table = {
  vertical: 'casino',
  lines: [
    {
      key: 'r1:cash',
      row: 'R1',
      form: 'cash',
      label: 'Deposit match, cash',
      cells: { you: 'not_covered', a: 'covered', b: 'absent' },
    },
    {
      key: 'r2:spins',
      row: 'R2',
      form: 'free_spins',
      label: 'Free spins',
      cells: { you: 'covered', a: 'unknown', b: 'absent' },
    },
    {
      key: 'r3:cash',
      row: 'R3',
      form: 'cash',
      label: 'Cashback',
      cells: { you: 'covered', a: 'not_scanned', b: 'absent' },
    },
  ],
  gaps: ['r1:cash'],
  excluded: [{ id: 'b', label: 'beta.example', presence: 'absent' }],
  unplaced: { you: 2 },
} as unknown as Table;

describe('CoverageTable', () => {
  const html = renderToStaticMarkup(<CoverageTable table={table} competitors={parties} />);
  const plain = text(html);

  it('headlines the vertical and names every column', () => {
    expect(plain).toContain('Casino lines');
    expect(plain).toContain('You');
    expect(plain).toContain('alpha.example');
    expect(plain).toContain('beta.example');
  });

  it('renders an absent competitor as "no casino" in every cell, never a cross', () => {
    expect(html.match(/data-honesty="absent-vertical"[^>]*>no casino/g)).toHaveLength(3);
    expect(html).toContain('data-honesty="absent-vertical"');
    const betaCells = html.match(/data-party="b"[^>]*>.*?<\/td>/g) ?? [];
    expect(betaCells).toHaveLength(3);
    for (const c of betaCells) expect(c).not.toContain('data-cell=');
  });

  it('draws covered as a green check and not covered as a red cross, labelled', () => {
    expect(html).toMatch(/aria-label="offers" data-cell="covered" class="[^"]*text-success/);
    expect(html).toMatch(
      /aria-label="does not offer" data-cell="not_covered" class="[^"]*text-danger/,
    );
    expect(html).toContain('lucide-check');
    expect(html).toContain('lucide-x');
    expect(html).not.toMatch(/[●○]/);
  });

  it('shows unknown and not scanned as text', () => {
    expect(plain).toContain('not confirmed');
    expect(plain).toContain('not scanned yet');
  });

  it('marks a gap line with the text "gap"', () => {
    expect(html).toMatch(/Deposit match, cash[^]*?>gap</);
    expect(html.match(/>gap</g)).toHaveLength(1);
  });

  it('shows the summary, naming the excluded competitor', () => {
    expect(plain).toContain('1 real gap.');
    expect(plain).toContain('beta.example excluded');
  });

  it('says how many promotions could not be placed', () => {
    expect(plain).toContain('2 promotions of You could not be placed in a line');
  });

  it('omits the unplaced sentence when nothing is unplaced', () => {
    const none = renderToStaticMarkup(
      <CoverageTable table={{ ...table, unplaced: {} }} competitors={parties} />,
    );
    expect(none).not.toContain('could not be placed');
  });

  it('claims nothing for You when no promotions were added', () => {
    const h = renderToStaticMarkup(
      <CoverageTable table={table} competitors={parties} youAdded={false} />,
    );
    const youCells = h.match(/data-party="you"[^>]*>.*?<\/td>/g) ?? [];
    expect(youCells).toHaveLength(3);
    for (const c of youCells) {
      expect(c).toContain('not added yet');
      expect(c).not.toContain('data-cell=');
    }
    expect(h).toContain('aria-label="offers"');
    expect(h).toContain('no casino');
  });

  it('prints no summary when no promotions were added: nothing was compared, so no "No gaps."', () => {
    const empty = { ...table, gaps: [], excluded: [] };
    const h = text(
      renderToStaticMarkup(<CoverageTable table={empty} competitors={parties} youAdded={false} />),
    );
    expect(h).not.toContain('No gaps');
    expect(h).not.toContain('real gap');
    expect(
      text(renderToStaticMarkup(<CoverageTable table={empty} competitors={parties} />)),
    ).toContain('No gaps.');
  });

  it('uses the singular for one unplaced promotion and the plural otherwise', () => {
    const one = text(
      renderToStaticMarkup(
        <CoverageTable table={{ ...table, unplaced: { you: 1 } }} competitors={parties} />,
      ),
    );
    expect(one).toContain('1 promotion of You could not be placed in a line');
    expect(plain).toContain('2 promotions of You could not be placed in a line');
  });

  it('shows "not placed" for You, never a cross, where your promotions could not be placed', () => {
    const unplacedOnly = {
      ...table,
      youState: 'unplaced_only',
      gaps: [],
      lines: table.lines.map((l) => ({ ...l, cells: { ...l.cells, you: 'not_placed' } })),
    } as unknown as Table;
    const h = renderToStaticMarkup(<CoverageTable table={unplacedOnly} competitors={parties} />);
    const youCells = h.match(/data-party="you"[^>]*>.*?<\/td>/g) ?? [];
    expect(youCells).toHaveLength(3);
    for (const c of youCells) {
      expect(c).toContain('not placed');
      expect(c).not.toContain('data-cell=');
    }
    expect(h).not.toContain('>gap<');
    expect(text(h)).not.toContain('No gaps.');
    expect(text(h)).toContain('Gaps not counted');
  });
});
