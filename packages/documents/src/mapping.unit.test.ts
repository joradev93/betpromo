import { FIELD_KIND } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import type { CellKind } from './cells.ts';
import { KNOWN_HEADERS, headerKey, headerTarget, targetKind } from './headers.ts';
import { MAPPABLE_FIELDS, columnLetter, mapSheet, type ColumnTarget } from './mapping.ts';

const component = (field: string, currency?: string): unknown =>
  currency === undefined ? { kind: 'component', field } : { kind: 'component', field, currency };

describe('headerTarget', () => {
  it.each(['Promotion', 'Offer name', 'Title'])('%s is the name column', (h) => {
    expect(headerTarget(h)).toEqual({ kind: 'name' });
  });

  it.each(['Product', 'Vertical'])('%s is the vertical column', (h) => {
    expect(headerTarget(h)).toEqual({ kind: 'vertical' });
  });

  it.each(['Wagering', 'WR', 'Wagering*', 'Wagering requirement (x)', ' wagering: '])(
    '%s is the wagering requirement',
    (h) => {
      expect(headerTarget(h)).toEqual(component('wagering_requirement'));
    },
  );

  it('reads a currency unit from the header', () => {
    expect(headerTarget('Min. deposit (£)')).toEqual({
      kind: 'promotion',
      field: 'min_deposit',
      currency: 'GBP',
    });
    expect(headerTarget('Max win (EUR)')).toEqual(component('max_win', 'EUR'));
  });

  it('reads a currency code unit only as written in upper case', () => {
    expect(headerTarget('Max bet (TRY)')).toEqual(component('max_stake', 'TRY'));
    expect(headerTarget('Max bet (try)')).toBeUndefined();
    expect(headerTarget('Max win (all)')).toBeUndefined();
    expect(headerTarget('Min deposit (gbp)')).toBeUndefined();
  });

  it('states no currency for $ and refuses a currency unit on a non-money field', () => {
    expect(headerTarget('Max win ($)')).toBeUndefined();
    expect(headerTarget('Wagering (£)')).toBeUndefined();
  });

  it.each(['Free spins', 'Spins'])('%s is the spin count', (h) => {
    expect(headerTarget(h)).toEqual(component('spins_count'));
  });

  it('maps a count header only when its unit matches the field', () => {
    expect(headerTarget('Expiry (days)')).toEqual(component('expiry_days'));
    expect(headerTarget('Expiry days')).toEqual(component('expiry_days'));
    expect(headerTarget('Expiry (hours)')).toBeUndefined();
    expect(headerTarget('Expiry')).toBeUndefined();
    expect(headerTarget('Spins (days)')).toBeUndefined();
  });

  it('does not map complex kinds or unknown words', () => {
    expect(headerTarget('Game weighting')).toBeUndefined();
    expect(headerTarget('Notes')).toBeUndefined();
    expect(headerTarget('')).toBeUndefined();
  });

  it('does not map Expiry date: it may be the bonus expiry, not the end of the promotion', () => {
    expect(headerTarget('Expiry date')).toBeUndefined();
    expect(headerTarget('End date')).toEqual({ kind: 'promotion', field: 'ends_on' });
  });

  it('every known header name maps to exactly one entry', () => {
    const seen = new Map<string, string>();
    for (const { names } of KNOWN_HEADERS) {
      for (const name of names) {
        const { key } = headerKey(name);
        // A later entry with the same key would silently win in the lookup.
        expect(seen.get(key), `"${name}" repeats "${seen.get(key)}"`).toBeUndefined();
        seen.set(key, name);
      }
    }
  });

  it('every table entry maps to a kind the cell readers can read', () => {
    const readable: ReadonlySet<string> = new Set<CellKind>([
      'money',
      'percent',
      'multiplier',
      'odds',
      'count',
      'boolean',
      'text',
      'text_list',
      'date',
      'url',
      'currency',
    ]);
    for (const { target } of KNOWN_HEADERS) {
      if (target.kind === 'component') expect(readable.has(FIELD_KIND[target.field])).toBe(true);
      expect(readable.has(targetKind(target))).toBe(true);
    }
  });
});

describe('MAPPABLE_FIELDS', () => {
  it('lists promotion and component fields with a kind the cell readers can read', () => {
    expect(MAPPABLE_FIELDS).toContainEqual({
      level: 'promotion',
      field: 'min_deposit',
      kind: 'money',
    });
    expect(MAPPABLE_FIELDS).toContainEqual({
      level: 'component',
      field: 'wagering_requirement',
      kind: 'multiplier',
    });
    expect(MAPPABLE_FIELDS.some((f) => f.field === 'game_contribution')).toBe(false);
    for (const { level, field } of MAPPABLE_FIELDS) {
      const target = { kind: level, field } as ColumnTarget;
      const m = mapSheet([['Promotion', 'Notes', 'x']], undefined, { columns: { 2: target } });
      expect(m.problem ?? '').not.toMatch(/cannot be read/);
    }
  });
});

describe('columnLetter', () => {
  it('counts A to Z, then AA', () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(columnLetter)).toEqual([
      'A',
      'B',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
    ]);
  });
});

