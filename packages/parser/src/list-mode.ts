/**
 * List mode (list-pages design, 2026-11-15): a list page or list endpoint only finds promotions.
 * The model returns the names of the promotions it lists and nothing else — no logic, terms or
 * values, which come only from each promotion's own page (item mode). The gate keeps a name only
 * when it is on the page.
 */
import type { ListedPromotion } from '@betpromo/domain';
import type { GateResultOf, Rejected } from './gate.ts';
import { untraceableLines } from './reduce.ts';

type Json = Record<string, unknown>;

export const LIST_RULES = `## What to return

You read the text of one competitor promotions list page. It is only used to find the promotions:
everything else about a promotion is read later from each promotion's own page. Return the name of
every promotion the page lists, in page order, and nothing else.

- Every promotion card counts, and each card counts even when two cards look the same.
- Not promotions, even when they are shown as promotion cards: product features and betting tools
  (quick bet, bet builder, edit bet, cash out, counter offers, bet sharing), live RTP or game data,
  how-to guides, apps and bots, affiliate programmes, charity appeals, food or drink menus and
  jackpot game categories. Leave them out. Land-based club offers (prizes, gifts) are promotions.
- Hidden content (inactive tabs, closed popups, old templates still in the HTML) is ignored.

## name

Each card's title, copied verbatim from the page text: keep capitals, symbols and emoji; never
translate, shorten or add words. Leave out the "#" or "- " markers of the page text.

## Output

Return {"promotions": [{"name": "…"}, …]}. A page that lists no promotion returns
{"promotions": []}.`;

export function buildListInstructions(): string {
  return [
    "You find the promotions on a betting or casino operator's promotions list page. You return",
    'their names only.',
    '',
    LIST_RULES,
  ].join('\n');
}

export function listOutputJsonSchema(): Json {
  const listed = {
    type: 'object',
    properties: { name: { type: 'string' } },
    required: ['name'],
    additionalProperties: false,
  };
  return {
    type: 'object',
    properties: { promotions: { type: 'array', items: listed } },
    required: ['promotions'],
    additionalProperties: false,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Names on the page are kept, in the order given; anything else is rejected with a reason. */
export function listGate(items: readonly unknown[], text: string): GateResultOf<ListedPromotion> {
  const accepted: ListedPromotion[] = [];
  const rejected: Rejected[] = [];
  items.forEach((item, index) => {
    const name = isRecord(item) && typeof item['name'] === 'string' ? item['name'].trim() : '';
    const reject = (reason: string): void => {
      rejected.push({ index, name: name === '' ? '(no name)' : name, reasons: [reason] });
    };
    if (!isRecord(item) || Object.keys(item).some((k) => k !== 'name')) {
      return reject('not a {"name": …} object');
    }
    if (name === '') return reject('the name is empty');
    if (name.includes('\n') || untraceableLines(name, text).length > 0) {
      return reject(`name "${name}" not found on the page`);
    }
    accepted.push({ name });
    return undefined;
  });
  return { accepted, rejected };
}
