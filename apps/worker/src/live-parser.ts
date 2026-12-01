/**
 * The real parser for one scan target: S03's item-mode extraction over the page's reduced text,
 * reading only the operator's active verticals (CLAUDE.md rule 8). The model id lives in the
 * single models module (rule 9); nothing here names one.
 */
import type { ModelClient, ParseReport, Parser } from '@betpromo/parser';
import { ITEM_PASSES, extractPromotions, pageTitle, reduceHtml } from '@betpromo/parser';
import type { ScanTarget } from './scan.ts';

/**
 * The model failed on this page (M12). Thrown, not returned as an empty list: an empty list is a
 * claim that the page has no promotions, which would store a D11 key and hide the failure.
 * `scanCompetitor` turns the throw into an item error and the scan is reported incomplete.
 */
export class ParseFailed extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.name = 'ParseFailed';
    this.reason = reason;
  }
}

export function liveParser(
  target: ScanTarget,
  opts: {
    readonly client: ModelClient;
    readonly capturedAt: string;
    /** Receives every page's parse report, a failed page's too, before the parser returns. */
    readonly onReport?: (r: ParseReport) => void;
  },
): Parser {
  const verticals = new Set(target.active_verticals);
  return async (page) => {
    const title = pageTitle(page.html);
    const { promotions, report } = await extractPromotions(
      {
        text: reduceHtml(page.html),
        url: page.url,
        capturedAt: opts.capturedAt,
        ...(title === '' ? {} : { title }),
      },
      { client: opts.client, verticals, passes: ITEM_PASSES },
    );
    opts.onReport?.(report);
    if (report.failed !== undefined) throw new ParseFailed(report.failed);
    return promotions;
  };
}

/**
 * Hands a page's parse report from the parser to `scanCompetitor` without changing `Parser`: pass
 * `onReport` to `liveParser` and `take` as `ScanDeps.takeReport`. Each report is taken once, so a
 * report is never counted for another page.
 */
export function parseReportBox(): {
  readonly onReport: (r: ParseReport) => void;
  readonly take: () => ParseReport | undefined;
} {
  let last: ParseReport | undefined;
  return {
    onReport: (r) => {
      last = r;
    },
    take: () => {
      const r = last;
      last = undefined;
      return r;
    },
  };
}
