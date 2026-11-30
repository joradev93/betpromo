import { readFileSync } from 'node:fs';
import { activeVerticals, parsedPromotionInputSchema, parsePromotion } from '@betpromo/domain';
import type { ModelClient, ModelReply, ModelRequest } from '@betpromo/parser';
import { describe, expect, it } from 'vitest';
import { minimalPdf, storedZip, xlsxBytes } from '../test/build.ts';
import { previewDocument, readDocument } from './read.ts';

const verticals = activeVerticals(['casino']);
const opts = { verticals, capturedAt: '2026-11-27' };
const enc = new TextEncoder();
const CSV = 'Name,Product,Free spins,Wagering\nSpins Friday,Casino,50,35x\n';

/** A fake model that answers "no promotions" and records every request. */
function fake(): ModelClient & { requests: ModelRequest[] } {
  const requests: ModelRequest[] = [];
  return {
    requests,
    complete(req) {
      requests.push(req);
      const reply: ModelReply = {
        ok: true,
        text: '{"promotions":[]}',
        stopReason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 1 },
      };
      return Promise.resolve(reply);
    },
  };
}

describe('readDocument', () => {
  it('reads a CSV from bytes without a client', async () => {
    const result = await readDocument({ bytes: enc.encode(CSV), filename: 'promos.csv' }, opts);
    expect(result.status).toBe('read');
    if (result.status !== 'read') return;
    expect(result.format).toBe('csv');
    expect(result.promotions).toHaveLength(1);
    expect(result.report.sheets?.mappings).toHaveLength(1);
    expect(result.report.pagesWithoutText).toBeUndefined();
    expect(result.report.note).toBeUndefined();
  });

  it('reads a semicolon CSV with a title row above the header', async () => {
    const csv =
      'Competitor offers\n\nName;Product;Wagering\nSpins Friday;Casino;35x\nLive Drops;Live;10x\n';
    const result = await readDocument({ bytes: enc.encode(csv), filename: 'offers.csv' }, opts);
    if (result.status !== 'read') throw new Error(`expected a read, got: ${result.reason}`);
    expect(result.report.sheets?.mappings[0]?.headerRow).toBe(3);
    expect(result.promotions.map((p) => [p.promotion.name, p.sources])).toEqual([
      ['Spins Friday', [{ row: 4 }]],
    ]);
    expect(result.promotions[0]?.promotion.components[0]?.wagering_requirement).toBe(35);
    expect(result.report.sheets?.droppedVerticals).toEqual(['row 5: live_casino']);
  });

  it('never calls the client for a CSV or an XLSX', async () => {
    const client = fake();
    await readDocument({ bytes: enc.encode(CSV), filename: 'promos.csv' }, { ...opts, client });
    const xlsx = await xlsxBytes({
      Promos: [
        ['Name', 'Product', 'Free spins'],
        ['Spins Friday', 'Casino', 50],
      ],
    });
    const result = await readDocument(
      { bytes: xlsx, filename: 'promos.xlsx' },
      { ...opts, client },
    );
    expect(result.status).toBe('read');
    expect(client.requests).toHaveLength(0);
  });

  it('reads a name merged over several rows as one promotion with one component per row', async () => {
    const xlsx = await xlsxBytes(
      {
        Promos: [
          ['Name', 'Product', 'Match %', 'Max bonus'],
          ['Welcome Package', 'Casino', '100%', '£100'],
          ['', 'Casino', '50%', '£200'],
          ['', 'Live casino', '25%', '£50'],
        ],
      },
      (sheet) => {
        sheet.mergeCells('A2:A4');
      },
    );
    const result = await readDocument(
      { bytes: xlsx, filename: 'promos.xlsx' },
      { ...opts, verticals: activeVerticals(['casino', 'live_casino']) },
    );
    if (result.status !== 'read') throw new Error(`expected a read, got: ${result.reason}`);
    expect(result.promotions).toHaveLength(1);
    expect(result.promotions[0]?.promotion.name).toBe('Welcome Package');
    expect(result.promotions[0]?.promotion.components).toStrictEqual([
      { vertical: 'casino', logic: {}, match_percent: 100, max_bonus: 100 },
      { vertical: 'casino', logic: {}, match_percent: 50, max_bonus: 200 },
      { vertical: 'live_casino', logic: {}, match_percent: 25, max_bonus: 50 },
    ]);
    expect(result.promotions[0]?.sources).toEqual([
      { sheet: 'Promos', row: 2 },
      { sheet: 'Promos', row: 3 },
      { sheet: 'Promos', row: 4 },
    ]);
  });

  it('does not read a section title merged across a row as a promotion', async () => {
    const xlsx = await xlsxBytes(
      {
        Promos: [
          ['Name', 'Free spins', 'Wagering'],
          ['Spins Friday', '50', '35x'],
          ['Live casino offers'],
          ['Live Drops', '20', '10x'],
        ],
      },
      (sheet) => {
        sheet.mergeCells('A3:C3');
      },
    );
    const result = await readDocument(
      { bytes: xlsx, filename: 'promos.xlsx' },
      { ...opts, mapping: { Promos: { vertical: 'casino' } } },
    );
    if (result.status !== 'read') throw new Error(`expected a read, got: ${result.reason}`);
    expect(result.promotions.map((p) => p.promotion.name)).toEqual(['Spins Friday', 'Live Drops']);
    expect(result.report.sheets?.rejected).toEqual([
      'Promos row 3: only a name, no promotion values',
    ]);
  });

  it('fails a PDF without a client, naming the format', async () => {
    const bytes = minimalPdf([['Welcome Bonus', '100% up to 50']]);
    expect(await readDocument({ bytes, filename: 'a.pdf' }, opts)).toMatchObject({
      status: 'failed',
      format: 'pdf',
      reason: 'a model client is needed to read a pdf document',
    });
  });

  it('reads a PDF through the client and reports pages without text', async () => {
    const client = fake();
    const bytes = minimalPdf([['Welcome Bonus', '100% up to 50'], null]);
    const result = await readDocument({ bytes, filename: 'a.pdf' }, { ...opts, client });
    expect(client.requests.length).toBeGreaterThan(0);
    // The fake model finds no promotion, so the read fails with a reason and keeps the report.
    expect(result).toMatchObject({
      status: 'failed',
      format: 'pdf',
      reason: 'no promotions found in the document',
    });
    expect(result.report?.pagesWithoutText).toEqual([2]);
    expect(result.report?.parse).toBeDefined();
  });

  it('carries the extension note on a result', async () => {
    const result = await readDocument({ bytes: enc.encode(CSV), filename: 'promos.pdf' }, opts);
    expect(result.report?.note).toBe('content is csv; the name says .pdf');
  });

  it('fails an unsupported ZIP with the detect reason', async () => {
    const bytes = storedZip({ 'readme.txt': 'hi' });
    const result = await readDocument({ bytes, filename: 'a.zip' }, opts);
    expect(result.status).toBe('failed');
    if (result.status !== 'failed') return;
    expect(result.reason).toMatch(/unsupported file/);
    expect(result.format).toBeUndefined();
  });

  it('a failed spreadsheet carries the mappings', async () => {
    const result = await readDocument(
      { bytes: enc.encode('Foo,Bar\n1,2\n'), filename: 'x.csv' },
      opts,
    );
    expect(result.status).toBe('failed');
    if (result.status !== 'failed') return;
    expect(result.format).toBe('csv');
    expect(result.report?.sheets?.mappings.length).toBeGreaterThan(0);
  });

  it.each([
    [
      'Name,Product\nAcca Boost,Sports\nBet Builder,Sportsbook\n',
      'every promotion in the file is for products that are not active (sports)',
    ],
    [
      'Name,Product,Free spins\n,Casino,10\n',
      'no promotion could be read: row 2: no promotion name',
    ],
    [
      // A name-only footer is not a promotion, so it does not hide the real reason.
      'Name,Product\nAcca Boost,Sports\nAll offers subject to T&Cs,\n',
      'every promotion in the file is for products that are not active (sports)',
    ],
    ['Name,Product\n', 'no promotion rows below the header'],
  ])('fails a spreadsheet that gives no promotion: %j', async (csv, reason) => {
    const result = await readDocument({ bytes: enc.encode(csv), filename: 'x.csv' }, opts);
    expect(result).toMatchObject({ status: 'failed', format: 'csv', reason });
    expect(result.report?.sheets?.mappings).toHaveLength(1);
  });

  it('fails a prose document in which the model finds no promotion, keeping the report', async () => {
    const bytes = enc.encode('Terms and conditions apply to every offer.');
    const result = await readDocument(
      { bytes, filename: 'terms.txt' },
      { ...opts, client: fake() },
    );
    expect(result).toMatchObject({
      status: 'failed',
      format: 'txt',
      reason: 'no promotions found in the document',
    });
    expect(result.report?.parse).toBeDefined();
  });

  it('a CSV promotion has the same shape as a scanned one', async () => {
    const result = await readDocument({ bytes: enc.encode(CSV), filename: 'promos.csv' }, opts);
    if (result.status !== 'read') throw new Error('expected a read');
    const fromCsv: Record<string, unknown> = { ...result.promotions[0]?.promotion };
    const path = new URL('../../../fixtures/1win.io-2026-11-27-2/expected.json', import.meta.url);
    const fixture = JSON.parse(readFileSync(path, 'utf8')) as {
      page: string;
      promotions: Record<string, unknown>[];
    };
    expect(fixture.page).toBe('item');
    const fromScan = fixture.promotions[0] ?? {};
    // `verticals` is derived by code on both sides; the input schema is strict and states the rest.
    const { verticals, ...stated } = fromCsv;
    expect(parsedPromotionInputSchema.safeParse(stated).success).toBe(true);
    expect(parsedPromotionInputSchema.safeParse(fromScan).success).toBe(true);
    // Both pass the real constructor, and the derived property has the same name.
    expect(Object.keys(parsePromotion(stated))).toContain('verticals');
    expect(verticals).toEqual(parsePromotion(stated).verticals);
    // The properties a CSV can state and the fixture states too: same names, same kinds.
    for (const key of ['name', 'raw_text', 'components']) {
      expect(Object.keys(stated)).toContain(key);
      expect(Object.keys(fromScan)).toContain(key);
      expect(Array.isArray(stated[key])).toBe(Array.isArray(fromScan[key]));
      expect(typeof stated[key]).toBe(typeof fromScan[key]);
    }
  });
});

