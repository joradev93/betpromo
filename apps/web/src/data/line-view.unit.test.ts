/** The line page's address (S10h spec §2 goal 1): one key per comparison line, checked. */
import { parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import {
  componentsOnLine,
  gameWarning,
  gamesOnLine,
  lineHref,
  onlyAsOption,
  parseLineKey,
} from './line-view.ts';

const ACTIVE = ['casino'] as const;

describe('parseLineKey', () => {
  it('reads a line of an active vertical', () => {
    expect(
      parseLineKey({ vertical: 'casino', row: 'signup_reward', form: 'free_spins' }, ACTIVE),
    ).toEqual({ vertical: 'casino', row: 'signup_reward', form: 'free_spins' });
  });

  it('reads the not-stated form', () => {
    expect(
      parseLineKey({ vertical: 'casino', row: 'cashback', form: 'not_stated' }, ACTIVE)?.form,
    ).toBe('not_stated');
  });

  it.each([
    ['an unknown row', { vertical: 'casino', row: 'nope', form: 'bonus' }],
    [
      'a row that is not a comparison row',
      { vertical: 'casino', row: 'unclassified', form: 'bonus' },
    ],
    ['an unknown form', { vertical: 'casino', row: 'deposit_offer', form: 'nope' }],
    ['multi', { vertical: 'multi', row: 'deposit_offer', form: 'bonus' }],
    ['an inactive vertical', { vertical: 'live_casino', row: 'deposit_offer', form: 'bonus' }],
    ['an unknown vertical', { vertical: 'nope', row: 'deposit_offer', form: 'bonus' }],
  ])('refuses %s', (_, params) => {
    expect(parseLineKey(params, ACTIVE)).toBeUndefined();
  });
});

describe('lineHref', () => {
  const key = { vertical: 'casino', row: 'signup_reward', form: 'free_spins' } as const;

  it('is the line page path', () => {
    expect(lineHref(key)).toBe('/compare/casino/signup_reward/free_spins');
  });

  it('opens a tab when given', () => {
    expect(lineHref(key, 'draft')).toBe('/compare/casino/signup_reward/free_spins?tab=draft');
  });
});

describe('componentsOnLine', () => {
  const promotion = parsePromotion({
    name: 'Welcome',
    raw_text: 'Welcome\nSign up. Get spins. free spins. Deposit. match. bonus',
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'registration', evidence: 'Sign up' },
          effect: { value: 'reward', evidence: 'Get spins' },
          reward_form: { value: 'free_spins', evidence: 'free spins' },
        },
      },
      {
        vertical: 'multi',
        logic: {
          attaches_to: { value: 'deposit', evidence: 'Deposit' },
          effect: { value: 'deposit_match', evidence: 'match' },
          reward_form: { value: 'bonus', evidence: 'bonus' },
        },
      },
    ],
  });

  it('lists only the components that compute to the line', () => {
    expect(
      componentsOnLine(promotion, { vertical: 'casino', row: 'signup_reward', form: 'free_spins' }),
    ).toEqual([0]);
  });

  it('counts a multi component on the vertical, as /compare does', () => {
    expect(
      componentsOnLine(promotion, { vertical: 'casino', row: 'deposit_offer', form: 'bonus' }),
    ).toEqual([1]);
  });
});

describe('games on a line (second user test, 2026-12-02)', () => {
  const tournament = (name: string, games?: readonly string[], game?: string) =>
    parsePromotion({
      name,
      raw_text: `${name}\nPlay and rank. Win cash prizes.`,
      components: [
        {
          vertical: 'casino',
          logic: {
            attaches_to: { value: 'play', evidence: 'Play' },
            earned_when: { value: 'rank', evidence: 'rank' },
            reward_form: { value: 'cash', evidence: 'cash prizes' },
          },
          ...(games === undefined ? {} : { eligible_games: games }),
          ...(game === undefined ? {} : { game_name: game }),
        },
      ],
    });
  const party = (id: string, label: string, ...ps: ReturnType<typeof tournament>[]) => ({
    id,
    label,
    promotions: ps.map((p, i) => ({
      id: `${id}-${String(i)}`,
      name: p.name,
      promotion: p,
      onLine: [0],
    })),
  });

  it('lists the games the components on the line state, each once', () => {
    const p = tournament('Dice fest', ['Backgammon cash tables', 'Nardy'], 'Nardy');
    expect(gamesOnLine(p, [0])).toEqual(['Backgammon cash tables', 'Nardy']);
    expect(gamesOnLine(tournament('Open'), [0])).toEqual([]);
  });

  it('warns when two parties name games and share none', () => {
    const warning = gameWarning([
      party('you', 'You', tournament('Dice fest', ['Backgammon cash tables'])),
      party('c', 'toto.example', tournament('Slot royal', ['Olympian Legends'])),
      party('d', 'quiet.example', tournament('Open')),
    ]);
    expect(warning).toEqual([
      { label: 'You', games: ['Backgammon cash tables'] },
      { label: 'toto.example', games: ['Olympian Legends'] },
    ]);
  });

  it('does not warn when the games overlap (any case), or only one party names games', () => {
    expect(
      gameWarning([
        party('you', 'You', tournament('A', ['Olympian Legends', 'Hungry Wolf'])),
        party('c', 'toto.example', tournament('B', ['OLYMPIAN LEGENDS'])),
      ]),
    ).toBeUndefined();
    expect(
      gameWarning([
        party('you', 'You', tournament('A', ['Backgammon cash tables'])),
        party('c', 'toto.example', tournament('B')),
      ]),
    ).toBeUndefined();
  });
});

describe('onlyAsOption (user test 8: one welcome offer counted as several gaps)', () => {
  const signup = (form: string, choice?: string) => ({
    vertical: 'casino',
    logic: {
      attaches_to: { value: 'registration', evidence: 'Register' },
      effect: { value: 'reward', evidence: 'get' },
      reward_form: { value: form, evidence: form === 'free_spins' ? 'free spins' : 'free bets' },
    },
    ...(choice === undefined ? {} : { choice_group: choice }),
  });
  const key = { vertical: 'casino', row: 'signup_reward', form: 'free_spins' } as const;

  it('is true when the parts on the line are options the player picks one of', () => {
    const offer = parsePromotion({
      name: 'Welcome',
      raw_text: 'Register and get free spins or free bets',
      components: [signup('free_spins', 'A'), signup('free_bet', 'A')],
    });
    expect(onlyAsOption(offer, key)).toBe(true);
  });

  it('is false for a part every player gets, and for a promotion not on the line', () => {
    const plain = parsePromotion({
      name: 'Welcome',
      raw_text: 'Register and get free spins',
      components: [signup('free_spins')],
    });
    expect(onlyAsOption(plain, key)).toBe(false);
    expect(onlyAsOption(plain, { ...key, form: 'cash' })).toBe(false);
  });
});
