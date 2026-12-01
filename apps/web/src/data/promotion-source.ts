/**
 * The page a promotion drawer's "Open on <site>" link opens (backlog item 11): only a URL a scan
 * actually read, never a guessed one. Pure. Relative imports only in this folder.
 */
import type { ParsedPromotion, PromotionRecord, PromotionStatus } from '@betpromo/domain';
import type { PageState } from '@betpromo/identity';
import { normaliseUrl } from '@betpromo/identity';

/** One promotion as the shared promotion drawer shows it (components/promotion). */
export interface DrawerPromotion {
  /** The `PromotionRecord` id, or the `own_promotions` id for the operator's own. */
  readonly id: string;
  readonly name: string;
  readonly promotion: ParsedPromotion;
  /** A competitor record's status; absent for the operator's own promotions. */
  readonly status?: PromotionStatus;
  /** The page a scan read it from (`sourceUrlOf`); absent when none is known. */
  readonly sourceUrl?: string;
}

/** The value as an absolute http(s) URL, or undefined: nothing else may become a link. */
export function webUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The pages that show a promotion under one name, newest evidence first: for each stored page
 * with a list card or a parsed promotion of that name, the card's link (normalised, as anchors
 * are) or the page itself.
 */
function shownAt(pages: readonly PageState[], name: string): { own: string[]; on: string[] } {
  const own: string[] = [];
  const on: string[] = [];
  for (const page of pages) {
    for (const o of page.observations) {
      if (o.kind === 'listed' && o.listed.name === name) {
        if (o.listed.url !== undefined) own.push(normaliseUrl(o.listed.url));
        on.push(page.url);
      } else if (o.kind === 'parsed' && o.promotion.name === name) {
        own.push(normaliseUrl(page.url));
        on.push(page.url);
      }
    }
  }
  return { own, on };
}

const firstWebUrl = (values: readonly string[]): string | undefined => {
  for (const value of values) {
    const url = webUrl(value);
    if (url !== undefined) return url;
  }
  return undefined;
};

/**
 * The source page of one competitor record, in this order:
 * 1. its own page (a `page_url` anchor). The identity engine keeps every anchor a record ever had,
 *    so a promotion that moved has several: the one a stored page shows under its current name
 *    wins, then one shown under an older name, and only then any of them;
 * 2. the page the scan read it from: a stored page that lists it, or holds it among several
 *    promotions, under its current name first, then an older one (names are matched verbatim);
 * 3. the competitor's list page, only when it has exactly one (a stored page with list cards):
 *    with several, picking one would be a guess.
 * Undefined when none is known. Only absolute http(s) URLs qualify.
 */
export function sourceUrlOf(
  record: PromotionRecord,
  pages: readonly PageState[],
): string | undefined {
  const anchors = record.anchors.filter((a) => a.kind === 'page_url').map((a) => a.value);
  const names = [record.name, ...record.known_names.filter((n) => n !== record.name)];
  const shown = names.map((name) => shownAt(pages, name));
  for (const { own } of shown) {
    const url = firstWebUrl(own.filter((u) => anchors.includes(u)));
    if (url !== undefined) return url;
  }
  const anchored = firstWebUrl(anchors);
  if (anchored !== undefined) return anchored;
  for (const { on } of shown) {
    const url = firstWebUrl(on);
    if (url !== undefined) return url;
  }
  const lists = pages.filter((page) => page.observations.some((o) => o.kind === 'listed'));
  return lists.length === 1 ? firstWebUrl(lists.map((page) => page.url)) : undefined;
}
