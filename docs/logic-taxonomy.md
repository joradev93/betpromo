# Logic taxonomy

**RATIFIED — 2026-11-14, by the project owner (gate G10), every item as drafted.** Drafted by an AI
from the approved design (`docs/superpowers/specs/2026-11-14-logic-classification-design.md`), the
industry research (`reports/iGaming promotion types taxonomy check.md`) and a 44-component spike
(`docs/superpowers/specs/2026-11-14-logic-spike-cases.md`). A gambling-promotions expert has not
reviewed it yet.

Promotions are compared by their **logic**, not by their name. Every component answers four
factual questions from its page text; code computes the comparison **row** from the answers with
the fixed rules below. Two components with the same logic sit in the same row on every site and in
every language, whatever each operator calls them. This replaces the 43 named types (decision 15).
Verticals (decision 16), product scoping (decision 18) and the component model (decision 26) stay.


---

## 1. The four questions

Each answer is **one** value from its list. An answer the page does not state is left out (never
`null`, never a filler value).

### 1.1 `attaches_to` — what the offer is attached to

| Value | Meaning |
|---|---|
| `single_bet` | one bet on one selection |
| `accumulator` | one bet combining several selections (acca, multiple, express, parlay) |
| `any_bet` | singles and accumulators alike |
| `bet_builder` | a same-game multiple built by the customer |
| `selection` | a market or selection the operator picks |
| `customer_bet` | a bet the customer chooses to apply the offer to |
| `deposit` | a deposit |
| `play` | play over a period (wagering, spins, hands, tickets) |
| `registration` | signing up |
| `referral` | bringing in a new customer |
| `free_entry` | entry that costs nothing |

Ratified: ☑ 2026-11-14 (owner)

### 1.2 `earned_when` — when the reward is earned

| Value | Meaning |
|---|---|
| `any_result` | for doing it, whatever the result |
| `bet_wins` | when the bet wins |
| `bet_loses` | when the bet loses |
| `match_event` | when a stated event happens in the match (a lead, a substitute scoring, a 0-0) |
| `rank` | by place in a ranking |
| `random_in_play` | at random while playing ³ |
| `random_pick` | at random when the player spins, opens or picks |
| `draw` | in a draw at a set time |
| `tasks` | by completing tasks |
| `level` | by reaching a loyalty level or points — not steps of a total stake or deposit ² ⁴ |

Ratified: ☑ 2026-11-14 (owner)

² Added 2026-11-16 by the project owner: steps of a running total of stakes or deposits with a
fixed reward each ("each step of total stakes gives 10€") are `any_result`, with the steps as
`levels`. A spin, pick or kick earned by a stake total stays `random_pick`. Only a loyalty level
or points is `level`.

