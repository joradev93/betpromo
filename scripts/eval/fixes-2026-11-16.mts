/**
 * Ground-truth corrections of 2026-11-16 (owner decisions after runs R3/R4 and the plan review;
 * docs/superpowers/plans/2026-11-16-s03-rule-fixes.md, Task 5, edits E1–E30).
 *
 *   npx tsx scripts/eval/fixes-2026-11-16.mts --dry   prints every edit, writes nothing
 *   npx tsx scripts/eval/fixes-2026-11-16.mts         applies the edits
 *
 * Each edit names the page sentence that states it (`quotes`, checked against the promotion's
 * raw_text) or the decision that removes a value. After the edits every edited file must pass
 * expectedFileSchema, every logic evidence and every added text value of an edited promotion must
 * be in its raw_text (whitespace-normalised), and no item page may hold a field the parser never
 * writes. Component numbers are positions in expected.json before this script ran. The script
 * refuses to run twice: each edit checks the old value first.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NEVER_WRITTEN_FIELDS } from '@betpromo/parser';
import { FIXTURES_ROOT, expectedFileSchema } from './fixtures.ts';

type Json = Record<string, unknown>;
type Component = Json & { logic: Record<string, { value: string; evidence: string }> };
type Promotion = Json & { raw_text: string; components: Component[] };

interface Edit {
  readonly id: string;
  readonly fixture: string;
  /** Page sentences (or parts of one) that state the new value; each must be in raw_text. */
  readonly quotes: readonly string[];
  /** Text values this edit adds; each must be in raw_text. */
  readonly added?: readonly string[];
  readonly apply: (
    p: Promotion,
    log: (path: string, before: unknown, after: unknown) => void,
  ) => void;
}

const dry = process.argv.includes('--dry');
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
const show = (v: unknown): string => (v === undefined ? '(none)' : JSON.stringify(v));

class EditError extends Error {}

function comp(p: Promotion, i: number): Component {
  const c = p.components[i];
  if (c === undefined) throw new EditError(`no component ${i}`);
  return c;
}

/** Sets a field, checking its old value (undefined = absent) so the script never runs twice. */
function set(
  p: Promotion,
  i: number,
  key: string,
  before: unknown,
  after: unknown,
  log: (path: string, b: unknown, a: unknown) => void,
): void {
  const c = comp(p, i);
  if (JSON.stringify(c[key]) !== JSON.stringify(before)) {
    throw new EditError(`components[${i}].${key} is ${show(c[key])}, expected ${show(before)}`);
  }
  if (after === undefined) Reflect.deleteProperty(c, key);
  else c[key] = after;
  log(`components[${i}].${key}`, before, after);
}

/** Deletes a field that must be present. */
function del(
  p: Promotion,
  i: number,
  key: string,
  log: (path: string, b: unknown, a: unknown) => void,
): void {
  const c = comp(p, i);
  if (!(key in c)) throw new EditError(`components[${i}].${key} is absent`);
  set(p, i, key, c[key], undefined, log);
}

/** Renames a field, keeping its value. */
function rename(
  p: Promotion,
  i: number,
  from: string,
  to: string,
  value: unknown,
  log: (path: string, b: unknown, a: unknown) => void,
): void {
  set(p, i, from, value, undefined, log);
  set(p, i, to, undefined, value, log);
}

const TOTO_5 = 'totogaming.am-2026-11-14-5';
const TOTO_6 = 'totogaming.am-2026-11-14-6';
const VBET_4 = 'vbet.am-2026-11-14-4';
const BIG_LEAGUE = 'promos.www.adjarabet.am-2026-11-13-2';
const SPORTPOT = 'promos.www.adjarabet.am-2026-11-14';

const TOTO_5_CELL =
  "Toto Blackjack 1 Imagine Live Blackjack Ultimate Blackjack Land of Ra Casino Hold'em Lucky Wheelionaire";
const VBET_4_GAMES =
  'ՎԲԵԹ Կազինոյի (միայն սլոթեր) և Լայվ Կազինոյի ՓոփՕՔ Գեյմինգ/PopOK Gaming, Պասկալ Գեյմինգ/Pascal Gaming, ՔրիդՌումզ/CreedRoomz և Քիսս Գեյմինգ/Kiss Gaming մատակարարների խաղերում';
