import type { CoverageTable as Table } from '@betpromo/compare';
import type { ParsedPromotion } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ComparePromotions } from '@/data/compare-view.ts';
import type { LineDraft } from '@/data/line-drafts.ts';
import { CoverageTable, NAMES_SHOWN, generateSafely, orderLines } from './coverage-table.tsx';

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
      promotionIds: {},
    },
    {
      key: 'r2:spins',
      row: 'R2',
      form: 'free_spins',
      label: 'Free spins',
      cells: { you: 'covered', a: 'unknown', b: 'absent' },
      promotionIds: {},
    },
    {
      key: 'r3:cash',
      row: 'R3',
      form: 'cash',
      label: 'Cashback',
      cells: { you: 'covered', a: 'not_scanned', b: 'absent' },
      promotionIds: {},
    },
  ],
  gaps: ['r1:cash'],
  excluded: [{ id: 'b', label: 'beta.example', presence: 'absent' }],
  unplaced: { you: 2 },
} as unknown as Table;

const parsed = (name: string): ParsedPromotion => ({
  name,
  raw_text: `${name} text`,
  verticals: ['casino'],
  components: [],
});

/** `table` with the promotions behind its covered cells named, and the drawer's data for them. */
const named = {
  ...table,
  lines: table.lines.map((l, i) =>
    i === 0
      ? { ...l, promotionIds: { a: ['a-1', 'a-2'] } }
      : i === 1
        ? { ...l, promotionIds: { you: ['own-1'] } }
        : { ...l, promotionIds: {} },
  ),
} as unknown as Table;
const promotions: ComparePromotions = {
  you: { 'own-1': { id: 'own-1', name: 'Spins', promotion: parsed('Spins') } },
  a: {
    'a-1': { id: 'a-1', name: 'Match', promotion: parsed('Match'), status: 'active' },
    'a-2': { id: 'a-2', name: 'Reload', promotion: parsed('Reload'), status: 'active' },
  },
};

