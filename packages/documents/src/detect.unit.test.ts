import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { describe, expect, it } from 'vitest';
import { minimalDocx, minimalPdf, storedZip, xlsxBytes } from '../test/build.ts';
import { csvDelimiter, decodeText, detectFormat } from './detect.ts';

const enc = (s: string) => new TextEncoder().encode(s);
const file = (bytes: Uint8Array, filename: string) => ({ bytes, filename });

describe('detectFormat', () => {
  it('trusts the content over the name for a PDF', () => {
    expect(detectFormat(file(minimalPdf([['a']]), 'x.txt'))).toEqual({
      ok: true,
      format: 'pdf',
      note: 'content is pdf; the name says .txt',
    });
  });

  it('detects DOCX and XLSX', async () => {
    expect(detectFormat(file(minimalDocx(['a']), 'a.docx'))).toEqual({ ok: true, format: 'docx' });
    const xlsx = await xlsxBytes({ S: [['Name']] });
    expect(detectFormat(file(xlsx, 'a.xlsx'))).toEqual({ ok: true, format: 'xlsx' });
  });

  it('refuses other ZIP archives', () => {
    expect(detectFormat(file(storedZip({ 'a.txt': 'x' }), 'a.zip'))).toEqual({
      ok: false,
      reason: 'unsupported file: a ZIP archive that is neither .docx nor .xlsx',
    });
  });

  it('refuses legacy Office files', () => {
    const bytes = new Uint8Array(64);
    bytes.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(detectFormat(file(bytes, 'a.xls'))).toEqual({
      ok: false,
      reason: 'legacy Office file (.xls or .doc): save it as .xlsx or .docx',
    });
  });

  it('detects CSV with comma, semicolon and tab delimiters', () => {
    for (const text of [
      'Name,Wagering\nA,35x\nB,40x\n',
      'Name;Wagering\nA;35x\n',
      'Name\tWagering\nA\t35x\n',
    ]) {
      expect(detectFormat(file(enc(text), 'a.csv'))).toEqual({ ok: true, format: 'csv' });
      expect(detectFormat(file(enc(text), 'upload'))).toEqual({ ok: true, format: 'csv' });
    }
  });

  it('reads a .txt file as CSV only when at least 3 lines share the delimiter, with a note', () => {
    expect(detectFormat(file(enc('Welcome bonus, 100% up to £100.\n'), 'promo.txt'))).toEqual({
      ok: true,
      format: 'txt',
    });
    const terms = 'Wager 35x, within 7 days.\nMax bet £5, per spin.\n';
    expect(detectFormat(file(enc(terms), 'terms.txt'))).toEqual({ ok: true, format: 'txt' });
    const table = 'Name,Wagering\nA,35x\nB,40x\n';
    expect(detectFormat(file(enc(table), 'offers.txt'))).toEqual({
      ok: true,
      format: 'csv',
      note: 'content is csv; the name says .txt',
    });
  });

  it('reads prose with commas on many lines as text, not as a table', () => {
    // Terms text: a title, then numbered terms, some with one comma. The comma lines share a
    // column count, but prose lines without a comma sit between them, so it is not a table.
    const terms = [
      'Welcome Bonus',
      '1. Deposit £10, get 100% up to £100.',
      '2. Wagering 35x on the bonus.',
      '3. Wagering 35x, within 30 days.',
      '4. Max bet £5, per spin.',
      '5. Slots count 100%.',
    ].join('\n');
    for (const name of ['terms.txt', 'terms']) {
      expect(detectFormat(file(enc(terms), name))).toEqual({ ok: true, format: 'txt' });
    }
  });

  it('still reads a table below a title row as CSV', () => {
    const table = 'Competitor offers\n\nName;Product;Wagering\nA;Casino;35x\nB;Live;40x\n';
    expect(detectFormat(file(enc(table), 'offers.txt'))).toEqual({
      ok: true,
      format: 'csv',
      note: 'content is csv; the name says .txt',
    });
    expect(detectFormat(file(enc(table), 'upload'))).toEqual({ ok: true, format: 'csv' });
  });

  it('detects plain text', () => {
    expect(
      detectFormat(file(enc('Welcome bonus. 100% up to £100.\n\nTerms apply.'), 'a.txt')),
    ).toEqual({ ok: true, format: 'txt' });
  });

  it('uses the extension to break the one-column tie', () => {
    expect(detectFormat(file(enc('Name\nA\n'), 'a.csv'))).toEqual({ ok: true, format: 'csv' });
    expect(detectFormat(file(enc('Name\nA\n'), 'a.txt'))).toEqual({ ok: true, format: 'txt' });
  });

  it('trusts the content over the name for a DOCX named .xlsx', () => {
    expect(detectFormat(file(minimalDocx(['a']), 'x.xlsx'))).toEqual({
      ok: true,
      format: 'docx',
      note: 'content is docx; the name says .xlsx',
    });
  });

  it('reads one-column prose named .csv as csv, without a note', () => {
    const prose = 'Welcome bonus\nDeposit and play\nTerms apply\n';
    expect(detectFormat(file(enc(prose), 'a.csv'))).toEqual({ ok: true, format: 'csv' });
  });

  it('reads UTF-16LE with a BOM and refuses invalid UTF-8', () => {
    expect(detectFormat(file(new Uint8Array([0xff, 0xfe, 0x41, 0x00]), 'a.txt'))).toEqual({
      ok: true,
      format: 'txt',
    });
    expect(detectFormat(file(new Uint8Array([0xc3, 0x28]), 'a.txt'))).toEqual({
      ok: false,
      reason: 'not a readable text file (unknown encoding)',
    });
  });

  it('refuses files over 20 MB', () => {
    expect(detectFormat(file(new Uint8Array(20 * 1024 * 1024 + 1), 'a.txt'))).toEqual({
      ok: false,
      reason: 'file is larger than 20 MB',
    });
  });
});

