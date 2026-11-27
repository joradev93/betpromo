/**
 * A promotion's own page, as fetched, turned into what the parser reads and the D11 text hash.
 * Logic, amounts and terms come only from this page (docs/logic-taxonomy.md rule 2.4).
 *
 * A page with no text, a known block page that answers HTTP 200 (a challenge, a country block, an
 * app shell), or a JSON item with none of its named fields, is a failed load: it counts toward an
 * incomplete scan, never as a promotion that lost its terms.
 */
import { createHash } from 'node:crypto';
import type { Vertical } from '@betpromo/domain';
import { endpointTextHash, pageTextHash } from '@betpromo/identity';
import type { ItemContent } from '@betpromo/manifest';
import { canonicalUrl, valueAt } from '@betpromo/manifest';
import type { Page } from '@betpromo/parser';
import { pageTitle, reduceHtml } from '@betpromo/parser';

/**
 * Block pages seen on the target sites (fixtures/probe/verdicts.md, S02 and its prior
 * observations), matched case-insensitively on the page's cleaned text. A real page can carry the
 * same words (a no-JavaScript notice, a Cloudflare bot script), so only a short page is judged a
 * block page. A new kind is added here when it is seen, never guessed.
 */
const BLOCK_MARKERS: readonly (readonly [RegExp, string])[] = [
  [/just a moment\.\.\./i, 'Cloudflare challenge'],
  [/attention required! \| cloudflare/i, 'Cloudflare block'],
  [/sorry, you have been blocked/i, 'Cloudflare block'],
  [/cannot detect which country you are trying to access from/i, 'country block'],
  [/you need to enable javascript to run this app/i, 'app shell without content'],
];

/** A block page says little; a promotion page with terms says more than this. */
const BLOCK_PAGE_MAX_CHARS = 1000;

export function blockPageReason(html: string): string | undefined {
  const text = `${pageTitle(html)}\n${reduceHtml(html)}`;
  if (text.length > BLOCK_PAGE_MAX_CHARS) return undefined;
  const hit = BLOCK_MARKERS.find(([re]) => re.test(text));
  return hit === undefined ? undefined : `a block page (${hit[1]})`;
}

export type ItemPageResult =
  | { readonly ok: true; readonly page: Page; readonly text_hash: string }
  | { readonly ok: false; readonly reason: string };

export function itemPage(content: ItemContent, body: string, pageUrl: string): ItemPageResult {
  if (content.kind === 'html') {
    const blocked = blockPageReason(body);
    if (blocked !== undefined) return { ok: false, reason: blocked };
    if (reduceHtml(body).trim() === '') return { ok: false, reason: 'the page has no text' };
    return { ok: true, page: { html: body, url: pageUrl }, text_hash: pageTextHash(body) };
  }
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return { ok: false, reason: 'the response is not JSON' };
  }
  const present: Record<string, string> = {};
  for (const path of content.fields) {
    const value = valueAt(json, path);
    if (typeof value === 'string' && value.trim() !== '') present[path] = value;
    else if (typeof value === 'number') present[path] = String(value);
  }
  const values = Object.values(present);
  if (values.length === 0) {
    return {
      ok: false,
      reason: `none of the fields ${content.fields.join(', ')} is in the response`,
    };
  }
  return {
    ok: true,
    page: { html: values.map((v) => `<section>${v}</section>`).join('\n'), url: pageUrl },
    text_hash: endpointTextHash(present),
  };
}

/**
 * Why a fetched item page is not the promotion's page, or undefined. A site that drops a promotion
 * often sends its old link to the home page, to a list, or to a parent path (an index page such
 * as `/promotions`); that page is a failed load, never the promotion's terms. Only those landings
 * count: a redirect to the same page in another spelling (https, "www.", a trailing slash, a
 * language prefix) or to another page (a renamed slug) is followed as a normal load.
 */
export function redirectReason(
  requestUrl: string,
  finalUrl: string | undefined,
  listPages: readonly string[],
): string | undefined {
  if (finalUrl === undefined) return undefined;
  let landed: string;
  try {
    landed = canonicalUrl(finalUrl, requestUrl);
  } catch {
    return `redirected to ${finalUrl}`;
  }
  if (landed === canonicalUrl(requestUrl, requestUrl)) return undefined;
  const to = new URL(landed);
  const from = new URL(canonicalUrl(requestUrl, requestUrl));
  const root = to.pathname === '/';
  const list = listPages.some((p) => canonicalUrl(p, p) === landed);
  const parent = to.host === from.host && from.pathname.startsWith(`${to.pathname}/`);
  return root || list || parent ? `redirected to ${finalUrl}` : undefined;
}

/**
 * The D11 key of an item page: its text hash, the operator's active verticals and the parser
 * version. The same key as last time means the stored result was read from this text, for these
 * verticals, by this parser, and the AI is not called again.
 */
export function parseKey(
  textHash: string,
  verticals: readonly Vertical[],
  parserVersion: string,
): string {
  return createHash('sha256')
    .update(`${textHash}\n${[...verticals].sort().join(',')}\n${parserVersion}`)
    .digest('hex');
}