³ Added 2026-12-03 by the project owner (replaces a first wording of the same day): items
collected at random during play (symbols, cards, wheel pieces) that unlock a chest, box or wheel
the player opens, picks or spins are `random_pick`: the pick decides the prize ("collect 3 festive
symbols and unlock a mystery chest"). Symbols or items found inside a box the player opens are part
of that pick too. Only when the text states no chest, box or wheel to open or spin (the prize comes
with the drop or the last item) is it `random_in_play`. Matches olybet.eu-2026-11-27-5; applied to
1win.io-2026-11-27-5 as correction E71. olybet.eu-2026-11-27-12 stays `random_in_play`: its text
names wheel pieces but never states a wheel the player spins. Seen live on
vbet.am/hy/promotions/all/1118601 (manual scan 7), where the two passes split between the two values.

⁴ Added 2026-12-03 by the project owner, after manual scan 8 (two passes split on
vbet.am/hy/promotions/all/1122597 and …/1068199):
- A loyalty level that is only a condition to take part is not `level`. "Have level 65+ and stake
  20,000,000 ֏ in slots, get 1 wheel spin" is earned by the stakes: `random_pick`. `level` is only
  for a reward that reaching the level itself gives.
- A spin, pick or box given for a bet whatever its result ("won or lost") is `random_pick`, not
  `any_result`: the spin decides what the player gets. `any_result` is for a stated reward given
  for the bet itself. Matches the ground truth of vbet.am-2026-11-14-4.

### 1.3 `effect` — what the player gets

| Value | Meaning |
|---|---|
| `better_odds` | a higher price on the selection |
| `extra_winnings` | a percentage added to the winnings |
| `paid_as_winner` | the bet is settled as a winner |
| `stake_back` | the stake is returned |
| `share_back` | a percentage back over a period |
| `deposit_match` | a percentage of the deposit |
| `reward` | a separate reward |

Ratified: ☑ 2026-11-14 (owner)

### 1.4 `reward_form` — the form the reward is paid in

`cash`, `bonus`, `free_bet`, `free_spins`, `tickets`, `prize` (a physical or named prize), `points`,
`mixed` (one reward paid in several forms). A choice between forms uses `choice_group`.

This answer replaces the fields `payout_form`, `reward_form`, `bonus_form` and `refund_type`;
the old value `physical` becomes `prize`.

Ratified: ☑ 2026-11-14 (owner)

## 2. Answer rules

### 2.1 Plain meaning, with evidence

An answer is allowed when it is the direct meaning of words in the promotion's text, and it carries
those words as **evidence** — an exact phrase from the promotion's `raw_text`. No outside
knowledge; no guessing what the page does not say.

- "Bet £10 get £30" → `earned_when = any_result` (the reward is for placing the bet).
- "50 free spins with your first deposit" → `attaches_to = deposit`, `effect = reward`,
  `reward_form = free_spins`.

Ratified: ☑ 2026-11-14 (owner)

### 2.2 Names are never evidence

Logic answers come only from the description and the terms: the text that says what the player
does and what the player gets. The promotion's name or headline, and category labels
("TOURNAMENT", "CHAMPIONSHIP"), are never evidence — names differ per market and per site, and the
logic is what is compared. Name lines are recognised by their words (markers, quotes and
punctuation ignored). Evidence made only of words of the name is not evidence either, even where
the description repeats the name ("our 90th Minute Payout promotion" states no logic); the evidence
must be words that say what happens.

Ratified: ☑ 2026-11-14 (owner) — amended the same day by the owner: the first version let a title
count when its words named the logic ("Acca Boost"); it was replaced because it brought back
classification by name (acceptance runs 1 and 2, `PROGRESS.md`). Amended again on 2026-11-15 by
the owner (final review, option A): evidence made only of name words is rejected.

### 2.4 List pages only find promotions

A list page or list endpoint is only a way to find promotions. From a card the system keeps the
promotion's name (identity, display), its presence (new or removed) and, where the source gives
it, the link to the promotion's own page. **Logic answers, amounts and terms come only from the
promotion's own page.** A card never feeds an answer, even when it carries a full description.
Every listed promotion's own page is read (S07, S08).

Ratified: ☑ 2026-11-15 (owner) — design `docs/superpowers/specs/2026-11-15-list-pages-design.md`.

### 2.3 One logic per component

Two different logics on one page are two components (the ratified boundary rules,
`docs/component-boundaries.md`). A choice between rewards uses `choice_group`.

Ratified: ☑ 2026-11-14 (owner)

## 3. Rows

The first rule whose conditions all hold names the row. Rows are tried in this order.

| # | Row id | Name | Conditions |
|---|---|---|---|
| 1 | `odds_boost` | Odds boost on a selection | effect = better_odds |
| 2 | `acca_winnings_boost` | Accumulator winnings boost | effect = extra_winnings, attaches_to = accumulator |
| 3 | `bet_builder_boost` | Bet builder boost | effect = extra_winnings, attaches_to = bet_builder |
| 4 | `profit_boost` | Profit boost the customer applies | effect = extra_winnings, attaches_to = customer_bet |
| 5 | `paid_as_winner_on_event` | Bet paid as winner on a match event | effect = paid_as_winner, earned_when = match_event |
| 6 | `stake_back_on_event` | Stake back on a match event | effect = stake_back, earned_when = match_event |
| 7 | `acca_loss_refund` | Accumulator loss refund | effect = stake_back, earned_when = bet_loses, attaches_to = accumulator |
| 8 | `bet_loss_refund` | Bet refund on loss | effect = stake_back, earned_when = bet_loses |
| 9 | `bet_and_get` | Bet and get | earned_when = any_result, attaches_to ∈ {single_bet, accumulator, any_bet} ¹ |
| 10 | `cashback` | Cashback over a period | effect = share_back |
| 11 | `deposit_offer` | Deposit offer | attaches_to = deposit, effect ∈ {deposit_match, reward} |
| 12 | `signup_reward` | Reward for signing up | attaches_to = registration, effect = reward |
| 13 | `ranked_competition` | Ranked competition | earned_when = rank |
| 14 | `random_drops` | Random prizes during play | earned_when = random_in_play |
| 15 | `instant_random_reward` | Instant random reward (wheel, box, pick) | earned_when = random_pick |
| 16 | `prize_draw` | Prize draw | earned_when = draw |
| 17 | `missions` | Missions | earned_when = tasks |
| 18 | `loyalty` | Loyalty levels and points | earned_when = level |
| 19 | `refer_a_friend` | Refer a friend | attaches_to = referral |
| 20 | `free_entry_games` | Free-entry games with prizes | attaches_to = free_entry |

¹ `any_bet` added by the owner on 2026-11-14, after the ground-truth re-draft found "Express or
Single type bet" (adjarabet Turbo Start) and "ton 1er pari" (daznbet).

When no rule matches:

| Row id | Name | When |
|---|---|---|
| `unclassified` | Not enough information | some answer is unstated: the promotion's own page does not say |
| `no_matching_row` | Logic not in the table yet | all four answers are stated; a candidate for a new row (a ratified change to this table) |

Amounts, percentages, legs, odds, audience (new or existing customers) and the reward form are
compared **inside** a row, as columns — for example, three accumulator boosts paying cash, bonus
or free bet share one row.

Ratified: ☑ 2026-11-14 (owner)

## 4. Fields

Value fields (amounts, percentages, legs, odds, dates, wagering, expiry, levels, choice groups)
form **one shared catalogue** that any component may use; the per-type field lists end with the
types. The field `unclassified_wording` ends too: the wording is in `raw_text`.

Ratified: ☑ 2026-11-14 (owner)

## 5. Acceptance thresholds (S03)

These replace the S03 type-accuracy and active-subset rows of gate G7
(`docs/05-execution-plan.md`). The other S03 numbers are unchanged.

| Measure | Threshold |
|---|---|
| row accuracy | ≥ 95% |
| field accuracy | ≥ 90% |
| fields populated that the source does not state | 0 |
| `raw_text` coverage | 100% |
| evidence traceability (every evidence phrase is in the promotion's text) | 100% |
| truncation on the longest fixture | 0 |

Accuracy per question is reported, not gated. The two new rows are ticked in
`docs/05-execution-plan.md`.

From 2026-11-15 (rule 2.4) the thresholds above, except truncation, are measured on item pages
only. List pages and list endpoints are scored by name — promotions found, missing, extra —
reported, not gated; truncation stays a list-page check.

Ratified: ☑ 2026-11-14 (owner)