describe('decodeText', () => {
  it('decodes UTF-8 with and without a BOM, and UTF-16 both ways', () => {
    expect(decodeText(enc('héllo'))).toBe('héllo');
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x41]))).toBe('A');
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x41, 0x00]))).toBe('A');
    expect(decodeText(new Uint8Array([0xfe, 0xff, 0x00, 0x41]))).toBe('A');
    expect(decodeText(new Uint8Array([0xc3, 0x28]))).toBeUndefined();
  });
});

describe('csvDelimiter', () => {
  it('finds the delimiter that gives every line the same column count', () => {
    expect(csvDelimiter('a,b\n1,2\n')).toBe(',');
    expect(csvDelimiter('a;b;c\n1;2;3\n')).toBe(';');
    expect(csvDelimiter('a\tb\n1\t2\n')).toBe('\t');
  });

  it('ignores delimiters inside quotes', () => {
    expect(csvDelimiter('a,b\n"x, y",2\n')).toBe(',');
  });

  it('finds the delimiter of a table under a title row', () => {
    expect(
      csvDelimiter('Competitor offers\n\nName;Product;Wagering\nA;Casino;35x\nB;Live;40x\n'),
    ).toBe(';');
    expect(csvDelimiter('Offers, November\nName;Product\nA;Casino\n')).toBe(';');
  });

  it('breaks a tie between delimiters as comma, then semicolon, then tab', () => {
    expect(csvDelimiter('a,b;c\n1,2;3\n')).toBe(',');
    expect(csvDelimiter('a;b\tc\n1;2\t3\n')).toBe(';');
  });

  it('needs at least two lines that share the column count', () => {
    expect(csvDelimiter('a,b\n')).toBeUndefined();
  });

  it('returns undefined for prose, ragged lines and one column', () => {
    expect(csvDelimiter('Hello, world.\nNo commas here\n')).toBeUndefined();
    expect(csvDelimiter('a,b\n1,2,3\n')).toBeUndefined();
    expect(csvDelimiter('a\nb\n')).toBeUndefined();
  });
});

describe('test builders', () => {
  it('minimalPdf is readable by unpdf', async () => {
    const pdf = await getDocumentProxy(minimalPdf([['Hello']]));
    const { text } = await extractText(pdf, { mergePages: true });
    expect(text).toContain('Hello');
  });

  it('minimalPdf counts bytes, not characters, for non-ASCII text', async () => {
    const pdf = await getDocumentProxy(minimalPdf([['Max bet £5']]));
    const { text } = await extractText(pdf, { mergePages: true });
    expect(text.trim()).toBe('Max bet £5');
  });

  it('minimalPdf writes € in WinAnsi, readable back as €', async () => {
    const pdf = await getDocumentProxy(minimalPdf([['Max win €100']]));
    const { text } = await extractText(pdf, { mergePages: true });
    expect(text.trim()).toBe('Max win €100');
  });

  it('minimalPdf refuses a character Helvetica WinAnsi cannot show', () => {
    expect(() => minimalPdf([['Bonus 日本']])).toThrow(/日/);
  });

  it('minimalDocx is readable by mammoth', async () => {
    const { value } = await mammoth.extractRawText({
      buffer: Buffer.from(minimalDocx(['First & one', 'Second'])),
    });
    expect(value).toContain('First & one');
    expect(value).toContain('Second');
  });
});