const TOTO_6_TIERS = ['Մարզիկ', 'Առաջատար', 'Վարպետ', 'Աստղ', 'Չեմպիոն', 'Հերոս'];
const BIG_LEAGUE_GAMES = ['All slot games', 'Crash games', 'Galaxsys games'];
const MISSIONS_3 = ['Wager 500,000 AMD', 'Wager 1,500,000 AMD', 'Wager 5,000,000 AMD'];
const MISSIONS_4 = ['Wager 7,000,000 AMD', 'Wager 20,000,000 AMD', 'Wager 40,000,000 AMD'];
const VBET_4_RANGE = { min: 450, max: 450000 };

/** A list field of a component; throws when it is not a list (the edit already ran). */
function list<T>(p: Promotion, i: number, key: string): T[] {
  const v = comp(p, i)[key];
  if (!Array.isArray(v)) throw new EditError(`components[${i}].${key} is not a list`);
  return v as T[];
}

/** toto 14-6 c3: each task's whole entry, the first raw_text line that starts with the task. */
function wholeEntries(p: Promotion, tasks: readonly string[]): string[] {
  const lines = p.raw_text.split('\n').map((l) => l.trim());
  return tasks.map((t) => {
    const line = lines.find((l) => l.startsWith(t));
    if (line === undefined) throw new EditError(`no raw_text line starts with task "${t}"`);
    return line;
  });
}