describe('mapSheet', () => {
  const header = ['Promotion', 'Wagering', 'Notes'];

  it('finds a header in row 3 under a title row and a blank-cell row', () => {
    const rows = [['Competitor lineup'], ['', ''], header, ['Welcome', '35x', 'x']];
    const m = mapSheet(rows, 'Casino');
    expect(m.headerRow).toBe(3);
    expect(m.problem).toBeUndefined();
    expect(m.sheet).toBe('Casino');
    expect(m.columns).toEqual([
      { index: 0, header: 'Promotion', target: { kind: 'name' } },
      { index: 1, header: 'Wagering', target: component('wagering_requirement') },
      { index: 2, header: 'Notes' },
    ]);
    expect(m.hasVertical).toBe(false);
  });

  it('reports a vertical column', () => {
    expect(mapSheet([['Promotion', 'Product']], undefined).hasVertical).toBe(true);
  });

  it('fails loudly when no header row is found in the first 20 rows', () => {
    const rows = [...Array.from({ length: 20 }, () => ['x', 'y']), header];
    const m = mapSheet(rows, undefined);
    expect(m.headerRow).toBeUndefined();
    expect(m.candidates).toEqual([]);
    expect(m.problem).toBe(
      'no header row found in the first 20 rows; known headers include: ' +
        `${['Promotion', 'Wagering', 'Max win', 'Min deposit', 'Free spins', 'Vertical', 'Spin value', 'Max bonus'].join(', ')}, …`,
    );
  });

  it('needs two known headers, one of them a name column', () => {
    expect(mapSheet([['Promotion', 'Notes']], undefined).headerRow).toBeUndefined();
    expect(mapSheet([['Wagering', 'Max win']], undefined).headerRow).toBeUndefined();
  });

  it('fails when two columns map to the same field', () => {
    const m = mapSheet([['Promotion', 'Wagering', 'WR']], undefined);
    expect(m.problem).toBe('columns B and C both map to wagering_requirement');
  });

  it('names all three columns that map to one field', () => {
    const m = mapSheet([['Promotion', 'Wagering', 'WR', 'Wagering requirement']], undefined);
    expect(m.problem).toBe('columns B, C and D all map to wagering_requirement');
  });

  it('fails when a header row has known headers but no name column', () => {
    const m = mapSheet([header], undefined, { headerRow: 1, columns: { 0: null } });
    expect(m.problem).toBe('no promotion name column');
  });

  it('lets an override header row win over detection', () => {
    const rows = [header, ['Welcome', '35x', ''], ['Promo', 'Max win', 'Spins']];
    const m = mapSheet(rows, undefined, { headerRow: 3 });
    expect(m.headerRow).toBe(3);
    expect(m.columns.map((c) => c.target?.kind)).toEqual(['name', 'component', 'component']);
  });

  it('lets an override column leave a column not mapped, or map it by hand', () => {
    const m = mapSheet([header], undefined, {
      columns: { 1: null, 2: { kind: 'component', field: 'max_bonus' } },
    });
    expect(m.columns[1]).toEqual({ index: 1, header: 'Wagering' });
    expect(m.columns[2]).toEqual({
      index: 2,
      header: 'Notes',
      target: { kind: 'component', field: 'max_bonus' },
    });
    expect(m.problem).toBeUndefined();
  });

  it('refuses an override to a field the cell readers cannot read', () => {
    const contribution = mapSheet([header], undefined, {
      columns: { 2: { kind: 'component', field: 'game_contribution' } },
    });
    expect(contribution.problem).toBe('column C: game_contribution cannot be read from a cell');
    const unknown = mapSheet([header], undefined, {
      columns: { 1: { kind: 'promotion', field: 'bogus' } as unknown as ColumnTarget },
    });
    expect(unknown.problem).toBe('column B: bogus cannot be read from a cell');
  });

  it('maps an override column past the end of the header row, labelled by its letter', () => {
    const m = mapSheet([header], undefined, {
      columns: { 4: { kind: 'component', field: 'max_bonus' } },
    });
    expect(m.problem).toBeUndefined();
    expect(m.columns.at(-1)).toEqual({
      index: 4,
      header: '',
      target: { kind: 'component', field: 'max_bonus' },
    });
    expect(m.columns.map((c) => c.index)).toEqual([0, 1, 2, 4]);
  });

  it.each([16_384, 100_000_000, -1, 1.5])(
    'refuses an override column outside the sheet: %s',
    (index) => {
      const m = mapSheet([header], undefined, {
        columns: { [index]: { kind: 'component', field: 'max_bonus' } },
      });
      expect(m.problem).toBe(
        `override column ${index} is outside the sheet (columns 0 to 16383, A to XFD)`,
      );
      expect(m.columns).toEqual([]);
    },
  );

  it('lists every qualifying row; the header is the first', () => {
    const rows = [
      ['Title'],
      ['Promotion', 'Wagering'],
      ['Welcome', '35x'],
      [],
      [],
      [],
      [],
      [],
      ['Promotion', 'Max win'],
    ];
    const m = mapSheet(rows, undefined);
    expect(m.headerRow).toBe(2);
    expect(m.candidates).toEqual([2, 9]);
  });

  it('numbers rows as in the file, empty rows included', () => {
    const rows = [[], [''], header];
    expect(mapSheet(rows, undefined).headerRow).toBe(3);
  });

  it('says when an override header row is outside the sheet', () => {
    expect(mapSheet([header], undefined, { headerRow: 5 }).problem).toBe(
      'header row 5 is empty or outside the sheet',
    );
  });
});
