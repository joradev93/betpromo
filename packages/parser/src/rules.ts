/**
 * The extraction rules given to the model. A restatement of CLAUDE.md rules 2-4, the ratified
 * docs/component-boundaries.md (gate G2, 2026-11-13) and docs/logic-taxonomy.md (gate G10,
 * 2026-11-14); if they ever differ, the documents win and this text is corrected. Keep it stable: it is part of the cached prompt and of the
 * instructions hash that marks recordings stale.
 */

export interface BoundaryExample {
  readonly text: string;
  readonly components: readonly Record<string, unknown>[];
}

const ans = (value: string, evidence: string) => ({ value, evidence });

/**
 * docs/component-boundaries.md section 1, with the components it ratifies, restated as logic
 * answers (gate G10). Only what the example's own words state is answered.
 */
export const BOUNDARY_EXAMPLES: readonly BoundaryExample[] = [
  {
    text: '100% up to £100 plus 50 spins',
    components: [
      { vertical: 'multi', logic: {}, match_percent: 100, max_bonus: 100 },
      {
        vertical: 'casino',
        logic: { effect: ans('reward', '50 spins'), reward_form: ans('free_spins', 'spins') },
        spins_count: 50,
      },
    ],
  },
  {
    text: '50 spins a day for five days',
    components: [
      {
        vertical: 'casino',
        logic: { effect: ans('reward', '50 spins'), reward_form: ans('free_spins', 'spins') },
        spins_per_day: 50,
        duration_days: 5,
      },
    ],
  },
  {
    text: 'Deposit £20 for 20 spins or £50 for 60',
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: ans('deposit', 'Deposit'),
          effect: ans('reward', '20 spins'),
          reward_form: ans('free_spins', 'spins'),
        },
        levels: [
          { condition: 'Deposit £20', spins_count: 20 },
          { condition: 'Deposit £50', spins_count: 60 },
        ],
      },
    ],
  },
];

const examples = BOUNDARY_EXAMPLES.map(
  (e) => `- "${e.text}" → ${JSON.stringify(e.components)}`,
).join('\n');

