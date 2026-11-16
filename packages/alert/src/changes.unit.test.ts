import { rowOf } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { buildChangeSet } from './changes.ts';
import {
  ODDS_BOOST,
  defined,
  itemPage,
  lastScan,
  listPage,
  makePromotion,
} from './test-support.ts';

const URL_A = 'https://x.am/welcome';

const welcome = (wagering: number, name = 'Welcome Casino Offer') =>
  makePromotion({
    name,
    description: 'Get a casino bonus on your first deposit.',
    components: [
      {
        vertical: 'casino',
        answers: { attaches_to: 'deposit', effect: 'deposit_match', reward_form: 'bonus' },
        fields: { wagering_requirement: wagering, match_percent: 100 },
      },
    ],
    fields: { currency: 'AMD' },
  });

const turbo = (cashback: number, name = 'Turbo Start') =>
  makePromotion({
    name,
    description: 'Your first bet back if it loses.',
    components: [
      {
        vertical: 'sports',
        answers: { attaches_to: 'single_bet', earned_when: 'bet_loses', effect: 'stake_back' },
        fields: { cashback_percent: cashback },
      },
    ],
  });

const FREE_SPINS = {
  vertical: 'casino',
  answers: { attaches_to: 'registration', effect: 'reward', reward_form: 'free_spins' },
  fields: { spins_count: 50 },
} as const;

// Phase S05: "an email with zero significant changes is not produced at all".
describe('buildChangeSet: when there is nothing to send', () => {
  it('a first scan produces nothing (D2)', () => {
    const input = lastScan([{ pages: [itemPage(URL_A, [welcome(35)]), listPage(['Other'])] }]);
    expect(input.result.diffs.length).toBeGreaterThan(0);
    expect(buildChangeSet(input)).toBeUndefined();
  });

  it('an unchanged second scan produces nothing', () => {
    const page = itemPage(URL_A, [welcome(35)]);
    expect(buildChangeSet(lastScan([{ pages: [page] }, { pages: [page] }]))).toBeUndefined();
  });

  it('a reworded headline alone produces nothing', () => {
    const input = lastScan([
      { pages: [itemPage(URL_A, [welcome(35)])] },
      { pages: [itemPage(URL_A, [welcome(35, 'Welcome Casino Offer!')])] },
    ]);
    expect(input.result.diffs.map((d) => d.kind)).toEqual(['changed']);
    expect(buildChangeSet(input)).toBeUndefined();
  });
});