const EDITS: readonly Edit[] = [
  {
    id: 'E1',
    fixture: TOTO_5,
    quotes: [
      'ԵՐԵՔԸ ՄԵԿՈՒՄ',
      '6,300 ԴՐԱՄ ԲՈՆՈՒՍ',
      '«Երեքը Մեկում» փաթեթի դեպքում նշված երեք բաժինների համար սահմանված ընդհանուր առավելագույն շահումը 6,300 ՀՀ դրամ է։',
      'Բոնուսը ակտիվացնելուց հետո այն կարող է օգտագործվել 7 օրվա ընթացքում',
      'Խաղարկման գումարը հաշվարկվում է բոնուսից ստացված շահումից',
    ],
    apply(p, log) {
      if (p.components.length !== 6) throw new EditError('expected 6 components before the merge');
      const parts = p.components.slice(3);
      const bundle: Component = {
        vertical: 'multi',
        logic: {
          attaches_to: { value: 'registration', evidence: 'Գրանցվիր Totogaming-ում' },
          effect: { value: 'reward', evidence: '6,300 ԴՐԱՄ ԲՈՆՈՒՍ' },
          reward_form: {
            value: 'mixed',
            evidence: '50x50Դ անվճար պտույտ + 50x50Դ անվճար խաղադրույք + 1,300Դ Լայվ Կազինո Բոնուս',
          },
        },
        choice_group: 'A',
        reward_amount: 6300,
        max_win: 6300,
        expiry_days: 7,
        wagering_applies_to: 'winnings',
      };
      p.components.splice(3, 3, bundle);
      log('components[3..5]', parts, bundle);
    },
  },
  {
    id: 'E2',
    fixture: TOTO_5,
    quotes: [],
    apply: (p, log) => set(p, 1, 'token_count', 70, undefined, log),
  },
  {
    id: 'E3',
    fixture: TOTO_5,
    quotes: ['Բոնուսները հասանելի են միայն հայկական հեռախոսահամարով գրանցված օգտատերերին։'],
    added: ['Բոնուսները հասանելի են միայն հայկական հեռախոսահամարով գրանցված օգտատերերին։'],
    apply(p, log) {
      const after = ['Բոնուսները հասանելի են միայն հայկական հեռախոսահամարով գրանցված օգտատերերին։'];
      if (p['country_restrictions'] !== undefined)
        throw new EditError('country_restrictions is set');
      p['country_restrictions'] = after;
      log('country_restrictions', undefined, after);
    },
  },
  {
    id: 'E4',
    fixture: TOTO_5,
    quotes: ['Ակցիային հնարավոր է մասնակցել առանց խաղային հաշվի վրա գումարի առկայության։'],
    apply: (p, log) => {
      for (let i = 0; i < 4; i += 1) set(p, i, 'deposit_required', undefined, false, log);
    },
  },
  {
    id: 'E29',
    fixture: TOTO_5,
    quotes: [`Լայվ Կազինո | 6,300Դ Բոնուս | 6,300 ՀՀ դրամ | ${TOTO_5_CELL}`],
    added: [TOTO_5_CELL],
    apply: (p, log) =>
      set(
        p,
        2,
        'eligible_games',
        [
          'Toto Blackjack 1',
          'Imagine Live Blackjack',
          'Ultimate Blackjack',
          'Land of Ra',
          "Casino Hold'em",
          'Lucky Wheelionaire',
        ],
        [TOTO_5_CELL],
        log,
      ),
  },
  {
    id: 'E5',
    fixture: TOTO_6,
    quotes: ['Ամեն անգամ, երբ հասնես նոր մակարդակ, կբացվի ՋՆՋԻՐ-ՇԱՀԻՐ խաղի պատուհանը։'],
    apply(p, log) {
      const logic = comp(p, 4).logic;
      const before = logic['earned_when'];
      if (before?.value !== 'random_pick') throw new EditError('c4 earned_when is not random_pick');
      const after = { value: 'level', evidence: 'Ամեն անգամ, երբ հասնես նոր մակարդակ' };
      logic['earned_when'] = after;
      log('components[4].logic.earned_when', before, after);
    },
  },
  {
    id: 'E6',
    fixture: TOTO_6,
    quotes: ['Մարզիկ', 'Առաջատար', 'Վարպետ', 'Աստղ', 'Չեմպիոն', 'Հերոս'],
    added: TOTO_6_TIERS,
    apply: (p, log) => set(p, 4, 'tiers', undefined, TOTO_6_TIERS, log),
  },
  {
    id: 'E7',
    fixture: TOTO_6,
    quotes: ['1000 դրամ բոնուս Կազինո բաժնում՝ 5 անգամ խաղարկման պայմանով'],
    apply: (p, log) => set(p, 4, 'wagering_requirement', undefined, 5, log),
  },
  {
    id: 'E8',
    fixture: TOTO_6,
    quotes: [
      'Ինչքան բարձր է մակարդակդ, այնքան ավելի խոշոր են մրցանակները։',
      'Յուրաքանչյուր վանդակի տակ, ըստ Խաղացողի մակարդակի, պարտադիր թաքնված է',
      'Լիգայի Անիվում ներկայացված են տարբեր շահումներ',
    ],
    apply: (p, log) => {
      for (const i of [3, 4, 6]) set(p, i, 'tier_dependent', undefined, true, log);
    },
  },
  {
    id: 'E9',
    fixture: TOTO_6,
    quotes: [],
    apply: (p, log) => set(p, 0, 'tiers', TOTO_6_TIERS, undefined, log),
  },
  {
    id: 'E10',
    fixture: TOTO_6,
    quotes: [],
    apply(p, log) {
      const before = list<string>(p, 3, 'tasks');
      if (before.length !== 6) throw new EditError('c3 does not have 6 tasks');
      const after = wholeEntries(p, before);
      if (JSON.stringify(after) === JSON.stringify(before))
        throw new EditError('c3 tasks are already whole entries');
      set(p, 3, 'tasks', before, after, log);
    },
  },
  {
    id: 'E11',
    fixture: TOTO_6,
    quotes: [],
    apply: (p, log) => set(p, 5, 'reward_range', { min: 1, max: 100 }, undefined, log),
  },
  { id: 'E12', fixture: TOTO_6, quotes: [], apply: (p, log) => del(p, 4, 'mechanic', log) },
  {
    id: 'E13',
    fixture: 'daznbet.fr-2026-11-13-2',
    quotes: [
      'À chaque palier de mise atteint, tu recevras 10€ de BonusBets*',
      'Ces paliers correspondent au total de tes mises (cote min.1.50) effectuées depuis ton inscription.',
    ],
    apply(p, log) {
      const c = comp(p, 1);
      const before = c.logic;
      const after = {
        attaches_to: {
          value: 'any_bet',
          evidence: 'Ces paliers correspondent au total de tes mises',
        },
        earned_when: { value: 'any_result', evidence: 'À chaque palier de mise atteint' },
        effect: { value: 'reward', evidence: 'tu recevras 10€ de BonusBets*' },
        reward_form: before['reward_form'] ?? { value: 'free_bet', evidence: '' },
      };
      if (before['earned_when']?.value !== 'level')
        throw new EditError('c1 earned_when is not level');
      c.logic = after;
      log('components[1].logic', before, after);
      const stakes = [100, 150, 200, 250, 300];
      const levelsBefore = list<Json>(p, 1, 'levels');
      const levelsAfter = levelsBefore.map((l, j) => {
        if (l['condition'] !== `${stakes[j]}€`)
          throw new EditError(`level ${j} is not ${stakes[j]}€`);
        return { condition: l['condition'], reward_amount: 10, qualifying_stake: stakes[j] };
      });
      set(p, 1, 'levels', levelsBefore, levelsAfter, log);
    },
  },
  { id: 'E14', fixture: SPORTPOT, quotes: [], apply: (p, log) => del(p, 0, 'levels', log) },
  {
    id: 'E15',
    fixture: SPORTPOT,
    quotes: ['Daily Wagered Amount (AMD)', 'Daily progress of reached Checkpoints will be reset'],
    apply: (p, log) => rename(p, 0, 'recurrence', 'qualifying_period', 'daily', log),
  },
  {
    id: 'E16',
    fixture: SPORTPOT,
    quotes: [],
    apply: (p, log) => {
      for (const k of ['points_system', 'rewards', 'earn_rate']) del(p, 1, k, log);
    },
  },
  {
    id: 'E17',
    fixture: 'vbet.am-2026-11-14-7',
    quotes: ['Նվազագույնը 1.5 գործակցով առնվազն 5,000 ֏ ցանկացած խաղադրույք'],
    apply: (p, log) => rename(p, 1, 'qualifying_stake', 'min_stake', 5000, log),
  },
  {
    id: 'E18',
    fixture: BIG_LEAGUE,
    quotes: [
      'All slot games, Crash games and Galaxsys games are eligible during the promo excluding the following games:',
    ],
    added: BIG_LEAGUE_GAMES,
    apply: (p, log) => {
      for (const i of [3, 4]) set(p, i, 'eligible_games', undefined, BIG_LEAGUE_GAMES, log);
    },
  },
  {
    id: 'E19',
    fixture: BIG_LEAGUE,
    quotes: MISSIONS_3,
    added: MISSIONS_3,
    apply(p, log) {
      const before = list<string>(p, 3, 'tasks');
      if (before.length !== 12) throw new EditError('c3 does not have 12 tasks');
      set(p, 3, 'tasks', before, [...before, ...MISSIONS_3], log);
    },
  },
  {
    id: 'E20',
    fixture: BIG_LEAGUE,
    quotes: MISSIONS_4,
    added: MISSIONS_4,
    apply(p, log) {
      const before = list<string>(p, 4, 'tasks');
      if (before.length !== 13) throw new EditError('c4 does not have 13 tasks');
      set(p, 4, 'tasks', before, [...before, ...MISSIONS_4], log);
    },
  },
  { id: 'E21', fixture: BIG_LEAGUE, quotes: [], apply: (p, log) => del(p, 0, 'mechanic', log) },
  {
    id: 'E22',
    fixture: 'totogaming.am-2026-11-14-8',
    quotes: [
      '3-4 | 5-6 | 7 | 8 | 9 | 10–30',
      '1.1 (10%) | 1.15 (15%) | 1.2 (20%) | 1.25 (25%) | 1.3 (30%) | 1.4 (40%)',
    ],
    apply(p, log) {
      const before = list<Json>(p, 0, 'levels');
      const legs = [3, 5, 7, 8, 9, 10];
      const ladder = before.map((l, j) => ({ legs: legs[j], boost_percent: l['boost_percent'] }));
      set(p, 0, 'levels', before, undefined, log);
      set(p, 0, 'boost_ladder', undefined, ladder, log);
    },
  },
  {
    id: 'E23',
    fixture: VBET_4,
    quotes: ['450 ֏ Ֆրիբեթ', 'ստանալ մինչև 450,000 ֏ ՖՐԻԲԵԹԵՐ'],
    apply: (p, log) => {
      for (const i of [0, 1]) set(p, i, 'reward_range', { max: 450000 }, VBET_4_RANGE, log);
    },
  },
  {
    id: 'E24',
    fixture: VBET_4,
    quotes: [
      'Ստացիր 1 պտույտ՝ ակցիայի յուրաքանչյուր շաբաթվա ընթացքում կատարելով 45,000֏ ընդհանուր խաղադրույք',
    ],
    apply: (p, log) => rename(p, 0, 'recurrence', 'qualifying_period', 'weekly', log),
  },
  {
    id: 'E25',
    fixture: VBET_4,
    quotes: [
      'Ստացիր 1 պտույտ՝ ակցիայի յուրաքանչյուր շաբաթվա ընթացքում կատարելով 450,000֏ ընդհանուր խաղադրույք',
    ],
    apply: (p, log) => rename(p, 1, 'recurrence', 'qualifying_period', 'weekly', log),
  },
  {
    id: 'E26',
    fixture: VBET_4,
    quotes: [],
    apply: (p, log) => {
      for (const i of [0, 1]) del(p, i, 'mechanic', log);
    },
  },
  {
    id: 'E30',
    fixture: VBET_4,
    quotes: [`կատարելով 450,000֏ ընդհանուր խաղադրույք ${VBET_4_GAMES}`],
    added: [VBET_4_GAMES],
    apply(p, log) {
      const before = comp(p, 1)['eligible_games'];
      if (!Array.isArray(before) || before.length !== 2)
        throw new EditError('c1 eligible_games is not 2 items');
      set(p, 1, 'eligible_games', before, [VBET_4_GAMES], log);
    },
  },
  {
    id: 'E27',
    fixture: 'vbet.am-2026-11-14-3',
    quotes: ['ՕՐԱԿԱՆ | Օրական 1 անգամ | 20%'],
    apply(p, log) {
      const before = list<Json>(p, 0, 'levels');
      const after = before.map((l) => {
        const { payout_frequency: freq, ...rest } = l;
        if (freq === undefined) throw new EditError('a level has no payout_frequency');
        return { ...rest, settlement_period: freq };
      });
      set(p, 0, 'levels', before, after, log);
    },
  },
  {
    id: 'E28',
    fixture: 'totogaming.am-2026-11-13-2',
    quotes: ['Օրինակ՝ դու կատարել ես 1000 դրամ խաղադրույք'],
    apply(p, log) {
      if (p['currency'] !== undefined) throw new EditError('currency is set');
      p['currency'] = 'AMD';
      log('currency', undefined, 'AMD');
    },
  },
];

