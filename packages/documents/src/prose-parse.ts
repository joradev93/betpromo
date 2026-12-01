// Prose documents through the S03 parser (S11). The document text goes in as a page, in the same
// two-pass item mode the product uses, so a promotion read from a file passes the same gate as one
// read from a web page. The gate builds raw_text from whole numbered lines, so each raw_text line
// is exactly one line of the document text, less a leading "#" or "- " marker the gate drops.
// That lets `sources` come from a whole-line lookup in the source map, with no parser change. A
// line that occurs more than once lists every place.
import type { Vertical } from '@betpromo/domain';
import type { ModelClient, ParseReport } from '@betpromo/parser';
import { ITEM_PASSES, extractPromotions } from '@betpromo/parser';
import { normaliseLine } from './prose-text.ts';
import type { DocumentText } from './prose-text.ts';
import type { DocumentPromotion, SourceLocation } from './types.ts';

export interface ParseProseOptions {
  readonly client: ModelClient;
  readonly verticals: ReadonlySet<Vertical>;
  /** YYYY-MM-DD, for the parser's missing-year rule. */
  readonly capturedAt: string;
  readonly filename: string;
}

export type ProseParse =
  | { ok: true; promotions: DocumentPromotion[]; parse: ParseReport }
  | { ok: false; reason: string; parse: ParseReport };

/** Same keys and same values; the order the keys were written in does not matter. */
function sameLocation(a: SourceLocation, b: SourceLocation): boolean {
  const left = Object.entries(a);
  const right: Record<string, unknown> = { ...b };
  return left.length === Object.keys(right).length && left.every(([k, v]) => right[k] === v);
}

/**
 * A leading "#"…"######" or "- " marker. The parser drops it when it copies a line into raw_text
 * (`MARKER` in packages/parser/src/lines.ts, which is not exported; keep the two the same).
 */
const MARKER = /^\s*(#{1,6}|-)\s+/;

/** Every location where a whole line of rawText occurs, in document order, without duplicates. */
export function sourcesOf(rawText: string, doc: DocumentText): SourceLocation[] {
  const wanted = new Set(
    rawText
      .split('\n')
      .map(normaliseLine)
      .filter((line) => line !== ''),
  );
  const found: SourceLocation[] = [];
  doc.text.split('\n').forEach((text, i) => {
    const location = doc.locations[i];
    const line = normaliseLine(text);
    if (location === undefined || !(wanted.has(line) || wanted.has(line.replace(MARKER, '')))) {
      return;
    }
    if (!found.some((f) => sameLocation(f, location))) found.push(location);
  });
  return found;
}

/** Reads a prose document's text into promotions, each with the places it was read from. */
export async function parseProse(doc: DocumentText, opts: ParseProseOptions): Promise<ProseParse> {
  const { promotions, report } = await extractPromotions(
    {
      text: doc.text,
      url: `file:${opts.filename}`,
      title: opts.filename,
      capturedAt: opts.capturedAt,
    },
    { client: opts.client, verticals: opts.verticals, passes: ITEM_PASSES },
  );
  if (report.failed !== undefined) return { ok: false, reason: report.failed, parse: report };
  // The two readings disagreed on what a promotion is: the document is not read, so it is read
  // again next time instead of being stored without that promotion (marked read by its bytes).
  if (report.unsure !== undefined && report.unsure.length > 0) {
    return {
      ok: false,
      reason: `the two readings disagreed on ${report.unsure.join(', ')}`,
      parse: report,
    };
  }
  return {
    ok: true,
    promotions: promotions.map((promotion) => ({
      promotion,
      sources: sourcesOf(promotion.raw_text, doc),
    })),
    parse: report,
  };
}