describe('previewDocument', () => {
  it('previews a CSV', async () => {
    const result = await previewDocument({ bytes: enc.encode(CSV), filename: 'p.csv' });
    expect(result.status).toBe('preview');
    if (result.status !== 'preview') return;
    expect(result.sheets[0]?.firstRows).toHaveLength(2);
    expect(result.sheets[0]?.headerRow).toBe(1);
    expect(result.sheets[0]?.columns[3]).toEqual({
      index: 3,
      header: 'Wagering',
      target: { kind: 'component', field: 'wagering_requirement' },
    });
  });

  it('applies a mapping override, as readDocument would', async () => {
    const file = { bytes: enc.encode('Name,Free spins\nSpins Friday,50\n'), filename: 'p.csv' };
    const plain = await previewDocument(file);
    expect(plain.status === 'preview' && plain.sheets[0]?.problem).toBe(
      'say which product these promotions are for: the sheet has no product column',
    );
    const mapped = await previewDocument(file, { '': { vertical: 'casino' } });
    expect(mapped.status).toBe('preview');
    if (mapped.status === 'preview') expect(mapped.sheets[0]).not.toHaveProperty('problem');
  });

  it('refuses a PDF', async () => {
    const bytes = minimalPdf([['x']]);
    expect(await previewDocument({ bytes, filename: 'a.pdf' })).toEqual({
      status: 'failed',
      reason: 'a preview exists for spreadsheets only',
    });
  });
});