describe('CoverageTable', () => {
  const html = renderToStaticMarkup(<CoverageTable table={table} competitors={parties} />);
  const plain = text(html);

  it('headlines the vertical and names every column', () => {
    expect(plain).toContain('Casino lines');
    expect(plain).toContain('You');
    expect(plain).toContain('alpha.example');
    expect(plain).toContain('beta.example');
  });

  it("shows each line's vertical as its badge, next to the line name", () => {
    const rows = (html.match(/<tr[^>]*>.*?<\/tr>/g) ?? []).slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).toMatch(
        /<\/th><td data-column="vertical"[^>]*><span data-vertical="casino"[^>]*>casino<\/span><\/td>/,
      );
    }
    expect(html).toMatch(/<th scope="col"[^>]*>Line<\/th><th scope="col"[^>]*>Vertical<\/th>/);
  });

  it('renders an absent competitor as "no casino" in every cell, never a cross', () => {
    expect(html.match(/data-honesty="absent-vertical"[^>]*>no casino/g)).toHaveLength(3);
    expect(html).toContain('data-honesty="absent-vertical"');
    const betaCells = html.match(/data-party="b"[^>]*>.*?<\/td>/g) ?? [];
    expect(betaCells).toHaveLength(3);
    for (const c of betaCells) expect(c).not.toContain('data-cell=');
  });

  it('draws covered as a green "offered" dot badge and not covered as a red "no offer" one', () => {
    // Owner requests, 2026-12-08: dot badges replace the check and the cross. With no known
    // promotion behind a covered cell, no count is claimed.
    expect(html).toMatch(
      /aria-label="offers" data-cell="covered"[^>]*>.*?data-status="success".*?<\/span>offered<\/span>/,
    );
    expect(html).toMatch(
      /aria-label="does not offer" data-cell="not_covered"[^>]*>.*?data-status="danger".*?<\/span>no offer<\/span>/,
    );
    expect(html).not.toContain('lucide-check');
    expect(html).not.toContain('lucide-x');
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
    expect(plain).toContain('2 of your promotions could not be placed in a line');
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
    expect(one).toContain('1 of your promotions could not be placed in a line');
    expect(plain).toContain('2 of your promotions could not be placed in a line');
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

describe('CoverageTable marks that open promotions', () => {
  const html = renderToStaticMarkup(
    <CoverageTable table={named} competitors={parties} promotions={promotions} />,
  );
  const cell = (line: number, party: string): string =>
    (html.match(/<tr[^>]*>.*?<\/tr>/g) ?? [])
      .slice(1)
      [line]?.match(new RegExp(`data-party="${party}"[^>]*>.*?</td>`))?.[0] ?? '';

  it('makes a covered cell a link named by its party, its line and what it opens', () => {
    expect(cell(0, 'a')).toMatch(
      /<a[^>]*aria-label="alpha.example offers Deposit match, cash — show 2 promotions"[^>]*data-cell="covered"/,
    );
    expect(cell(1, 'you')).toMatch(/<a[^>]*aria-label="You offer Free spins — show promotion"/);
    // A green badge that counts the promotions behind the cell.
    expect(cell(0, 'a')).toMatch(
      /data-cell="covered"[^>]*>.*?data-status="success".*?<\/span>2 offers<\/a>/,
    );
    expect(cell(1, 'you')).toMatch(/data-cell="covered"[^>]*>.*?<\/span>1 offer<\/a>/);
  });

  it('names the first promotion right of the badge, then "+N" for the rest', () => {
    expect(cell(0, 'a')).toMatch(/<a[^>]*data-promotion-name="a-1"[^>]*>Match<\/a>/);
    expect(cell(0, 'a')).not.toContain('data-promotion-name="a-2"');
    expect(cell(0, 'a')).toMatch(/<a[^>]*data-promotion-more=""[^>]*>\+1<\/a>/);
    expect(cell(1, 'you')).toMatch(/data-promotion-name="own-1"[^>]*>Spins<\/a>/);
    expect(cell(1, 'you')).not.toContain('data-promotion-more');
    // Badge first, then the name, on one line (owner request, 2026-12-08, option B).
    expect(cell(0, 'a').indexOf('data-cell="covered"')).toBeLessThan(
      cell(0, 'a').indexOf('data-promotion-name'),
    );
  });

  it(`shows at most ${String(NAMES_SHOWN)} name, then "+N" for the whole list`, () => {
    const ids = ['a-1', 'a-2', 'a-3', 'a-4', 'a-5'];
    const many = {
      ...named,
      lines: named.lines.map((l, i) => (i === 0 ? { ...l, promotionIds: { a: ids } } : l)),
    } as unknown as Table;
    const all: ComparePromotions = {
      ...promotions,
      a: Object.fromEntries(
        ids.map((id) => [id, { id, name: `Promo ${id}`, promotion: parsed(`Promo ${id}`) }]),
      ),
    };
    const h = renderToStaticMarkup(
      <CoverageTable table={many} competitors={parties} promotions={all} />,
    );
    const first = (h.match(/<tr[^>]*>.*?<\/tr>/g) ?? [])[1] ?? '';
    const alpha = first.match(/data-party="a"[^>]*>.*?<\/td>/)?.[0] ?? '';
    expect(alpha.match(/data-promotion-name="/g)).toHaveLength(NAMES_SHOWN);
    expect(alpha).toMatch(/<a[^>]*data-promotion-more=""[^>]*>\+4<\/a>/);
  });

  it('keeps a covered cell plain when no promotion behind it is known', () => {
    expect(cell(2, 'you')).not.toMatch(/<(button|a)[ >]/);
    expect(cell(2, 'you')).toContain('aria-label="offers"');
  });

  it('never makes a cross, an absent, unknown or unscanned cell clickable', () => {
    expect(cell(0, 'you')).not.toMatch(/<(button|a)[ >]/);
    expect(cell(0, 'you')).toContain('does not offer');
    for (const line of [0, 1, 2]) expect(cell(line, 'b')).not.toMatch(/<(button|a)[ >]/);
    expect(cell(1, 'a')).not.toMatch(/<(button|a)[ >]/);
    expect(cell(2, 'a')).not.toMatch(/<(button|a)[ >]/);
  });

  it('opens nothing for You when no promotions were added', () => {
    const h = renderToStaticMarkup(
      <CoverageTable
        table={named}
        competitors={parties}
        promotions={promotions}
        youAdded={false}
      />,
    );
    const youCells = h.match(/data-party="you"[^>]*>.*?<\/td>/g) ?? [];
    for (const c of youCells) expect(c).not.toMatch(/<(button|a)[ >]/);
  });

  it('keeps the drawer closed: no detail in the page until a mark is clicked', () => {
    expect(html).not.toContain('Match text');
  });
});

describe('CoverageTable "Your draft" and Generate (backlog items 8 and 9)', () => {
  const draft: LineDraft = {
    id: '7',
    origin: { kind: 'common', vertical: 'casino', row: 'R2', form: 'free_spins', covered_by: 1 },
    promotion: parsed('Free spins drop'),
    reasons: [],
    report: undefined,
    createdAt: '2026-12-01T09:00:00.000Z',
  } as unknown as LineDraft;
  const generateDraft = () => Promise.resolve({ ok: false as const, message: 'no' });
  const html = renderToStaticMarkup(
    <CoverageTable
      table={table}
      competitors={parties}
      drafts={{ 'r2:spins': draft }}

      generateDraft={generateDraft}
    />,
  );
  const rowsOf = (h: string): string[] => (h.match(/<tr[^>]*>.*?<\/tr>/g) ?? []).slice(1);
  const draftCell = (h: string, line: number): string =>
    rowsOf(h)[line]?.match(/data-column="draft"[^>]*>.*?<\/td>/)?.[0] ?? '';

  it('puts the "Your draft" column after every competitor, then the status column', () => {
    const headers = (html.match(/<th scope="col"[^>]*>.*?<\/th>/g) ?? []).map((h) =>
      text(h).trim(),
    );
    expect(headers).toEqual([
      'Line',
      'Vertical',
      'You',
      'alpha.example',
      'beta.example',
      'Your draft',
      'Status',
    ]);
  });

  it("opens a line's newest draft from a link named by the draft and its line", () => {
    expect(draftCell(html, 1)).toMatch(
      /<a[^>]*aria-label="Free spins drop — your draft for Free spins"[^>]*>.*Free spins drop/,
    );
    expect(draftCell(html, 1)).toContain('href="/compare/casino/R2/free_spins?tab=draft"');
  });

  it('shows an em-dash, never a zero or a blank, where a line has no draft', () => {
    for (const line of [0, 2]) {
      const cell = draftCell(html, line);
      expect(cell).toContain('data-draft="none"');
      // The one em-dash convention (design brief §7a): a dash with a caption saying why.
      expect(cell).toContain('data-honesty="historic-value"');
      expect(cell).toContain('—');
      expect(text(cell)).toContain('no draft yet');
      expect(cell).not.toMatch(/>0</);
    }
  });

  it('offers Generate on gap rows only, named by the line', () => {
    expect(html.match(/aria-label="Generate a draft for [^"]*"/g)).toEqual([
      'aria-label="Generate a draft for Deposit match, cash"',
    ]);
    expect(draftCell(html, 0)).toMatch(/<button[^>]*>Generate<\/button>/);
  });

  it('offers no Generate on a gap line that already has a draft: nothing is drafted twice', () => {
    const h = renderToStaticMarkup(
      <CoverageTable
        table={table}
        competitors={parties}
        drafts={{ 'r1:cash': { ...draft, id: '9' } }}

        generateDraft={generateDraft}
      />,
    );
    expect(draftCell(h, 0)).toMatch(/data-draft="9"/);
    expect(draftCell(h, 0)).toMatch(/data-draft-line="r1:cash"/);
    expect(h).not.toContain('Generate a draft');
  });

  it('offers no Generate when there is nowhere to send it', () => {
    const h = renderToStaticMarkup(
      <CoverageTable table={table} competitors={parties} drafts={{}} />,
    );
    expect(h).toContain('Your draft');
    expect(h).not.toContain('Generate a draft');
  });

  it('adds no draft column when no drafts are given', () => {
    const h = renderToStaticMarkup(<CoverageTable table={table} competitors={parties} />);
    expect(h).not.toContain('Your draft');
    expect(h).not.toContain('data-column="draft"');
  });

  it('adds no draft column to a multi-product table: nothing is drafted for it', () => {
    const multi = { ...table, vertical: 'multi' } as unknown as Table;
    const h = renderToStaticMarkup(
      <CoverageTable
        table={multi}
        competitors={parties}
        drafts={{}}

        generateDraft={generateDraft}
      />,
    );
    expect(h).not.toContain('Your draft');
    expect(h).not.toContain('Generate a draft');
  });

  it('keeps the drawer closed: no draft detail in the page until a draft is opened', () => {
    expect(html).not.toContain('Open in generator');
  });
});

describe('generateSafely', () => {
  const line = { vertical: 'casino', row: 'deposit_offer', form: 'bonus' } as const;

  it('passes the result of the action through', async () => {
    const result = { ok: false as const, message: 'This line is not a gap any more.' };
    expect(await generateSafely(() => Promise.resolve(result), line)).toBe(result);
  });

  it('turns a failed call (network, signed out, an old page) into the plain failure message', async () => {
    expect(await generateSafely(() => Promise.reject(new Error('fetch failed')), line)).toEqual({
      ok: false,
      message: 'The draft could not be made. Reload the page and try again.',
    });
  });
});

describe('the table leads to the line page (S10h)', () => {
  const html = renderToStaticMarkup(
    <CoverageTable table={named} competitors={parties} promotions={promotions} />,
  );
  const rows = (html.match(/<tr[^>]*>.*?<\/tr>/g) ?? []).slice(1);

  it('lists gap lines first, keeping the order inside each group', () => {
    const lines = [
      { key: 'a', gap: false },
      { key: 'b', gap: true },
      { key: 'c', gap: false },
      { key: 'd', gap: true },
    ].map((l) => ({ ...table.lines[0], key: l.key })) as unknown as Table['lines'];
    expect(orderLines(lines, ['b', 'd']).map((l) => l.key)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('orders lines gap, then matched, then only you, keeping the order inside each group', () => {
    // Owner requests, 2026-12-03 and 2026-12-08.
    const line = (key: string, you: string, a: string) =>
      ({
        ...table.lines[0],
        key,
        cells: { you, a, b: 'absent' },
      }) as unknown as Table['lines'][number];
    const lines = [
      line('m1', 'covered', 'covered'),
      line('o1', 'covered', 'not_covered'),
      line('g1', 'not_covered', 'covered'),
      line('m2', 'covered', 'covered'),
      line('o2', 'covered', 'not_covered'),
    ];
    expect(orderLines(lines, ['g1']).map((l) => l.key)).toEqual(['g1', 'm1', 'm2', 'o1', 'o2']);
  });

  it('marks each row with its badge: gap, only you or matched (owner, 2026-12-03)', () => {
    const shared = {
      ...named,
      lines: [
        { ...named.lines[0], key: 's', cells: { you: 'covered', a: 'covered', b: 'absent' } },
        { ...named.lines[1], key: 'o', cells: { you: 'covered', a: 'not_covered', b: 'absent' } },
        { ...named.lines[0], key: 'g', cells: { you: 'not_covered', a: 'covered', b: 'absent' } },
      ],
      gaps: ['g'],
    } as unknown as Table;
    const h = renderToStaticMarkup(<CoverageTable table={shared} competitors={parties} />);
    const badgeOf = (key: string) =>
      (h.match(new RegExp(`<tr[^>]*data-line="${key}"[^>]*>.*?</tr>`)) ?? [''])[0].match(
        /data-line-badge="(\w+)"[^>]*>([^<]+)</,
      );
    expect(badgeOf('g')?.slice(1)).toEqual(['gap', 'gap']);
    expect(badgeOf('o')?.slice(1)).toEqual(['only_you', 'only you']);
    expect(badgeOf('s')?.slice(1)).toEqual(['matched', 'matched']);
    expect([...h.matchAll(/data-line="(\w+)"/g)].map((m) => m[1])).toEqual(['g', 's', 'o']);
  });

  it("puts each line's status badge in the row's last cell, not beside its name", () => {
    // Owner request, 2026-12-08: the landing page's table look.
    for (const row of rows.filter((r) => r.includes('data-line-badge'))) {
      expect(row).toMatch(
        /<td data-column="status"[^>]*><span data-line-badge="\w+"[^>]*>[^<]+<\/span><\/td><\/tr>$/,
      );
      expect(row.match(/<th scope="row".*?<\/th>/)?.[0]).not.toContain('data-line-badge');
    }
  });

  it('tints a gap row light yellow and a line only you cover light green', () => {
    expect(rows[0]).toMatch(/<tr[^>]*bg-warning-subtle/);
    expect(rows[1]).toMatch(/<tr[^>]*bg-success-subtle/);
    expect(rows[2]).toMatch(/<tr[^>]*bg-success-subtle/);
  });

  it('leaves a line you and a competitor both cover without a tint (owner, 2026-12-02)', () => {
    const shared = {
      ...named,
      lines: [
        { ...named.lines[0], key: 's', cells: { you: 'covered', a: 'covered', b: 'absent' } },
      ],
      gaps: [],
    } as unknown as Table;
    const h = renderToStaticMarkup(<CoverageTable table={shared} competitors={parties} />);
    const row = (h.match(/<tr[^>]*data-line="s"[^>]*>/) ?? [''])[0];
    expect(row).not.toContain('bg-success-subtle');
    expect(row).not.toContain('bg-warning-subtle');
  });

  it('names the promotions that could not be placed in a line (second user test)', () => {
    const h = text(
      renderToStaticMarkup(
        <CoverageTable
          table={{ ...named, unplaced: { you: 1 }, unplacedIds: { you: ['own-1'] } } as Table}
          competitors={parties}
          promotions={promotions}
        />,
      ),
    );
    expect(h).toContain('1 of your promotions could not be placed in a line: Spins');
  });

  it('opens an unplaced promotion from its name (third user test)', () => {
    const html = renderToStaticMarkup(
      <CoverageTable
        table={
          {
            ...named,
            unplaced: { you: 1, a: 2 },
            unplacedIds: { you: ['own-1'], a: ['a-1'] },
          } as Table
        }
        competitors={parties}
        promotions={promotions}
      />,
    );
    expect(html).toMatch(/<button[^>]*data-unplaced="own-1"[^>]*>Spins<\/button>/);
    expect(text(html)).toContain(
      '2 promotions of alpha.example could not be placed in a line: Match',
    );
  });

  it("links the line's name to its page", () => {
    expect(rows[0]).toContain('href="/compare/casino/R1/cash"');
  });

  it("links a check and each promotion name to the party's tab of the line page", () => {
    const tag = (row: string | undefined, attr: string): string =>
      row?.match(new RegExp(`<a[^>]*${attr}[^>]*>`))?.[0] ?? '';
    expect(tag(rows[0], 'data-cell="covered"')).toContain('href="/compare/casino/R1/cash?tab=a"');
    expect(tag(rows[0], 'data-promotion-name="a-1"')).toContain(
      'href="/compare/casino/R1/cash?tab=a"',
    );
    expect(rows[1]).toMatch(/href="\/compare\/casino\/R2\/free_spins\?tab=you"/);
  });

  it('opens no drawer: the drawers are gone', () => {
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain('data-slot="sheet');
  });
});
