import { parsedPromotionInputSchema, type Vertical } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import type { Sheet } from './grid.ts';
import { previewSheets, sheetPromotions } from './sheet-promotions.ts';

const MVP: ReadonlySet<Vertical> = new Set<Vertical>(['casino', 'live_casino', 'multi']);

const csv = (...rows: string[][]): Sheet => ({ rows });

/** A copy of `object` without `key`. */
function without(object: object | undefined, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(object ?? {}).filter(([k]) => k !== key));
}

function read(sheets: readonly Sheet[], mapping?: Parameters<typeof previewSheets>[1]) {
  const result = sheetPromotions(sheets, {
    verticals: MVP,
    ...(mapping === undefined ? {} : { mapping }),
  });
  if (!result.ok) throw new Error(`expected a read, got: ${result.reason}`);
  return result;
}

describe('sheetPromotions', () => {
  it('turns one row into a one-component promotion with verbatim raw_text', () => {
    const { promotions, report } = read([
      csv(
        ['Name', 'Product', 'Free spins', 'Max win', 'Wagering'],
        ['Spins Friday', 'Casino', '50', '', '35x'],
      ),
    ]);
    expect(promotions).toStrictEqual([
      {
        promotion: {
          name: 'Spins Friday',
          raw_text: 'Name: Spins Friday\nProduct: Casino\nFree spins: 50\nWagering: 35x',
          components: [
            { vertical: 'casino', logic: {}, spins_count: 50, wagering_requirement: 35 },
          ],
          verticals: ['casino'],
        },
        sources: [{ row: 2 }],
      },
    ]);
    expect(report.notRead).toEqual([]);
    expect(report.rejected).toEqual([]);
    expect(report.droppedVerticals).toEqual([]);
  });

  it('keeps a cell of a column that has a header but is not mapped in raw_text', () => {
    const { promotions } = read([
      csv(['Name', 'Product', 'Notes'], ['Spins Friday', 'Casino', 'Fridays only']),
    ]);
    expect(promotions[0]?.promotion.raw_text).toBe(
      'Name: Spins Friday\nProduct: Casino\nNotes: Fridays only',
    );
  });

  it('groups rows with the same name (words, case ignored) into one promotion, in row order', () => {
    const { promotions } = read([
      csv(
        ['Name', 'Product', 'Wagering'],
        ['Welcome Package', 'Casino', '35x'],
        ['welcome  package', 'Live casino', '10x'],
      ),
    ]);
    expect(promotions).toHaveLength(1);
    const [only] = promotions;
    expect(only?.promotion.name).toBe('Welcome Package');
    expect(only?.promotion.components).toStrictEqual([
      { vertical: 'casino', logic: {}, wagering_requirement: 35 },
      { vertical: 'live_casino', logic: {}, wagering_requirement: 10 },
    ]);
    expect(only?.promotion.raw_text).toBe(
      'Name: Welcome Package\nProduct: Casino\nWagering: 35x\n' +
        'Name: welcome  package\nProduct: Live casino\nWagering: 10x',
    );
    expect(only?.sources).toEqual([{ row: 2 }, { row: 3 }]);
  });

  it('groups the same name across sheets, in sheet order', () => {
    const { promotions } = read([
      {
        name: 'Casino',
        rows: [
          ['Name', 'Product'],
          ['Welcome Package', 'Casino'],
        ],
      },
      {
        name: 'Live',
        rows: [
          ['Name', 'Product'],
          ['Welcome Package', 'Live casino'],
        ],
      },
    ]);
    expect(promotions).toHaveLength(1);
    expect(promotions[0]?.sources).toEqual([
      { sheet: 'Casino', row: 2 },
      { sheet: 'Live', row: 2 },
    ]);
    expect(promotions[0]?.promotion.components.map((c) => c.vertical)).toEqual([
      'casino',
      'live_casino',
    ]);
  });

  it('rejects a promotion whose rows state different promotion-level values', () => {
    const { promotions, report } = read([
      csv(
        ['Name', 'Product', 'Min deposit'],
        ['Welcome Package', 'Casino', '£10'],
        ['Welcome Package', 'Live casino', '£20'],
        ['Spins Friday', 'Casino', '£10'],
      ),
    ]);
    expect(report.rejected).toEqual([
      'Welcome Package: min_deposit differs between rows 2 (£10) and 3 (£20)',
    ]);
    expect(promotions.map((p) => p.promotion.name)).toEqual(['Spins Friday']);
  });

  it('names the sheets when conflicting rows are on different sheets', () => {
    const { report } = read([
      {
        name: 'Casino',
        rows: [
          ['Name', 'Product', 'Min deposit'],
          ['Welcome', 'Casino', '£10'],
        ],
      },
      {
        name: 'Live',
        rows: [
          ['Name', 'Product', 'Min deposit'],
          ['Welcome', 'Live', '£20'],
        ],
      },
    ]);
    expect(report.rejected).toEqual([
      'Welcome: min_deposit differs between Casino row 2 (£10) and Live row 2 (£20)',
    ]);
  });

  it('asks for the product when the sheet has no product column, and reads with the user statement', () => {
    const sheet = csv(['Name', 'Free spins'], ['Spins Friday', '50']);
    const failed = sheetPromotions([sheet], { verticals: MVP });
    expect(failed).toMatchObject({
      ok: false,
      reason: 'say which product these promotions are for: the sheet has no product column',
    });
    expect(failed.report.mappings[0]?.problem).toBe(
      'say which product these promotions are for: the sheet has no product column',
    );

    const { promotions } = read([sheet], { '': { vertical: 'casino' } });
    expect(promotions[0]?.promotion.components).toStrictEqual([
      { vertical: 'casino', logic: {}, spins_count: 50 },
    ]);
    expect(promotions[0]?.promotion.raw_text).toBe('Name: Spins Friday\nFree spins: 50');
  });

  it('drops a component outside the active verticals and counts it', () => {
    const { promotions, report } = read([
      csv(['Name', 'Product'], ['Acca Boost', 'Sports'], ['Spins Friday', 'Casino']),
    ]);
    expect(promotions.map((p) => p.promotion.name)).toEqual(['Spins Friday']);
    expect(report.droppedVerticals).toEqual(['row 2: sports']);
    expect(report.rejected).toEqual([]);
  });

  it('keeps the in-scope components of a promotion and counts the dropped one', () => {
    const { promotions, report } = read([
      csv(['Name', 'Product'], ['Welcome', 'Casino'], ['Welcome', 'Sportsbook']),
    ]);
    expect(promotions[0]?.promotion.components.map((c) => c.vertical)).toEqual(['casino']);
    expect(promotions[0]?.sources).toEqual([{ row: 2 }, { row: 3 }]);
    expect(report.droppedVerticals).toEqual(['row 3: sports']);
  });

  it('rejects a row without a name and never merges it into its neighbours', () => {
    const { promotions, report } = read([
      csv(
        ['Name', 'Product', 'Free spins'],
        ['Spins Friday', 'Casino', '10'],
        ['', 'Casino', '20'],
        ['Spins Friday', 'Casino', '30'],
      ),
    ]);
    expect(report.rejected).toEqual(['row 3: no promotion name']);
    expect(promotions).toHaveLength(1);
    expect(promotions[0]?.sources).toEqual([{ row: 2 }, { row: 4 }]);
    expect(promotions[0]?.promotion.components.map((c) => c.spins_count)).toEqual([10, 30]);
  });

  it('does not read a row that holds only a name, even with a product stated by the user', () => {
    const { promotions, report } = read(
      [
        csv(
          ['Name', 'Free spins', 'Notes'],
          ['Spins Friday', '50', ''],
          ['All offers subject to T&Cs', '', ''],
        ),
      ],
      { '': { vertical: 'casino' } },
    );
    expect(promotions.map((p) => p.promotion.name)).toEqual(['Spins Friday']);
    expect(report.rejected).toEqual(['row 3: only a name, no promotion values']);
  });

  it('a section-title row inside the data does not reject its neighbours', () => {
    const { promotions, report } = read([
      {
        name: 'Casino',
        rows: [
          ['Name', 'Product', 'Free spins'],
          ['Welcome Package', '', ''],
          ['Welcome Package', 'Casino', '50'],
          ['Spins Friday', 'Casino', '20'],
        ],
      },
    ]);
    expect(promotions.map((p) => p.promotion.name)).toEqual(['Welcome Package', 'Spins Friday']);
    expect(promotions[0]?.sources).toEqual([{ sheet: 'Casino', row: 3 }]);
    expect(report.rejected).toEqual(['Casino row 2: only a name, no promotion values']);
  });

  it('skips empty rows silently', () => {
    const { promotions, report } = read([
      csv(['Name', 'Product'], ['', ''], ['Spins Friday', 'Casino']),
    ]);
    expect(report.rejected).toEqual([]);
    expect(promotions[0]?.sources).toEqual([{ row: 3 }]);
  });

  it('rejects a row with an unknown product and reads the rest', () => {
    const { promotions, report } = read([
      csv(['Name', 'Product'], ['Spins Friday', 'Slots & more'], ['Live Drops', 'Live']),
    ]);
    expect(report.rejected).toEqual(["row 2: unknown product 'Slots & more'"]);
    expect(promotions.map((p) => p.promotion.name)).toEqual(['Live Drops']);
  });

  it('rejects the whole promotion when one of its rows is rejected, never a partial offer', () => {
    const { promotions, report } = read([
      csv(
        ['Name', 'Product', 'Free spins'],
        ['Welcome Package', 'Casino', '10'],
        ['Welcome Package', 'Sportz', '20'],
        ['welcome package', '', '30'],
        ['Spins Friday', 'Casino', '5'],
      ),
    ]);
    expect(promotions.map((p) => p.promotion.name)).toEqual(['Spins Friday']);
    expect(report.rejected).toEqual([
      "row 3: unknown product 'Sportz'",
      'row 4: no product',
      'Welcome Package: not read because row 3, row 4 were rejected',
    ]);
  });

  it('names the one rejected row of a promotion', () => {
    const { promotions, report } = read([
      csv(['Name', 'Product'], ['Welcome Package', 'Casino'], ['Welcome Package', 'Sportz']),
    ]);
    expect(promotions).toEqual([]);
    expect(report.rejected).toEqual([
      "row 3: unknown product 'Sportz'",
      'Welcome Package: not read because row 3 was rejected',
    ]);
  });

  it('labels a mapped column with no header by its letter, in raw_text and in reports', () => {
    const mapping = {
      '': {
        columns: {
          2: { kind: 'component', field: 'wagering_requirement' },
          3: { kind: 'component', field: 'spins_count' },
        },
      },
    } as const;
    const { promotions, report } = read(
      [csv(['Name', 'Product', '', ''], ['Spins Friday', 'Casino', '35x', 'many'])],
      mapping,
    );
    expect(promotions[0]?.promotion.raw_text).toBe(
      'Name: Spins Friday\nProduct: Casino\nColumn C: 35x\nColumn D: many',
    );
    expect(promotions[0]?.promotion.components[0]?.wagering_requirement).toBe(35);
    expect(report.notRead).toEqual(["row 2, Column D: 'many'"]);
  });

  it('fails the sheet, without a crash, when an override maps a column to an unreadable field', () => {
    const result = sheetPromotions(
      [csv(['Name', 'Product', 'Contribution'], ['Spins Friday', 'Casino', 'Slots 100%'])],
      {
        verticals: MVP,
        mapping: { '': { columns: { 2: { kind: 'component', field: 'game_contribution' } } } },
      },
    );
    expect(result).toMatchObject({
      ok: false,
      reason: 'column C: game_contribution cannot be read from a cell',
    });
  });

  it('reads a mapped column past the end of the header row', () => {
    const { promotions } = read([csv(['Name', 'Product'], ['Spins Friday', 'Casino', '35x'])], {
      '': { columns: { 2: { kind: 'component', field: 'wagering_requirement' } } },
    });
    expect(promotions[0]?.promotion.raw_text).toBe(
      'Name: Spins Friday\nProduct: Casino\nColumn C: 35x',
    );
    expect(promotions[0]?.promotion.components[0]?.wagering_requirement).toBe(35);
  });

  it.each([
    ['casino', 'casino'],
    ['Slots', 'casino'],
    ['Live Casino', 'live_casino'],
    ['LIVE', 'live_casino'],
    ['Sports', 'sports'],
    ['sportsbook', 'sports'],
    ['Betting', 'sports'],
    ['Poker', 'poker'],
    ['bingo', 'bingo'],
    ['Virtuals', 'virtuals'],
    ['Multi', 'multi'],
    ['All', 'multi'],
  ])('reads the product %s as %s', (cell, vertical) => {
    const all: ReadonlySet<Vertical> = new Set<Vertical>([
      'sports',
      'casino',
      'live_casino',
      'poker',
      'bingo',
      'virtuals',
      'multi',
    ]);
    const result = sheetPromotions([csv(['Name', 'Product'], ['Offer', cell])], {
      verticals: all,
    });
    expect(result.ok && result.promotions[0]?.promotion.components[0]?.vertical).toBe(vertical);
  });

  it('leaves out a cell it cannot read and lists it as not read', () => {
    const { promotions, report } = read([
      csv(['Name', 'Product', 'Wagering'], ['Spins Friday', 'Casino', 'see terms']),
    ]);
    expect(promotions[0]?.promotion.components).toStrictEqual([{ vertical: 'casino', logic: {} }]);
    expect(promotions[0]?.promotion.raw_text).toContain('Wagering: see terms');
    expect(report.notRead).toEqual(["row 2, Wagering: 'see terms'"]);
  });

  it("reads a count cell's unit word only when it is the field's own unit", () => {
    const { promotions, report } = read([
      csv(
        ['Name', 'Product', 'Expiry days', 'Free spins'],
        ['Spins Friday', 'Casino', '7 days', '50 spins'],
        ['Spins Monday', 'Casino', '48 hours', '50 days'],
      ),
    ]);
    expect(promotions.map((p) => p.promotion.components)).toStrictEqual([
      [{ vertical: 'casino', logic: {}, expiry_days: 7, spins_count: 50 }],
      [{ vertical: 'casino', logic: {} }],
    ]);
    expect(report.notRead).toEqual([
      "row 3, Expiry days: '48 hours'",
      "row 3, Free spins: '50 days'",
    ]);
  });

  it('reads a line break inside a cell as a list break, and as a space in raw_text', () => {
    const { promotions } = read([
      csv(
        ['Name', 'Product', 'Eligible\ngames'],
        ['Spins Friday', 'Casino', 'Starburst\nBook of Dead'],
      ),
    ]);
    expect(promotions[0]?.promotion.components[0]?.eligible_games).toEqual([
      'Starburst',
      'Book of Dead',
    ]);
    expect(promotions[0]?.promotion.raw_text).toBe(
      'Name: Spins Friday\nProduct: Casino\nEligible games: Starburst Book of Dead',
    );
  });

  it('keeps a not-read line on one line when the header or cell holds a line break', () => {
    const { report } = read([
      csv(['Name', 'Product', 'Expiry\ndays'], ['Spins Friday', 'Casino', 'see\rterms']),
    ]);
    expect(report.notRead).toEqual(["row 2, Expiry days: 'see terms'"]);
  });

  it('names the sheet in report lines of a named sheet', () => {
    const { report } = read([
      {
        name: 'Casino',
        rows: [
          ['Name', 'Product', 'Wagering'],
          ['', 'Casino', ''],
          ['Spins', 'Casino', 'lots'],
        ],
      },
    ]);
    expect(report.rejected).toEqual(['Casino row 2: no promotion name']);
    expect(report.notRead).toEqual(["Casino row 3, Wagering: 'lots'"]);
  });

  describe('currency', () => {
    it('takes the currency stated by the money values when they agree', () => {
      const { promotions } = read([
        csv(
          ['Name', 'Product', 'Min deposit', 'Max bonus'],
          ['Welcome', 'Casino', '£10', '£100'],
          ['Welcome', 'Live casino', '', 'GBP 50'],
        ),
      ]);
      expect(promotions[0]?.promotion).toMatchObject({ min_deposit: 10, currency: 'GBP' });
      expect(promotions[0]?.promotion.components.map((c) => c.max_bonus)).toEqual([100, 50]);
    });

    it('takes the currency from a money header unit', () => {
      const { promotions } = read([
        csv(['Name', 'Product', 'Max win (EUR)'], ['Spins Friday', 'Casino', '500']),
      ]);
      expect(promotions[0]?.promotion.currency).toBe('EUR');
      expect(promotions[0]?.promotion.components[0]?.max_win).toBe(500);
    });

    it('rejects a promotion whose money values state different currencies, naming both', () => {
      const { promotions, report } = read([
        csv(
          ['Name', 'Product', 'Min deposit', 'Max win'],
          ['Welcome', 'Casino', '£10', ''],
          ['Welcome', 'Live casino', '', '€500'],
        ),
      ]);
      expect(promotions).toEqual([]);
      expect(report.rejected).toEqual([
        'Welcome: currencies differ: GBP (row 2, Min deposit) and EUR (row 3, Max win)',
      ]);
    });

    it('does not read a money cell whose currency contradicts the currency column', () => {
      const { promotions, report } = read([
        csv(['Name', 'Product', 'Currency', 'Min deposit'], ['Welcome', 'Casino', 'EUR', '£10']),
      ]);
      expect(promotions[0]?.promotion.currency).toBe('EUR');
      expect(promotions[0]?.promotion).not.toHaveProperty('min_deposit');
      expect(report.notRead).toEqual(["row 2, Min deposit: '£10'"]);
    });

    it('keeps a money cell that agrees with the currency column', () => {
      const { promotions, report } = read([
        csv(['Name', 'Product', 'Currency', 'Min deposit'], ['Welcome', 'Casino', 'GBP', '£10']),
      ]);
      expect(promotions[0]?.promotion).toMatchObject({ min_deposit: 10, currency: 'GBP' });
      expect(report.notRead).toEqual([]);
    });

    it("checks money cells against the currency column of the promotion's other rows", () => {
      const { promotions, report } = read([
        csv(
          ['Name', 'Product', 'Currency', 'Max win'],
          ['Welcome', 'Casino', 'GBP', '£100'],
          ['Welcome', 'Live casino', '', '€500'],
        ),
      ]);
      expect(promotions[0]?.promotion.currency).toBe('GBP');
      expect(promotions[0]?.promotion.components.map((c) => c.max_win)).toEqual([100, undefined]);
      expect(report.notRead).toEqual(["row 3, Max win: '€500'"]);
    });

    it('omits the currency when no value states one', () => {
      const { promotions, report } = read([
        csv(['Name', 'Product', 'Min deposit'], ['Welcome', 'Casino', '10']),
      ]);
      expect(promotions[0]?.promotion.min_deposit).toBe(10);
      expect(promotions[0]?.promotion).not.toHaveProperty('currency');
      expect(report.notRead).toEqual([]);
    });

    it('does not read the currency when a money value is written in $, and keeps the amounts', () => {
      const { promotions, report } = read([
        csv(['Name', 'Product', 'Min deposit', 'Max win'], ['Welcome', 'Casino', '£10', '$50']),
      ]);
      expect(promotions[0]?.promotion.min_deposit).toBe(10);
      expect(promotions[0]?.promotion.components[0]?.max_win).toBe(50);
      expect(promotions[0]?.promotion).not.toHaveProperty('currency');
      expect(report.notRead).toEqual([
        "Welcome: currency not read: '$' does not say which currency",
      ]);
    });

    it('does not read a $ cell when a currency column states the currency', () => {
      const { promotions, report } = read([
        csv(['Name', 'Product', 'Currency', 'Max win'], ['Welcome', 'Casino', 'CAD', '$50']),
      ]);
      expect(promotions[0]?.promotion.currency).toBe('CAD');
      expect(promotions[0]?.promotion.components[0]).not.toHaveProperty('max_win');
      expect(report.notRead).toEqual(["row 2, Max win: '$50'"]);
    });

    it('does not read a $ cell under a header with a currency unit', () => {
      const { promotions, report } = read([
        csv(['Name', 'Product', 'Max win (EUR)'], ['Spins Friday', 'Casino', '$500']),
      ]);
      expect(promotions[0]?.promotion.components[0]).not.toHaveProperty('max_win');
      expect(promotions[0]?.promotion).not.toHaveProperty('currency');
      expect(report.notRead).toEqual(["row 2, Max win (EUR): '$500'"]);
    });

    it('does not read a money cell whose currency contradicts its header', () => {
      const { promotions, report } = read([
        csv(['Name', 'Product', 'Max win (EUR)'], ['Spins Friday', 'Casino', '£500']),
      ]);
      expect(promotions[0]?.promotion.components[0]).not.toHaveProperty('max_win');
      expect(report.notRead).toEqual(["row 2, Max win (EUR): '£500'"]);
    });
  });

  it('reports a schema rejection with the promotion name', () => {
    const { promotions, report } = read([
      csv(
        ['Name', 'Product', 'Start date', 'End date'],
        ['Spins', 'Casino', '2026-12-31', '2026-12-01'],
      ),
    ]);
    expect(promotions).toEqual([]);
    expect(report.rejected).toHaveLength(1);
    expect(report.rejected[0]).toMatch(/^Spins: /);
    // The reason names the fields the schema refused: the two dates.
    expect(report.rejected[0]).toMatch(/starts_on/);
    expect(report.rejected[0]).toMatch(/ends_on/);
  });

  it('returns only promotions that pass the domain schema, with raw_text lines from the document', () => {
    const header = [
      'Promotion',
      'Product',
      'Min deposit (£)',
      'New customers only',
      'Restricted countries',
      'Start date',
      'End date',
      'Terms link',
      'Free spins',
      'Spin value',
      'Wagering',
      'Max win',
      'Match %',
      'Notes',
    ];
    const rows = [
      header,
      [
        'Welcome',
        'Casino',
        '10',
        'Yes',
        'FR, DE',
        '2026-12-01',
        '2026-12-31',
        'https://x.test/t',
        '50',
        '0.10',
        '35x',
        '£100',
        '100%',
        'new',
      ],
      ['welcome', 'Live casino', '10', 'Yes', '', '', '', '', '', '', '10x', '', '', ''],
      ['Spins Friday', 'Slots', '', 'No', '', '', '', '', '20', '', 'none', '', '', ''],
    ];
    const { promotions } = read([csv(...rows)]);
    expect(promotions.map((p) => p.promotion.name)).toEqual(['Welcome', 'Spins Friday']);

    const documentLines = new Set(
      rows.slice(1).flatMap((row) => row.map((cell, i) => `${header[i]}: ${cell}`)),
    );
    for (const { promotion } of promotions) {
      const input = without(promotion, 'verticals');
      expect(parsedPromotionInputSchema.safeParse(input).success).toBe(true);
      for (const line of promotion.raw_text.split('\n')) expect(documentLines).toContain(line);
    }
  });

  it('fails with the first sheet problem when no sheet can be read', () => {
    const result = sheetPromotions(
      [
        { name: 'Notes', rows: [['Read me'], ['Nothing here']] },
        {
          name: 'Offers',
          rows: [
            ['Name', 'Name'],
            ['A', 'B'],
          ],
        },
      ],
      { verticals: MVP },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/^no header row found in the first 20 rows/);
    expect(result.reason).toBe(result.report.mappings[0]?.problem);
    expect(result.report.mappings[1]?.problem).toBe('columns A and B both map to name');
  });

  it('reads a good sheet next to a sheet with a problem and keeps the problem', () => {
    const { promotions, report } = read([
      { name: 'Notes', rows: [['Read me']] },
      {
        name: 'Offers',
        rows: [
          ['Name', 'Product'],
          ['Spins Friday', 'Casino'],
        ],
      },
    ]);
    expect(promotions[0]?.sources).toEqual([{ sheet: 'Offers', row: 2 }]);
    expect(report.mappings.map((m) => m.problem !== undefined)).toEqual([true, false]);
    expect(report.rejected).toHaveLength(1);
    expect(report.rejected[0]).toMatch(/^sheet Notes was not read: no header row found/);
  });

  it('rejects a promotion that also has rows on a sheet that was not read', () => {
    const { promotions, report } = read([
      {
        name: 'Casino',
        rows: [
          ['Name', 'Product', 'Free spins'],
          ['Welcome Package', 'Casino', '50'],
          ['Spins Friday', 'Casino', '20'],
        ],
      },
      {
        name: 'Live',
        rows: [
          ['Name', 'Free spins'],
          ['welcome package', '10'],
        ],
      },
    ]);
    expect(promotions.map((p) => p.promotion.name)).toEqual(['Spins Friday']);
    expect(report.rejected).toEqual([
      'Welcome Package: not read because sheet Live was not read: ' +
        'say which product these promotions are for: the sheet has no product column',
    ]);
  });
});

describe('previewSheets', () => {
  it('returns the first 10 rows and the mapping sheetPromotions uses', () => {
    const rows = [
      ['Name', 'Product', 'Wagering'],
      ...Array.from({ length: 11 }, (_, i) => [`Offer ${i + 1}`, 'Casino', '35x']),
    ];
    const sheets = [csv(...rows)];
    const [preview] = previewSheets(sheets);
    expect(preview?.firstRows).toEqual(rows.slice(0, 10));
    const mapping = without(preview, 'firstRows');
    expect(mapping).toEqual(read(sheets).report.mappings[0]);
  });

  it('shows the missing product problem, and applies the override', () => {
    const sheets = [csv(['Name', 'Free spins'], ['Spins Friday', '50'])];
    expect(previewSheets(sheets)[0]?.problem).toBe(
      'say which product these promotions are for: the sheet has no product column',
    );
    const [preview] = previewSheets(sheets, { '': { vertical: 'casino' } });
    expect(preview).not.toHaveProperty('problem');
    const mapping = without(preview, 'firstRows');
    expect(mapping).toEqual(read(sheets, { '': { vertical: 'casino' } }).report.mappings[0]);
  });
});
