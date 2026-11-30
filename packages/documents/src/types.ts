// Shared types for document parsing (S11). A document yields promotions, and every
// promotion keeps the places in the file it was read from.
import type { ParsedPromotion } from '@betpromo/domain';

export type DocumentFormat = 'pdf' | 'docx' | 'txt' | 'csv' | 'xlsx';

export interface DocumentFile {
  readonly bytes: Uint8Array;
  readonly filename: string;
}

/** Where a text line or row came from, as fine as the format gives. Every number is 1-based. */
export type SourceLocation =
  // Spreadsheet: the row number as the file shows it (empty rows counted).
  | { readonly sheet?: string; readonly row: number }
  // PDF: the page, and the line within the page, counting that page's non-empty lines.
  | { readonly page: number; readonly line: number }
  // TXT: the line in the file, counting every line (blank ones too), so an editor opens it there.
  | { readonly line: number }
  // DOCX: the paragraph (mammoth gives paragraphs, not lines).
  | { readonly paragraph: number };

export interface DocumentPromotion {
  readonly promotion: ParsedPromotion;
  readonly sources: readonly SourceLocation[];
}

export type Detected =
  | { readonly ok: true; readonly format: DocumentFormat; readonly note?: string }
  | { readonly ok: false; readonly reason: string };
