// The public entry points of the documents package (S11): one call per uploaded file.
// The format is detected from the bytes. Spreadsheets are read by code only and never touch
// the model; prose formats (PDF, DOCX, TXT) need a model client.
import type { Vertical } from '@betpromo/domain';
import type { ModelClient, ParseReport } from '@betpromo/parser';
import { decodeText, detectFormat } from './detect.ts';
import { readCsv, readXlsx, type Sheet } from './grid.ts';
import type { MappingOverride } from './mapping.ts';
import { parseProse } from './prose-parse.ts';
import { proseText } from './prose-text.ts';
import {
  NAME_ONLY,
  previewSheets,
  sheetPromotions,
  type SheetPreview,
  type SheetReport,
} from './sheet-promotions.ts';
import type { DocumentFile, DocumentFormat, DocumentPromotion } from './types.ts';

export interface ReadOptions {
  /** The operator's active verticals. */
  readonly verticals: ReadonlySet<Vertical>;
  /** YYYY-MM-DD, the upload date. Injected, never read from the clock. */
  readonly capturedAt: string;
  /** Needed for PDF, DOCX and TXT only. Never called for CSV or XLSX. */
  readonly client?: ModelClient;
  /** The user's corrections to a spreadsheet mapping. */
  readonly mapping?: MappingOverride;
}

export interface DocumentReport {
  /** Set when the content and the file extension disagree. */
  readonly note?: string;
  /** Spreadsheets: the mapping of every sheet and what was not read. */
  readonly sheets?: SheetReport;
  /** PDF: pages with no text, 1-based. Only set when there is at least one. */
  readonly pagesWithoutText?: readonly number[];
  /** Prose formats: the model parse report. */
  readonly parse?: ParseReport;
}

export type DocumentResult =
  | {
      readonly status: 'read';
      readonly format: DocumentFormat;
      readonly promotions: readonly DocumentPromotion[];
      readonly report: DocumentReport;
    }
  | {
      readonly status: 'failed';
      readonly format?: DocumentFormat;
      readonly reason: string;
      readonly report?: DocumentReport;
    };

export type DocumentPreview =
  | {
      readonly status: 'preview';
      readonly format: 'csv' | 'xlsx';
      readonly sheets: readonly SheetPreview[];
    }
  | { readonly status: 'failed'; readonly reason: string };

/** The sheets of a CSV or XLSX file, or the reason they cannot be read. */
async function sheetsOf(
  format: 'csv' | 'xlsx',
  bytes: Uint8Array,
): Promise<{ ok: true; sheets: Sheet[] } | { ok: false; reason: string }> {
  if (format === 'xlsx') {
    try {
      return { ok: true, sheets: await readXlsx(bytes) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, reason: `the XLSX cannot be read: ${message}` };
    }
  }
  const text = decodeText(bytes);
  if (text === undefined) return { ok: false, reason: 'the text file is not valid text' };
  return { ok: true, sheets: readCsv(text) };
}

/**
 * Why a spreadsheet that was read gave no promotion. An empty result is a failed read with a
 * reason, never a success that looks like "the file has no offers".
 */
function noSheetPromotion(sheets: readonly Sheet[], report: SheetReport): string {
  // Name-only rows (titles, footers) are not promotions, so they never explain an empty result.
  const rejected = report.rejected.filter((line) => !line.endsWith(`: ${NAME_ONLY}`));
  if (report.droppedVerticals.length > 0 && rejected.length === 0) {
    // Entries are "<row label>: <vertical>"; a row label never holds ": " (Excel sheet names
    // cannot contain ":").
    const verticals = new Set(report.droppedVerticals.map((d) => d.slice(d.lastIndexOf(': ') + 2)));
    return `every promotion in the file is for products that are not active (${[...verticals].join(', ')})`;
  }
  const hasDataRows = sheets.some((sheet, i) => {
    const mapping = report.mappings[i];
    if (mapping?.problem !== undefined || mapping?.headerRow === undefined) return false;
    return sheet.rows.slice(mapping.headerRow).some((row) => row.some((c) => c.trim() !== ''));
  });
  const first = rejected[0] ?? report.rejected[0];
  return hasDataRows && first !== undefined
    ? `no promotion could be read: ${first}`
    : 'no promotion rows below the header';
}

export async function readDocument(file: DocumentFile, opts: ReadOptions): Promise<DocumentResult> {
  const detected = detectFormat(file);
  if (!detected.ok) return { status: 'failed', reason: detected.reason };
  const { format } = detected;
  const note = detected.note === undefined ? {} : { note: detected.note };

  if (format === 'csv' || format === 'xlsx') {
    const grid = await sheetsOf(format, file.bytes);
    if (!grid.ok) return { status: 'failed', format, reason: grid.reason, report: { ...note } };
    const result = sheetPromotions(grid.sheets, {
      verticals: opts.verticals,
      ...(opts.mapping === undefined ? {} : { mapping: opts.mapping }),
    });
    const report: DocumentReport = { ...note, sheets: result.report };
    if (!result.ok) return { status: 'failed', format, reason: result.reason, report };
    if (result.promotions.length === 0) {
      return {
        status: 'failed',
        format,
        reason: noSheetPromotion(grid.sheets, result.report),
        report,
      };
    }
    return { status: 'read', format, promotions: result.promotions, report };
  }

  if (opts.client === undefined) {
    return {
      status: 'failed',
      format,
      reason: `a model client is needed to read a ${format} document`,
      report: { ...note },
    };
  }
  const text = await proseText(format, file.bytes);
  if (!text.ok) return { status: 'failed', format, reason: text.reason, report: { ...note } };
  const pages = text.pagesWithoutText.length > 0 ? { pagesWithoutText: text.pagesWithoutText } : {};
  const parsed = await parseProse(text.doc, {
    client: opts.client,
    verticals: opts.verticals,
    capturedAt: opts.capturedAt,
    filename: file.filename,
  });
  const report: DocumentReport = { ...note, ...pages, parse: parsed.parse };
  if (!parsed.ok) return { status: 'failed', format, reason: parsed.reason, report };
  if (parsed.promotions.length === 0) {
    return { status: 'failed', format, reason: 'no promotions found in the document', report };
  }
  return { status: 'read', format, promotions: parsed.promotions, report };
}

/**
 * Every sheet's mapping and first rows, before a read, with the user's corrections applied as
 * `readDocument` would apply them. Spreadsheets only; no model.
 */
export async function previewDocument(
  file: DocumentFile,
  mapping?: MappingOverride,
): Promise<DocumentPreview> {
  const detected = detectFormat(file);
  if (!detected.ok) return { status: 'failed', reason: detected.reason };
  if (detected.format !== 'csv' && detected.format !== 'xlsx') {
    return { status: 'failed', reason: 'a preview exists for spreadsheets only' };
  }
  const grid = await sheetsOf(detected.format, file.bytes);
  if (!grid.ok) return { status: 'failed', reason: grid.reason };
  return {
    status: 'preview',
    format: detected.format,
    sheets: previewSheets(grid.sheets, mapping),
  };
}