const NEVER = new Set<string>(NEVER_WRITTEN_FIELDS);
const files = new Map<string, Json>();
const problems: string[] = [];
const touched = new Set<string>();

for (const edit of EDITS) {
  const path = join(FIXTURES_ROOT, edit.fixture, 'expected.json');
  if (!files.has(edit.fixture))
    files.set(edit.fixture, JSON.parse(readFileSync(path, 'utf8')) as Json);
  const file = files.get(edit.fixture) as { page: string; promotions: Promotion[] };
  if (file.page !== 'item' || file.promotions.length !== 1) {
    problems.push(`${edit.id} ${edit.fixture}: not an item page with one promotion`);
    continue;
  }
  const p = file.promotions[0] as Promotion;
  const raw = norm(p.raw_text);
  for (const q of [...edit.quotes, ...(edit.added ?? [])]) {
    if (!raw.includes(norm(q))) problems.push(`${edit.id} ${edit.fixture}: NOT IN RAW_TEXT "${q}"`);
  }
  try {
    edit.apply(p, (where, before, after) =>
      console.log(`${edit.id} ${edit.fixture} ${where}: ${show(before)} → ${show(after)}`),
    );
    touched.add(edit.fixture);
  } catch (error) {
    if (!(error instanceof EditError)) throw error;
    problems.push(`${edit.id} ${edit.fixture}: ${error.message}`);
  }
}

