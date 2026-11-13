// Extraction, no UI. The real parser arrives in S03.
import type { ParsedPromotion } from '@betpromo/domain';

export interface Page {
  readonly html: string;
  readonly url: string;
}

/** Reads one page and returns every promotion it states. */
export type Parser = (page: Page) => Promise<ParsedPromotion[]>;

/** S01 placeholder: finds nothing. Proves the scorecard measures, not that parsing works. */
export const stubParser: Parser = () => Promise.resolve([]);