describe('buildChangeSet: significant changes', () => {
  it('a wagering change gives exactly one entry with one line', () => {
    const set = defined(
      buildChangeSet(
        lastScan([
          { pages: [itemPage(URL_A, [welcome(35)])] },
          { pages: [itemPage(URL_A, [welcome(25)])] },
        ]),
      ),
    );
    expect(set.entries).toHaveLength(1);
    const [entry] = set.entries;
    expect(entry).toMatchObject({
      promotion_id: 'p-0001',
      name: 'Welcome Casino Offer',
      status: 'changed',
      provisional: false,
      list_only: false,
      currency: 'AMD',
    });
    expect(entry?.lines).toEqual([
      {
        kind: 'field',
        field: 'wagering_requirement',
        component: {
          vertical: 'casino',
          row: rowOf(defined(welcome(25).components[0]).logic),
          index: 0,
        },
        from: 35,
        to: 25,
      },
    ]);
  });

  it('a reword together with a cashback change keeps only the cashback line', () => {
    const set = defined(
      buildChangeSet(
        lastScan([
          { pages: [itemPage('https://x.am/turbo', [turbo(100)])] },
          { pages: [itemPage('https://x.am/turbo', [turbo(50, 'Turbo Start Plus')])] },
        ]),
      ),
    );
    expect(set.entries).toHaveLength(1);
    expect(set.entries[0]?.lines.map((l) => (l.kind === 'field' ? l.field : l.kind))).toEqual([
      'cashback_percent',
    ]);
  });

  it('a component addition gives one line naming the component', () => {
    const before = welcome(35);
    const after = makePromotion({
      name: before.name,
      description: 'Get a casino bonus on your first deposit.',
      components: [
        {
          vertical: 'casino',
          answers: { attaches_to: 'deposit', effect: 'deposit_match', reward_form: 'bonus' },
          fields: { wagering_requirement: 35, match_percent: 100 },
        },
        FREE_SPINS,
      ],
      fields: { currency: 'AMD' },
    });
    const set = defined(
      buildChangeSet(
        lastScan([{ pages: [itemPage(URL_A, [before])] }, { pages: [itemPage(URL_A, [after])] }]),
      ),
    );
    expect(set.entries).toHaveLength(1);
    expect(set.entries[0]?.lines).toEqual([
      {
        kind: 'component_added',
        component: { vertical: 'casino', row: rowOf(defined(after.components[1]).logic), index: 1 },
      },
    ]);
    expect(set.entries[0]?.pills).toHaveLength(2);
  });

  it('a card seen only on a list is new, list only, with no pills (Review Focus 3)', () => {
    const set = defined(
      buildChangeSet(
        lastScan([{ pages: [listPage(['A one'])] }, { pages: [listPage(['A one', 'B two'])] }]),
      ),
    );
    expect(set.entries).toEqual([
      {
        promotion_id: 'p-0002',
        name: 'B two',
        status: 'new',
        pills: [],
        parts: 0,
        list_only: true,
        provisional: false,
        lines: [],
      },
    ]);
  });

  it('an expired promotion takes its pills from the state before the scan (Review Focus 5)', () => {
    const boost = makePromotion({ name: 'Friday Boost', components: [ODDS_BOOST] });
    const other = itemPage('https://x.am/other', [turbo(100)]);
    const both = [itemPage('https://x.am/friday', [boost]), other];
    const set = defined(
      buildChangeSet(lastScan([{ pages: both }, { pages: [other] }, { pages: [other] }])),
    );
    expect(set.entries).toEqual([
      {
        promotion_id: 'p-0001',
        name: 'Friday Boost',
        status: 'expired',
        pills: [{ vertical: 'sports', row: 'odds_boost' }],
        parts: 1,
        list_only: false,
        provisional: false,
        lines: [],
      },
    ]);
  });

  it('orders entries new, changed, expired', () => {
    const boost = makePromotion({ name: 'Friday Boost', components: [ODDS_BOOST] });
    const friday = itemPage('https://x.am/friday', [boost]);
    const set = defined(
      buildChangeSet(
        lastScan([
          { pages: [friday, itemPage(URL_A, [welcome(35)])] },
          { pages: [itemPage(URL_A, [welcome(35)])] },
          { pages: [itemPage(URL_A, [welcome(25)]), itemPage('https://x.am/t', [turbo(10)])] },
        ]),
      ),
    );
    expect(set.entries.map((e) => e.status)).toEqual(['new', 'changed', 'expired']);
  });

  it('carries the scan being incomplete', () => {
    const set = defined(
      buildChangeSet(
        lastScan([
          { pages: [listPage(['A one'])] },
          { pages: [listPage(['A one', 'B two'])], complete: false },
        ]),
      ),
    );
    expect(set).toMatchObject({
      competitor: 'x.am',
      complete: false,
      scanned_at: '2026-11-17T02:00:00.000Z',
    });
  });

  it('marks a provisional match (decision 40)', () => {
    const friday = makePromotion({
      name: 'Friday Super Sport Boost',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 10 } }],
      description: 'Boosted odds on the big match every Friday.',
    });
    const weekend = makePromotion({
      name: 'Weekend Mega Sport Boost',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 25 } }],
      description: 'Boosted odds on selected games every weekend.',
    });
    const input = lastScan([
      { pages: [itemPage('https://x.am/friday', [friday])] },
      { pages: [itemPage('https://x.am/weekend', [weekend])] },
    ]);
    expect(input.result.provisional).toHaveLength(1);
    const set = defined(buildChangeSet(input));
    expect(set.entries).toHaveLength(1);
    expect(set.entries[0]).toMatchObject({ status: 'changed', provisional: true });
  });

  it('a provisional entry names the promotion it was matched to, even though a rename is quiet', () => {
    const friday = makePromotion({
      name: 'Friday Super Sport Boost',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 10 } }],
      description: 'Boosted odds on the big match every Friday.',
    });
    const weekend = makePromotion({
      name: 'Weekend Mega Sport Boost',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 25 } }],
      description: 'Boosted odds on selected games every weekend.',
    });
    const set = defined(
      buildChangeSet(
        lastScan([
          { pages: [itemPage('https://x.am/friday', [friday])] },
          { pages: [itemPage('https://x.am/weekend', [weekend])] },
        ]),
      ),
    );
    expect(set.entries[0]).toMatchObject({
      name: 'Weekend Mega Sport Boost',
      matched_to: 'Friday Super Sport Boost',
    });
  });

  it('a sure match carries no matched_to', () => {
    const set = defined(
      buildChangeSet(
        lastScan([
          { pages: [itemPage(URL_A, [welcome(35)])] },
          { pages: [itemPage(URL_A, [welcome(25)])] },
        ]),
      ),
    );
    expect(set.entries[0]).not.toHaveProperty('matched_to');
  });

  // Final review C1: decision 40 — an ambiguous match is shown, never hidden.
  it('a provisional match whose only diff is a quiet rename is still reported', () => {
    const fri = makePromotion({
      name: 'Friday Super Sport Boost',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 10 } }],
      description: 'Boosted odds on the big match every Friday.',
    });
    const wkd = makePromotion({
      name: 'Weekend Mega Sport Boost',
      components: [{ ...ODDS_BOOST, fields: { max_stake: 10 } }],
      description: 'Boosted odds on selected games every weekend.',
    });
    const input = lastScan([
      { pages: [itemPage('https://x.am/friday', [fri])] },
      { pages: [itemPage('https://x.am/weekend', [wkd])] },
    ]);
    expect(input.result.provisional).toHaveLength(1);
    expect(input.result.diffs.map((d) => (d.kind === 'changed' ? d.field : d.kind))).toEqual([
      'name',
    ]);
    expect(defined(buildChangeSet(input)).entries).toEqual([
      expect.objectContaining({
        status: 'changed',
        provisional: true,
        matched_to: 'Friday Super Sport Boost',
        lines: [],
      }),
    ]);
  });

  // Final review I1: D2 is "first scan of a competitor", not "no promotions stored".
  it('a competitor whose promotions all ended still alerts on a new one', () => {
    const set = buildChangeSet(
      lastScan([
        { pages: [listPage(['A one'])] },
        { pages: [listPage([], 'empty-1')] },
        { pages: [listPage([], 'empty-2')] },
        { pages: [listPage(['B two'])] },
      ]),
    );
    expect(set?.entries).toEqual([expect.objectContaining({ name: 'B two', status: 'new' })]);
  });

  it('a first scan that found nothing makes the next scan a normal one', () => {
    const set = buildChangeSet(
      lastScan([{ pages: [listPage([], 'empty')] }, { pages: [listPage(['B two'])] }]),
    );
    expect(set?.entries).toEqual([expect.objectContaining({ name: 'B two', status: 'new' })]);
  });

  // Final review I2: reading a known card's own page for the first time is not "components added".
  it('a list-only promotion whose own page is read later is reported as first read, not as added parts', () => {
    const boost = makePromotion({ name: 'Friday Boost', components: [ODDS_BOOST] });
    const input = lastScan([
      { pages: [listPage(['Friday Boost'])] },
      { pages: [listPage(['Friday Boost']), itemPage('https://x.am/friday', [boost])] },
    ]);
    expect(input.result.diffs.map((d) => d.kind)).toEqual(['component_added']);
    expect(defined(buildChangeSet(input)).entries).toEqual([
      expect.objectContaining({
        name: 'Friday Boost',
        status: 'changed',
        first_read: true,
        pills: [{ vertical: 'sports', row: 'odds_boost' }],
        lines: [],
      }),
    ]);
  });

  // Final review I4: each side of a money value carries the currency its own scan stated.
  it('keeps the currency the earlier scan stated (none) for the old side', () => {
    const bonus = (max: number, currency?: string) =>
      makePromotion({
        name: 'Welcome Casino Offer',
        description: 'Get a casino bonus on your first deposit.',
        components: [
          {
            vertical: 'casino',
            answers: { attaches_to: 'deposit', effect: 'deposit_match', reward_form: 'bonus' },
            fields: { max_bonus: max },
          },
        ],
        ...(currency === undefined ? {} : { fields: { currency } }),
      });
    const set = defined(
      buildChangeSet(
        lastScan([
          { pages: [itemPage(URL_A, [bonus(50000)])] },
          { pages: [itemPage(URL_A, [bonus(100000, 'AMD')])] },
        ]),
      ),
    );
    expect(set.entries[0]).toMatchObject({ currency: 'AMD' });
    expect(set.entries[0]).not.toHaveProperty('currency_before');
  });

  it('records the earlier currency when it was stated', () => {
    const set = defined(
      buildChangeSet(
        lastScan([
          { pages: [itemPage(URL_A, [welcome(35)])] },
          { pages: [itemPage(URL_A, [welcome(25)])] },
        ]),
      ),
    );
    expect(set.entries[0]).toMatchObject({ currency: 'AMD', currency_before: 'AMD', parts: 1 });
  });

  // Owner 2026-11-16: a new promotion shows 2–3 key terms from its row's columns, as stated.
  describe('key terms', () => {
    const DEPOSIT = {
      vertical: 'casino',
      answers: { attaches_to: 'deposit', effect: 'deposit_match', reward_form: 'bonus' },
    } as const;
    const SIGNUP = {
      vertical: 'casino',
      answers: { attaches_to: 'registration', effect: 'reward', reward_form: 'free_spins' },
    } as const;
    const newOne = (promotion: ReturnType<typeof makePromotion>) =>
      defined(
        buildChangeSet(
          lastScan([
            { pages: [listPage(['Other'])] },
            { pages: [listPage(['Other']), itemPage('https://x.am/new', [promotion])] },
          ]),
        ),
      ).entries.find((e) => e.status === 'new');

    it('takes stated values from the row columns, in column order', () => {
      const entry = newOne(
        makePromotion({
          name: 'Welcome Casino Offer',
          description: 'Get a casino bonus on your first deposit.',
          components: [
            {
              ...DEPOSIT,
              fields: {
                wagering_requirement: 35,
                max_bonus: 50000,
                match_percent: 100,
                expiry_days: 7,
              },
            },
          ],
          fields: { currency: 'AMD' },
        }),
      );
      expect(entry?.terms).toEqual([
        { field: 'match_percent', value: 100 },
        { field: 'max_bonus', value: 50000 },
        { field: 'wagering_requirement', value: 35 },
      ]);
    });

    it('goes round the parts, one term each, before a second term of any part', () => {
      const entry = newOne(
        makePromotion({
          name: 'Welcome Casino Offer',
          description: 'Get a casino bonus on your first deposit.',
          components: [
            { ...DEPOSIT, fields: { match_percent: 100, max_bonus: 50000 } },
            { ...SIGNUP, fields: { spins_count: 50 } },
          ],
        }),
      );
      expect(entry?.terms).toEqual([
        { field: 'match_percent', value: 100 },
        { field: 'spins_count', value: 50 },
        { field: 'max_bonus', value: 50000 },
      ]);
    });

    it('skips a long free-text value instead of cutting it', () => {
      const entry = newOne(
        makePromotion({
          name: 'Goal Guarantee',
          description: 'Your bet is paid as a winner when your team leads by two goals.',
          components: [
            {
              vertical: 'sports',
              answers: { effect: 'paid_as_winner', earned_when: 'match_event' },
              fields: {
                trigger_condition: 'If your team leads by two goals at any point during the match',
                sport: 'Football',
              },
            },
          ],
        }),
      );
      expect(entry?.terms).toEqual([{ field: 'sport', value: 'Football' }]);
    });

    it('a promotion with no stated column has no terms key', () => {
      const entry = newOne(makePromotion({ name: 'Friday Boost', components: [ODDS_BOOST] }));
      expect(entry).not.toHaveProperty('terms');
    });

    it('a card seen only on a list has no terms', () => {
      const set = defined(
        buildChangeSet(
          lastScan([{ pages: [listPage(['A'])] }, { pages: [listPage(['A', 'B two'])] }]),
        ),
      );
      expect(set.entries[0]).not.toHaveProperty('terms');
    });
  });
});
