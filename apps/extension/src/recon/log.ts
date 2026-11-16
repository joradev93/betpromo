/**
 * The plain-language log of a reconnaissance (decision 13; spec stage 07: "opened the Casino
 * tab", never a CSS selector). Every line comes from here.
 */
import type { Vertical } from '@betpromo/domain';
import type { Tier } from '@betpromo/manifest';

export type FailureReason = 'no_promotions_found' | 'no_item_links' | 'login_required';

export type LogEvent =
  | { readonly kind: 'opened'; readonly url: string }
  | { readonly kind: 'tabs'; readonly labels: readonly string[] }
  | { readonly kind: 'skipped'; readonly label: string; readonly vertical: Vertical }
  | { readonly kind: 'tab_failed'; readonly label: string; readonly reason: FailureReason }
  | { readonly kind: 'found'; readonly count: number }
  | { readonly kind: 'pages'; readonly count: number }
  | { readonly kind: 'clicked'; readonly count: number }
  | { readonly kind: 'list_source'; readonly tier: Tier }
  | { readonly kind: 'item_source'; readonly tier: Tier }
  | { readonly kind: 'no_own_page'; readonly count: number }
  | { readonly kind: 'failed'; readonly reason: FailureReason };

/** Characters and shapes that would show machinery to the user (selectors, paths, regexes). */
export const LOG_FORBIDDEN = /[{}[\]$#>]|\bdata\.|\/\^/;

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function place(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, '');
    return `${u.hostname.replace(/^www\./, '')}${path}`;
  } catch {
    return 'the page';
  }
}

export function logLine(e: LogEvent): string {
  switch (e.kind) {
    case 'opened':
      return `Opened ${place(e.url)}`;
    case 'tabs':
      return `Found ${plural(e.labels.length, 'tab', 'tabs')}: ${e.labels.join(', ')}`;
    case 'skipped':
      return `Skipped ${e.label} — you don't run it`;
    case 'tab_failed':
      return `Could not read the ${e.label} tab — ${
        e.reason === 'no_promotions_found'
          ? 'found no promotions on it'
          : e.reason === 'no_item_links'
            ? 'found promotions but not the way to their pages'
            : 'it shows promotions only after signing in'
      }`;
    case 'found':
      return `Found ${plural(e.count, 'promotion', 'promotions')}`;
    case 'pages':
      return `Read ${plural(e.count, 'page', 'pages')} of the list`;
    case 'clicked':
      return `Opened ${plural(e.count, 'promotion', 'promotions')} to see where each one leads`;
    case 'list_source':
      return e.tier === 'ssr'
        ? 'The list is in the page itself'
        : e.tier === 'endpoint'
          ? "The list comes from the site's own data feed"
          : 'The list needs a real browser to read';
    case 'item_source':
      return e.tier === 'ssr'
        ? "Each promotion's page can be read directly"
        : e.tier === 'endpoint'
          ? "Each promotion's terms come from the site's data feed"
          : "Each promotion's page needs a real browser to read";
    case 'no_own_page':
      return e.count === 1
        ? '1 promotion has no page of its own'
        : `${e.count} promotions have no page of their own`;
    case 'failed':
      return e.reason === 'no_promotions_found'
        ? 'Found no promotions on this page'
        : e.reason === 'no_item_links'
          ? 'Found promotions, but not the way to their own pages'
          : 'This page shows promotions only after signing in';
  }
}
