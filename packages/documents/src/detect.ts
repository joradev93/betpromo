// Format detection for uploaded documents (S11). The content decides, not the file name:
// a name is only a hint when the content cannot tell two formats apart (CSV vs TXT).
import type { Detected, DocumentFile, DocumentFormat } from './types.ts';

const MAX_BYTES = 20 * 1024 * 1024;
const FORMATS: readonly DocumentFormat[] = ['pdf', 'docx', 'txt', 'csv', 'xlsx'];
const DELIMITERS = [',', ';', '\t'] as const;
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function startsWith(bytes: Uint8Array, magic: readonly number[]): boolean {
  return magic.every((b, i) => bytes[i] === b);
}

/**
 * Decode text as UTF-8 (with or without a BOM) or UTF-16 (LE or BE, BOM required).
 * Returns undefined when the bytes are not valid in the detected encoding.
 */
export function decodeText(bytes: Uint8Array): string | undefined {
  let encoding = 'utf-8';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = 'utf-16le';
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = 'utf-16be';
  try {
    // TextDecoder strips the BOM by default.
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** Number of fields in one line, not counting delimiters inside double quotes. */
function columnCount(line: string, delimiter: string): number {
  let count = 1;
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) count++;
  }
  return count;
}

type Delimiter = (typeof DELIMITERS)[number];

export interface CsvShape {
  readonly delimiter: Delimiter;
  /** How many of the sampled lines share the delimiter's most common column count. */
  readonly lines: number;
  /**
   * Every sampled line from the first line with that column count onward has it: a table, perhaps
   * below title rows. Prose has comma lines and comma-free lines mixed, so it is not unbroken.
   */
  readonly unbroken: boolean;
}

/**
 * The table shape of a CSV-like text: the delimiter that the most of the first 10 non-empty lines
 * share with one column count of at least 2, and how many lines share it. At least 2 lines must
 * share it. A title row above the header does not hide the table. Ties go to `,`, then `;`,
 * then tab.
 */
export function csvShape(text: string): CsvShape | undefined {
  const lines = text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .slice(0, 10);
  let best: CsvShape | undefined;
  for (const delimiter of DELIMITERS) {
    const counts = lines.map((line) => columnCount(line, delimiter));
    const byCount = new Map<number, number>();
    for (const count of counts) if (count >= 2) byCount.set(count, (byCount.get(count) ?? 0) + 1);
    let width = 0;
    let shared = 0;
    for (const [count, n] of byCount) {
      if (n > shared) [width, shared] = [count, n];
    }
    if (shared >= 2 && shared > (best?.lines ?? 0)) {
      const first = counts.indexOf(width);
      const unbroken = counts.slice(first).every((c) => c === width);
      best = { delimiter, lines: shared, unbroken };
    }
  }
  return best;
}

export function csvDelimiter(text: string): Delimiter | undefined {
  return csvShape(text)?.delimiter;
}

/** A file named .txt is read as CSV only when this many lines share the delimiter. */
const TXT_AS_CSV_LINES = 3;

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot < 0 ? '' : filename.slice(dot + 1).toLowerCase();
}

function found(format: DocumentFormat, filename: string): Detected {
  const ext = extensionOf(filename);
  const named = FORMATS.find((f) => f === ext);
  if (named && named !== format) {
    return { ok: true, format, note: `content is ${format}; the name says .${ext}` };
  }
  return { ok: true, format };
}

export function detectFormat(file: DocumentFile): Detected {
  const { bytes, filename } = file;
  if (bytes.length > MAX_BYTES) return { ok: false, reason: 'file is larger than 20 MB' };

  if (startsWith(bytes, OLE_MAGIC)) {
    return { ok: false, reason: 'legacy Office file (.xls or .doc): save it as .xlsx or .docx' };
  }
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    // Entry names sit uncompressed in the ZIP local headers, so a byte search finds them.
    const raw = new TextDecoder('latin1').decode(bytes);
    if (raw.includes('word/document.xml')) return found('docx', filename);
    if (raw.includes('xl/workbook.xml')) return found('xlsx', filename);
    return { ok: false, reason: 'unsupported file: a ZIP archive that is neither .docx nor .xlsx' };
  }
  // The PDF header may follow a few bytes of junk, within the first KB.
  if (new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) {
    return found('pdf', filename);
  }

  const text = decodeText(bytes);
  if (text === undefined) {
    return { ok: false, reason: 'not a readable text file (unknown encoding)' };
  }
  // A few lines that share a delimiter are a weak sign: terms text often has several lines with
  // one comma each. So the content must look like an unbroken table (title rows above it are
  // allowed), and the extension breaks a weak tie both ways: a .txt file needs a stronger table,
  // and a .csv file is CSV even with one column or ragged rows.
  const ext = extensionOf(filename);
  const shape = csvShape(text);
  if (shape !== undefined && shape.unbroken && (ext !== 'txt' || shape.lines >= TXT_AS_CSV_LINES)) {
    return found('csv', filename);
  }
  return found(ext === 'csv' ? 'csv' : 'txt', filename);
}