for (const [fixture, file] of files) {
  const parsed = expectedFileSchema.safeParse(file);
  if (!parsed.success)
    problems.push(`${fixture}: INVALID ${parsed.error.message.replace(/\n/g, ' ')}`);
  for (const p of (file as { promotions: Promotion[] }).promotions) {
    const raw = norm(p.raw_text);
    p.components.forEach((c, i) => {
      for (const [q, a] of Object.entries(c.logic)) {
        if (!raw.includes(norm(a.evidence)))
          problems.push(`${fixture} components[${i}].logic.${q}: NOT IN RAW_TEXT "${a.evidence}"`);
      }
      const levels = Array.isArray(c['levels']) ? (c['levels'] as Json[]) : [];
      for (const fields of [c, ...levels])
        for (const k of Object.keys(fields))
          if (NEVER.has(k)) problems.push(`${fixture} components[${i}]: still holds ${k}`);
    });
  }
}

if (problems.length > 0) {
  for (const m of problems) console.log(`PROBLEM ${m}`);
  process.exit(1);
}
if (dry) {
  console.log(`dry run: ${EDITS.length} edits in ${touched.size} fixtures, nothing written`);
} else {
  for (const [fixture, file] of files) {
    writeFileSync(
      join(FIXTURES_ROOT, fixture, 'expected.json'),
      `${JSON.stringify(file, null, 2)}\n`,
    );
  }
  console.log(`written ${files.size}`);
}
