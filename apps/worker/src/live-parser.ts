/**
 * The real parser for one scan target: S03's item-mode extraction over the page's reduced text,
 * reading only the operator's active verticals (CLAUDE.md rule 8). The model id lives in the
 * single models module (rule 9); nothing here names one.
 */
import type { ModelClient, Parser } from '@betpromo/parser';
import { ITEM_PASSES, extractPromotions, pageTitle, reduceHtml } from '@betpromo/parser';
import type { ScanTarget } from './scan.ts';

export function liveParser(
  target: ScanTarget,
  opts: { readonly client: ModelClient; readonly capturedAt: string },
): Parser {
  const verticals = new Set(target.active_verticals);
  return async (page) => {
    const title = pageTitle(page.html);
    const { promotions } = await extractPromotions(
      {
        text: reduceHtml(page.html),
        url: page.url,
        capturedAt: opts.capturedAt,
        ...(title === '' ? {} : { title }),
      },
      { client: opts.client, verticals, passes: ITEM_PASSES },
    );
    return promotions;
  };
}
