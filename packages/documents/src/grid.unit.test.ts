import { describe, expect, it } from 'vitest';
import { xlsxBytes } from '../test/build.ts';
import { numberText, readCsv, readXlsx } from './grid.ts';

describe('readCsv', () => {
  it('keeps a quoted comma inside one cell', () => {
    const [sheet] = readCsv('name,wagering\n"Deposit, then play",35x\n');
    expect(sheet?.rows).toEqual([
      ['name', 'wagering'],
      ['Deposit, then play', '35x'],
    ]);
    expect(sheet?.name).toBeUndefined();
  });

  it('reads semicolon CSV and keeps a decimal comma intact', () => {
    const [sheet] = readCsv('name;wagering\nWelcome;35,5x\n');
    expect(sheet?.rows).toEqual([
      ['name', 'wagering'],
      ['Welcome', '35,5x'],
    ]);
  });

  it('reads tab-separated text', () => {
    const [sheet] = readCsv('name\twagering\nWelcome\t35x\n');
    expect(sheet?.rows[1]).toEqual(['Welcome', '35x']);
  });

  it('handles CRLF line endings and trims cells', () => {
    const [sheet] = readCsv('name,wagering\r\n  Welcome ,  35x \r\n');
    expect(sheet?.rows).toEqual([
      ['name', 'wagering'],
      ['Welcome', '35x'],
    ]);
  });

  it('allows ragged rows', () => {
    const [sheet] = readCsv('a,b,c\n1,2\n1,2,3,4\n');
    expect(sheet?.rows.map((r) => r.length)).toEqual([3, 2, 4]);
  });

  it('keeps an empty row in position', () => {
    const [sheet] = readCsv('name,wagering\n\nWelcome,35x\n');
    expect(sheet?.rows).toHaveLength(3);
    expect(sheet?.rows[1]?.every((c) => c === '')).toBe(true);
    expect(sheet?.rows[2]).toEqual(['Welcome', '35x']);
  });

  it('drops a UTF-8 BOM, so the first header cell has no BOM character', () => {
    const [sheet] = readCsv('\uFEFFname,wagering\nWelcome,35x\n');
    expect(sheet?.rows[0]).toEqual(['name', 'wagering']);
  });

  it('keeps a quoted cell with a line break as one cell of one record', () => {
    const [sheet] = readCsv('name,terms\nWelcome,"Line one\nLine two"\nCashback,10%\n');
    expect(sheet?.rows).toEqual([
      ['name', 'terms'],
      ['Welcome', 'Line one\nLine two'],
      ['Cashback', '10%'],
    ]);
  });

  it('reads a one-column CSV with the comma delimiter', () => {
    const [sheet] = readCsv('name\nWelcome\n');
    expect(sheet?.rows).toEqual([['name'], ['Welcome']]);
  });
});

describe('readXlsx', () => {
  it('returns one named sheet per worksheet', async () => {
    const bytes = await xlsxBytes({
      Casino: [['name'], ['Welcome']],
      'Live casino': [['name'], ['Cashback']],
    });
    const sheets = await readXlsx(bytes);
    expect(sheets.map((s) => s.name)).toEqual(['Casino', 'Live casino']);
    expect(sheets[1]?.rows).toEqual([['name'], ['Cashback']]);
  });

  it('turns a Date cell into YYYY-MM-DD', async () => {
    const bytes = await xlsxBytes({ S: [['ends'], [new Date(Date.UTC(2026, 11, 24))]] });
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows[1]).toEqual(['2026-12-24']);
  });

  it('turns a formula whose result is a Date into YYYY-MM-DD', async () => {
    const bytes = await xlsxBytes({ S: [['ends'], ['x']] }, (sheet) => {
      sheet.getCell('A2').value = {
        formula: 'DATE(2026,12,24)',
        result: new Date(Date.UTC(2026, 11, 24)),
      };
    });
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows[1]).toEqual(['2026-12-24']);
  });

  it('reads the result of a formula that gives a number', async () => {
    const bytes = await xlsxBytes({ S: [['wagering'], ['x']] }, (sheet) => {
      sheet.getCell('A2').value = { formula: '5*7', result: 35 };
    });
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows[1]).toEqual(['35']);
  });

  it('keeps the raw number text for a General-format number', async () => {
    const bytes = await xlsxBytes({ S: [['v'], [1234.5]] }, (sheet) => {
      sheet.getCell('A2').numFmt = 'General';
    });
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows[1]).toEqual(['1234.5']);
  });

  it('uses the displayed text of a formatted number', async () => {
    const bytes = await xlsxBytes({ S: [['rate'], [1]] }, (sheet) => {
      sheet.getCell('A2').numFmt = '0%';
    });
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows[1]).toEqual(['100%']);
  });

  it.each([
    ['0.000%', 0.125, '12.5%'],
    ['0%;[Red]-0%', 1, '100%'],
    ['#,##0.0%', 0.07, '7%'],
    ['"£"#,##0', 20, '20'],
    ['0[$%-409]', 5, '5'],
    ['0"%"', 5, '5'],
  ])('reads format %s holding %d as %s', async (format, value, expected) => {
    const bytes = await xlsxBytes({ S: [['v'], [value]] }, (sheet) => {
      sheet.getCell('A2').numFmt = format;
    });
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows[1]).toEqual([expected]);
  });

  it('does not scale a value whose format shows an escaped or literal %', () => {
    // exceljs drops `\` escapes on load, so this is checked on the format text itself.
    expect(numberText(5, '0\\%')).toBeUndefined();
    expect(numberText(5, '0"%"')).toBeUndefined();
    expect(numberText(0.05, '0%')).toBe('5%');
  });

  it('applies a decimal format with a thousands separator', async () => {
    const bytes = await xlsxBytes({ S: [['bonus'], [1234.5]] }, (sheet) => {
      sheet.getCell('A2').numFmt = '#,##0.00';
    });
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows[1]).toEqual(['1,234.50']);
  });

  it('fills a merged range down in its first column only', async () => {
    const bytes = await xlsxBytes(
      {
        S: [
          ['name', 'terms', 'product'],
          ['Welcome', '', 'Casino'],
          ['', '', 'Live'],
        ],
      },
      (sheet) => {
        sheet.mergeCells('A2:B3');
      },
    );
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows.slice(1)).toEqual([
      ['Welcome', '', 'Casino'],
      ['Welcome', '', 'Live'],
    ]);
  });

  it("leaves a merged range's non-first cell in another column empty", async () => {
    const bytes = await xlsxBytes(
      {
        S: [
          ['a', 'b'],
          ['Welcome', 'x'],
        ],
      },
      (sheet) => {
        sheet.mergeCells('A2:B2');
      },
    );
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows[1]).toEqual(['Welcome']);
  });

  it('leaves the other cells of a one-row (horizontal) merge empty', async () => {
    const bytes = await xlsxBytes({ S: [['name', 'terms', 'product'], ['Title']] }, (sheet) => {
      sheet.mergeCells('A2:C2');
    });
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows[1]).toEqual(['Title']);
  });

  it('keeps an empty row in position', async () => {
    const bytes = await xlsxBytes({ S: [['name'], [], ['Welcome']] });
    const [sheet] = await readXlsx(bytes);
    expect(sheet?.rows).toHaveLength(3);
    expect(sheet?.rows[1]?.every((c) => c === '')).toBe(true);
    expect(sheet?.rows[2]).toEqual(['Welcome']);
  });
});
