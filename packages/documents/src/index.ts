// Document parsing (S11): PDF, DOCX, TXT, CSV and XLSX into promotions.
export { detectFormat } from './detect.ts';
export { normaliseLine, proseText } from './prose-text.ts';
export type { DocumentText } from './prose-text.ts';
export { previewDocument, readDocument } from './read.ts';
export type { DocumentPreview, DocumentReport, DocumentResult, ReadOptions } from './read.ts';
export { MAPPABLE_FIELDS } from './mapping.ts';
export type {
  ColumnMapping,
  MappableField,
  MappingOverride,
  SheetMapping,
  SheetOverride,
} from './mapping.ts';
export type { ColumnTarget } from './headers.ts';
export type { SheetPreview, SheetReport } from './sheet-promotions.ts';
export type { DocumentFile, DocumentFormat, DocumentPromotion, SourceLocation } from './types.ts';