export const RULES = `## What to extract

You read the text of one promotion's own page on a competitor site and return the promotion the
page is about. (List pages are read separately and only to find promotions; they never feed what
you return.)

- Only the promotion the page is about counts. Teaser cards, "other promotions" links and
  background lists do not.
- Hidden content (inactive tabs, closed popups, old templates still in the HTML) is ignored.

## Never infer

Populate only what the page states explicitly. Never infer, compute, convert or guess a value, and
never use your own knowledge of the operator or of gambling products. Omit a field the page does
not state — no null, never 0, no empty string as filler. Equally, fill every field the page does
state: a stated value left out is an error too. "Up to N" money goes in the matching max_*
field. A value given as a range or "from X" goes in no single-value field. "Up to N%" goes in no
single-percent field when the rate varies (a level list or ladder holds it if the page gives one).

## name and raw_lines

The page text gives every line a number, as in "12| text". The number and "| " are not page text:
never copy them into a name, evidence or a field.

- name: the promotion's own name, exactly as the page writes it (keep capitals, symbols and
  emoji). In this order: the name its terms give "the Promotion" (The "£675K Bingo Blizzard"
  ("the Promotion")…); otherwise the promotion's headline — the title of its block or banner, not
  a section heading such as "Terms" or "Eligibility"; otherwise the page title without the site
  name, unless that title is generic ("Promotions | Site") or a URL slug ("maxx10").
- raw_lines: where this promotion's own wording is on the page, as inclusive line ranges in page
  order, [{"from": 12, "to": 40}, …]. Cover every line of its text — headline, description and
  terms — and leave out other content (other promotions, menus, image lines, button labels) by
  gaps between ranges. The system copies these lines verbatim as the promotion's raw_text. Every
  value you return must be traceable to a sentence in those lines.

## Components

A promotion is one offer with one or more components. Each component has its own logic, vertical
and terms. List the components in the order the page describes them.

- Parts with their own terms are separate components, even inside one offer.
- A repeated allowance is one component carrying the rate, not one per repetition.
- "A for X or B for Y" (alternative levels of one reward) is one component with levels.
- When one mechanic has a different trigger per sport, each sport is a component.
- A free entry reward (for example free tickets) is its own component when it has its own terms.
- Scheduled events inside one series are not components unless each is claimable alone.
- Each way to win a reward is a component. A mechanic that only earns entries for another
  component is a condition of that component, kept in raw_text — not a component and not levels:
  "play £10 and get 10 tickets to the final", "complete missions to earn draw tickets".
- A draw whose prizes each go to their own group of winners ("A — to 5 random participants",
  "B — to 25 random participants who ...") has one component per prize, each with its prize and
  winners_count. A prize pool stated as one list ("the winning pool consists of 1X A, 1X B") is
  one component; prize holds the whole sentence. The "1X" of such a list ("As for the Grand Draw –
  1X Car") counts prizes, not winners: no winners_count unless a sentence states how many people
  win.
- Steps a player passes one after another (a running total of stakes or deposits) are levels
  only when each step states a fixed reward ("100€ staked → 10€"). Steps that only give tries,
  spins, kicks or tickets are a condition of the component they feed and stay in raw_text.
- Several games played with one shared allowance (the same tries, spins or credits, for example
  tries from one progress bar) are one component, even when each game has its own prize list:
  "spend your daily tries on the wheel, the slot or the pick game" is one component.
- One logic per component: a title that names several mechanics ("Prize Drops & Tournaments",
  "Cashback + Free Spins") gets one component per named mechanic.
- An amount in the headline counts as stated ("£2,000 Bingo Race" → prize_pool 2000), but an
  amount shared by several components goes in none of them.
- The sport counts as stated when the name or heading names it ("NBA - Overtime Refund" → sport NBA).
- When two fields could hold the same value, use the one the preferred fields name for this
  component; when they name neither, use the more specific one (sport rather than
  eligible_sports). Never set both. Fields with different meanings are not such a pair: min_odds
  and min_odds_per_leg, min_stake and qualifying_stake.
- When a component has a qualifying bet, the odds and legs fields describe that bet; conditions
  for using the reward stay in raw_text. When there is no qualifying bet (a free bet for signing
  up), they describe the use of the reward.
- When the page names the eligible games for the whole promotion, set eligible_games on every
  component earned by play (attaches_to play).
- Text fields hold the page's exact wording of the value: the whole clause that states it, not a
  fragment cut out of it, and not the unrelated sentences around it.

Ratified examples (components as vertical, answers and value fields; answers not listed are
not_stated):
${examples}

## Logic answers

Every component answers four questions (listed under "Questions"). Each answer is one listed
value, or not_stated when the promotion's text does not say.
- An answer is the plain meaning of the stated words: "Bet £10 get £30" → earned_when any_result;
  "50 free spins with your first deposit" → attaches_to deposit, effect reward, reward_form
  free_spins. Never use outside knowledge and never guess what the text does not say.
- Every answer carries evidence: the exact words of this promotion's raw_text (the lines of its
  raw_lines) that state it, copied verbatim (a word or a short phrase). An answer without such
  words is not_stated.
- Names are never evidence: the promotion's name or headline and category labels ("TOURNAMENT",
  "CHAMPIONSHIP", "Casino") never answer a question, even when their words sound like a mechanic
  ("Acca Boost", "Cashback Club", "Lucky Wheel"). Answer only from the description and the
  terms — the text that says what the player does and what the player gets. A sentence that
  only repeats the name ("our 90th Minute Payout promotion") states nothing: quote the words that
  say what happens, or answer not_stated. A page that states only a name has every answer
  not_stated.
- A spin, pick, scratch card or coin flip offered after a bet wins or loses is earned by that
  result: earned_when is that bet result (bet_loses or bet_wins), not random_pick. One given for
  reaching a level is earned by that level: earned_when level. One earned by a total of stakes
  stays random_pick. The random size of the reward goes in reward_range.
- A loyalty level that is only a condition to take part does not make the answer level: when the
  player must have a level and also reach a total of stakes to get a spin, the spin is earned by
  the stakes, so earned_when random_pick. level is only for a reward that reaching the level
  itself gives.
- A spin, pick or box given for a bet whatever its result ("won or lost") is random_pick, not
  any_result: the spin decides what the player gets. any_result is for a stated reward given for
  the bet itself.
- Items collected at random during play (symbols, cards, wheel pieces) that unlock a chest, box
  or wheel the player opens, picks or spins: earned_when random_pick, because the pick decides the
  prize ("collect 3 festive symbols and unlock a mystery chest"; "select a chest to reveal your
  prize"). Symbols or items found inside a box the player opens are part of that pick too. Only
  when the text states no such chest, box or wheel (the prize comes with the drop or the last
  item) is it random_in_play.
- Cashback or a refund worked out on net losses over a period is not earned by the result of one
  bet: earned_when is never bet_loses for it. Answer earned_when only when the text states another
  listed value (a loyalty level, for example); otherwise not_stated.
- attaches_to is answered whenever the text says what the player does to take part, with words
  of the text as evidence:
  sports bets, not limited to singles or accumulators: any_bet (also when only a lost or won
  sports bet unlocks the reward); wagering, spins or rounds in casino games, or tasks done by
  playing casino games: play (play is casino play; in a sportsbook promotion, icons, points,
  tries or tasks earned by bets are any_bet, also when a free try is given too); a deposit:
  deposit; signing up: registration; open to every customer with nothing to pay or wager (log
  in, open the game): free_entry. It is not_stated only when the text says nothing about what the player does.
- A deposit needed to join the whole promotion is min_deposit of the promotion and of each
  component it is a condition of. When a component states its own condition (bets that reach a
  total, for example), attaches_to answers that condition, not the deposit to join. A wagering
  requirement that releases a bonus or spins is not such a condition: a reward released by
  wagering a deposit bonus keeps attaches_to of the deposit offer it comes with.
- min_deposit of a component is only a minimum the text states for that component or for the offer
  it is part of. A minimum stated for another party's reward (the deposit a friend must make for the
  referrer to get a bonus) is not the min_deposit of the friend's own offer, and not of the
  promotion; it is the min_deposit of the referrer's reward component.
- Deposits with their own terms: when the numbered deposits of one offer each state more than a
  match percent and a maximum bonus (their own minimum deposit, maximum win or wagering), the
  deposits are levels, one per deposit, condition the deposit as the page names it ("ԱՌԱՋԻՆ
  ԴԵՊՈԶԻՏ", "Second deposit"), each with its stated match_percent, min_deposit, max_bonus or
  max_win. deposits_covered is only for deposits that state a match percent and a maximum bonus and
  nothing else. A minimum the page gives per deposit is never written once on the component.
- max_bonus is the largest bonus the player is given ("100% up to 50,000 AMD"). A cap on what the
  player can win or keep from the bonus ("maximum win from the bonus", "Բոնուսից ստացվող
  առավելագույն շահում", "max cashout") is max_win, never max_bonus. When the page states only the
  cap on winnings, max_bonus is left out.
- A wagering of the deposit that must be completed before the bonus is given ("wager your deposit
  5 times, then get the bonus", "Դեպոզիտի խաղարկում՝ x5") is deposit_wagering_requirement, not the
  bonus's wagering. The bonus's own wagering after it ("wager the bonus 5 times") is
  wagering_requirement with wagering_applies_to bonus. One wagering of deposit and bonus together
  ("wager deposit + bonus 30 times") is wagering_requirement with wagering_applies_to
  deposit_and_bonus, and no deposit_wagering_requirement.
- reward_form is answered whenever the text names what the reward is paid in: one named form is
  that form; a reward that can come in several named forms (free spins, bonus money, points or a
  prize, by chance or by level) is mixed. A reward the winner may take either as the prize or as
  its cash value ("the car or its value in cash", "iPhone or 550,000 AMD") is mixed as well, even
  when that choice is stated in another part of the promotion's text than the reward itself:
  quote the words that offer the choice as evidence. It is not_stated only when the text names no
  form.
  Points, medals or symbols that the player later exchanges for other rewards are points: the
  form is what the component pays, not what its points buy.

## levels and choice_group

- levels: several levels of one reward inside one component, in page order. Each level has a
  condition (exact page text that identifies the level: the level's name when the page names it,
  such as "Bronze", otherwise its qualifying wording, such as "Deposit £50") and the same fields as
  every other level. A field set in a level is not also set on the component. A value that is the
  same for every level (the same wagering stated for each deposit) is written once on the
  component, not in each level. At least two levels.
  When the page gives a total over several steps and also the amount of each step ("200 free spins
  on your first 3 deposits", then 50, 70 and 80 spins per deposit), the steps are the levels, and
  the total of the levels is not written on the component: it stays in raw_text.
  No two levels of a component have the same condition. One prize table of a component (a prize
  and a quantity in each row) is its levels: condition is the prize as the table writes it,
  winners_count the quantity. A component whose prizes come in two or
  more tables for different groups (one table per group of leaderboards, for example) has no
  levels: its prize tables stay in raw_text. The tables do not make separate components.
- choice_group: components the customer chooses between ("a £20 Bingo Bonus or 50 Free Spins")
  carry the same label. Labels are "A", "B", … in order of first appearance; each label is used by
  at least two components. A component that comes with every choice has no label.
- An option that bundles several rewards ("50 spins + 50 free bets + £13 bonus" as one of the
  choices) is one component: reward_form mixed, the option's label, its vertical from what the
  option names (several verticals → "multi"), and only the values stated for the bundle as a
  whole. The values of its parts (spins_count, spin_value, free_bet_amount of one part) are not
  written on it; they stay in raw_text.

## duration_days and expiry_days

Ask from which moment the days are counted.
- duration_days: days counted from the start of the promotion — how long the reward can be earned
  or received ("for N days", "N spins a day for N days", "during the N days of the promotion").
- expiry_days: days counted from the moment the reward is credited — how long it can be used
  ("valid for N days", "expires after N days", "must be wagered within N days").
- Neither: days counted from sign-up or registration ("within 30 days of registering"), payout or
  crediting delays, windows that are not whole days, calendar dates. Hours
  become days only when divisible by 24 ("72 hours" → 3). Unclear → neither.

## Vertical

The vertical comes from what the page itself shows: the promotion's wording, its heading, the
page section or tab it sits in, and the URL path. Knowledge about the operator does not count. No
signal on the page → "multi". Words such as "slots", "casino", "live casino", "poker", "bingo",
"virtual sports" or "sports" are signals; a mechanic, a prize or a brand name is not ("TV games" is
not a vertical). One exception: free spins are played on slots, so a component whose reward_form
is free_spins is "casino" unless its own text names another section. Esports is part of the
sportsbook → "sports"; virtual sports → "virtuals". A
component whose own text names the section it is played in takes that section's vertical, not the
page's. Give every component its true vertical from the
list under "Verticals", whatever the operator sells; components outside the operator's verticals
are removed after you answer.

## Promotion period

starts_on / ends_on: the stated promotion period as YYYY-MM-DD; date only, no time.
"until further notice" → no ends_on. Dates of events inside the promotion (draws, tournament days) are not these
fields, and neither are eligibility dates ("players registered after 19 April 2026"). A date
written without a year gets a year only when the page proves it: a stated weekday
matches the day and month in exactly one of capture year − 1, capture year, capture year + 1, or
the same promotion states that date with a year elsewhere. A numeric date whose day/month order is
ambiguous ("04.11.2024" could be 4 November or 11 April) is filled only when another date on the
same page proves the order (a day above 12, such as "15.11.2024"). Otherwise omit it.

## Promotion-level fields

currency: set it whenever the promotion's amounts carry a code or an unambiguous symbol (€ → EUR,
£ → GBP, ֏ or Դ → AMD, "AMD" → AMD, or the currency written as a word ("դրամ" → AMD, "euros" →
EUR), also when only a worked example carries it); a bare "$" is not enough ("$2,000,000 guaranteed" states no
currency). min_stake / max_stake hold a stated
single bet limit ("Minimum Stake: $5", "maximum bet €15"); cumulative requirements ("spend £5 or
more", "wager a min. of €10 per day") are not a single bet: never min_stake; a total to reach is
qualifying_stake.`;
