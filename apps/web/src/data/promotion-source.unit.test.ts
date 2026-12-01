import type { Anchor, ParsedPromotion, PromotionRecord } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import type { PageState, Scan } from '@betpromo/identity';
import { applyScan, emptyState } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import { sourceUrlOf } from './promotion-source.ts';

const parsed = (name: string): ParsedPromotion => ({
  name,
  raw_text: `${name}\nOffer terms.`,
  verticals: ['casino'],
  components: [],
});

function record(
  name: string,
  anchors: readonly Anchor[] = [],
  knownNames: readonly string[] = [name],
): PromotionRecord {
  return {
    id: 'p1',
    competitor_id: 'c1',
    status: 'active',
    first_seen: '2026-11-01T00:00:00Z',
    last_seen: '2026-11-30T00:00:00Z',
    name,
    position: 0,
    anchors,
    known_fingerprints: [],
    known_names: knownNames,
    rejected_matches: [],
  };
}

const listPage = (url: string, names: readonly string[]): PageState => ({
  url,
  text_hash: url,
  observations: names.map((name) => ({ kind: 'listed', listed: { name } })),
});

const itemPage = (url: string, names: readonly string[]): PageState => ({
  url,
  text_hash: url,
  observations: names.map((name) => ({ kind: 'parsed', promotion: parsed(name) })),
});

describe('sourceUrlOf', () => {
  it("is the promotion's own page first", () => {
    const own = record('Welcome', [
      { kind: 'terms_url', value: 'https://alpha.example/terms' },
      { kind: 'page_url', value: 'https://alpha.example/promo/welcome' },
    ]);
    const pages = [listPage('https://alpha.example/promotions', ['Welcome'])];
    expect(sourceUrlOf(own, pages)).toBe('https://alpha.example/promo/welcome');
  });

  it('is the list page that listed it when it has no own page', () => {
    const pages = [
      listPage('https://alpha.example/casino', ['Spins']),
      listPage('https://alpha.example/live', ['Old name', 'Other']),
    ];
    // Matched on any name the record has had, verbatim.
    expect(sourceUrlOf(record('New name', [], ['Old name', 'New name']), pages)).toBe(
      'https://alpha.example/live',
    );
  });

  it('is the page it was read from when one page held several promotions', () => {
    const pages = [
      listPage('https://alpha.example/promotions', ['Spins']),
      itemPage('https://alpha.example/weekly', ['Reload', 'Cashback']),
    ];
    expect(sourceUrlOf(record('Cashback'), pages)).toBe('https://alpha.example/weekly');
  });

  it("is the competitor's one list page when the page that listed it is not known", () => {
    const pages = [
      itemPage('https://alpha.example/promo/a', ['A']),
      listPage('https://alpha.example/promotions', ['A']),
    ];
    expect(sourceUrlOf(record('Unseen'), pages)).toBe('https://alpha.example/promotions');
  });

  it('is nothing when several list pages could have listed it: choosing one is a guess', () => {
    const pages = [
      listPage('https://alpha.example/casino', ['A']),
      listPage('https://alpha.example/live', ['B']),
    ];
    expect(sourceUrlOf(record('Unseen'), pages)).toBeUndefined();
  });

  it('is the current page of a promotion that was renamed and moved, never its old one', () => {
    // The same offer under a new name: only its name line changes.
    const offer = (name: string): ParsedPromotion =>
      parsePromotion({
        name,
        raw_text: [
          name,
          'Play slots this week and climb the leaderboard.',
          'The top 50 players share a prize pool of 10,000 EUR in cash.',
          'Wagering 1x. Minimum bet 0.20 EUR. Ends on Sunday at midnight.',
        ].join('\n'),
        components: [
          {
            vertical: 'casino',
            logic: {
              attaches_to: { value: 'play', evidence: 'Play slots' },
              effect: { value: 'reward', evidence: 'share a prize pool' },
              reward_form: { value: 'cash', evidence: 'in cash' },
            },
          },
        ],
      });
    const before = offer('LUCKY RUSH LEADERBOARDS');
    const after = offer('WEEKLY SLOT CHALLENGE');
    const scan = (at: string, url: string, promotion: ParsedPromotion): Scan => ({
      competitor_id: 'c1',
      scanned_at: at,
      complete: true,
      pages: [{ url, kind: 'item', text_hash: url, observations: [{ kind: 'parsed', promotion }] }],
    });
    let next = 0;
    const id = () => `p${String(++next)}`;
    const first = applyScan(
      emptyState('c1'),
      scan('2026-11-30T00:00:00Z', 'https://leo.example/promotions/lucky-rush', before),
      id,
    ).state;
    const second = applyScan(
      first,
      scan('2026-12-01T00:00:00Z', 'https://leo.example/promotions/weekly-slot-challenge', after),
      id,
    ).state;
    const [moved] = second.promotions;
    if (moved === undefined) throw new Error('no record');
    // The identity engine keeps every anchor: the old page is still one.
    expect(moved.anchors.filter((a) => a.kind === 'page_url')).toHaveLength(2);
    expect(sourceUrlOf(moved, second.pages)).toBe(
      'https://leo.example/promotions/weekly-slot-challenge',
    );
  });

  it('prefers the page showing its current name over an old page still stored', () => {
    const moved = record(
      'New',
      [
        { kind: 'page_url', value: 'https://alpha.example/a-old' },
        { kind: 'page_url', value: 'https://alpha.example/b-new' },
      ],
      ['New', 'Old'],
    );
    const pages = [
      itemPage('https://alpha.example/a-old', ['Old']),
      itemPage('https://alpha.example/b-new', ['New']),
    ];
    expect(sourceUrlOf(moved, pages)).toBe('https://alpha.example/b-new');
    // A list card that links its own page counts the same.
    const listed: PageState = {
      url: 'https://alpha.example/promotions',
      text_hash: 'l',
      observations: [
        { kind: 'listed', listed: { name: 'New', url: 'https://alpha.example/b-new/' } },
      ],
    };
    expect(sourceUrlOf(moved, [itemPage('https://alpha.example/a-old', ['Old']), listed])).toBe(
      'https://alpha.example/b-new',
    );
    // An old name still shown somewhere comes before an anchor nothing shows.
    expect(sourceUrlOf(moved, [itemPage('https://alpha.example/a-old', ['Old'])])).toBe(
      'https://alpha.example/a-old',
    );
    // Nothing stored shows it: an anchor is still the page it was read from.
    expect(sourceUrlOf(moved, [])).toBe('https://alpha.example/a-old');
  });

  it('prefers the page showing its current name when it has no own page', () => {
    const pages = [
      listPage('https://alpha.example/old-list', ['Old']),
      listPage('https://alpha.example/new-list', ['New']),
    ];
    expect(sourceUrlOf(record('New', [], ['New', 'Old']), pages)).toBe(
      'https://alpha.example/new-list',
    );
  });

  it('is nothing when no page is known: never a guessed URL', () => {
    expect(sourceUrlOf(record('Welcome'), [])).toBeUndefined();
    expect(
      sourceUrlOf(record('Welcome'), [itemPage('https://alpha.example/promo/a', ['A'])]),
    ).toBeUndefined();
  });

  it('never links anything but a web address', () => {
    const scripted = record('Welcome', [{ kind: 'page_url', value: 'javascript:alert(1)' }]);
    expect(sourceUrlOf(scripted, [])).toBeUndefined();
    const relative = record('Welcome', [{ kind: 'page_url', value: '/promo/welcome' }]);
    expect(sourceUrlOf(relative, [listPage('https://alpha.example/p', ['X'])])).toBe(
      'https://alpha.example/p',
    );
  });
});
