# Money layer — design

**Status:** approved by the owner (2026-12-03, "just create") · **Date:** 2026-12-03 · **Phase:** new `S10i` (after S10h)
**Owner decisions in this document:** approach A (build in steps), level 1 only (2026-12-03).

## 1. Why

Today `/compare` and the line page say whether an offer exists on a line (`gap`, `only you`,
`matched`). They do not say what an offer is worth. Two offers on a `matched` line can differ
several times in real value: "30 spins at $0.50 with 40x wagering" looks bigger than "100 spins at
$0.10, no wagering" and is worth less to the player.

The operator's promo manager wants two numbers for every offer — their own, each competitor's and
the draft:

- **What it costs** the operator per player.
- **What it is really worth** to the player, compared with how big it looks.

In expectation these are the same number: what the player is expected to keep is what the
operator is expected to pay. The screens show it once, as "value per player (your cost)".

The operator's own BI can price their own offers. Nobody shows them the competitors' offers priced
the same way, side by side. That competitor side is the reason this belongs in BetPromoAI.

## 2. Goals, non-goals, anti-goals

**Goals**
- Price every casino promotion component whose stated terms allow it, by a fixed, published,
  tested formula (no AI), in the promotion's own currency.
- Show the price on the promotion card (own, competitor, draft) and as rows in "Compare all".
- Let the manager try changes on the draft and see the price move ("what if").
- Let the manager give the real RTP of a game a promotion names, once, and reuse it everywhere.
- Let the chat answer cost questions with the same formulas.

**Non-goals (owner decision: level 1 only)**
- Simulation (Monte Carlo) of busting, volatility, completion chance.
- KPIs that need the operator's own data: ROI, LTV, bonus cost / GGR, claim and completion rates.
- Currency conversion between columns.
- Sports rows (out of MVP scope anyway).
- A full games-and-RTP catalogue in Settings (owner rejected: hundreds of providers, thousands of
  games).

**Anti-goals (a failure even if it works)**
- A number with no visible assumptions. Every number shows the RTP and the other assumptions it
  used.
- A guessed input. A term the promotion does not state is never filled in (CLAUDE.md rule 2). The
  component is then "not calculable" and the screen names the missing term.
- A `0` or blank where the price is unknown (rule 6 and design brief §7a): "not calculable" or an
  em-dash, never `$0`.
- Wording about the player's loss. The screens speak about the operator's cost and the offer's
  value.

## 3. Constraints

- CLAUDE.md non-negotiable rules 2, 6, 7; design brief §7a; light theme, desktop, shadcn/Tailwind.
- Decision 32: the only write to a promotion is a typed `Patch` through `applyPatch`. The
  calculator writes the draft only through Apply, which takes the chat's path (owner amendment,
  2026-12-03; `docs/decisions.md`, "Money layer").
- Tests never call the paid API. The formulas are plain code.
- MVP verticals: casino and live casino.
- The formulas come from public bonus maths (sources in §9), not invented. They are a simple
  model; a gambling expert has not reviewed them (see §8).

## 4. Approaches considered

| | A: in steps (chosen) | B: all at once | C: only in chat |
|---|---|---|---|
| What | Formulas + screens with an RTP range first; then sandbox; then stored RTP and chat | Everything in one phase | Chat answers cost questions; no numbers on screens |
| First visible result | Fast | Slow | Fast |
| Database change | Only in the last step | From the start | None |
| Risk | Formulas checked on real data before more is built on them | A wrong formula means rework everywhere | Numbers hidden from the manager — against the idea |

Owner picked **A** (2026-12-03): the main risk is whether the formulas are right, so they are
shown with an honest range and checked on real vbet / totogaming offers before anything else is
built on them.

## 5. The calculation

### 5.1 Inputs and assumptions

From the promotion (only what is stated): the component's fields (§5.3), the promotion's
`currency`, the component's `levels` and `deposits_covered` tiers.

Assumptions (shown next to every number):

| Assumption | Default | Source |
|---|---|---|
| RTP of slots | range 94–97% | public typical range; builder's call to refine |
| RTP of live casino / table games | range 94–99.5% | owner decision O1 (2026-12-03) |
| Which range applies | the component's `vertical`: `casino` → slots, `live_casino` → live / table; `multi` → slots. Never read from game names (that would be inference). Shown as "assumed: slots" | my call (2026-12-03): most casino promotions run on slots, and the operator can replace it with the real RTP of a named game (step 4) |
| RTP of a named game | the operator's value if entered (step 4), else the category range | operator |
| Game contribution | `game_contribution` only when a key is exactly `slots` (slots range) or `table_games` / `live_casino` (live range); any other key or no map → 100%, shown as an assumption. A contribution of 0 → "not calculable: these games do not count towards wagering" | my call |
| Deposit | two scenarios: `min_deposit`, and the deposit that reaches `max_bonus` | promotion |

House edge `e = 1 − RTP`. Contribution `c` as a fraction. Every result is computed at both ends
of the RTP range and shown as a range (one number when the operator entered the RTP).

### 5.2 Core formulas (from the sources in §9)

- Expected loss while wagering: `turnover × e / c` (to count 1 unit towards wagering the player
  stakes `1 / c`).
- Value of a bonus amount `B` with wagering `W` on basis `bonus`: `B × (1 − W × e / c)`, floored
  at 0 (bonus money cannot cost the player more than the bonus).
- Basis `deposit_and_bonus` with deposit `D`: turnover `W × (D + B)`; value
  `max(−D, B − W × (D + B) × e / c)` (the player cannot lose more than the money at risk).
  **Changed after user test 6 (2026-12-03):** at or above break-even the simple model is not a cost
  of 0 (players who win early still cash out up to the max win). The screen says "not modelled:
  wagering at or above break-even" and gives no player total; when break-even falls inside the RTP
  range the value is "up to X (not modelled at the lower RTP)". A binding max win shows
  "up to X (capped by max win)".
- Basis `winnings` (free spins): the winnings `X` take the place of `B`; break-even is `c / e`.
- Money inputs: `reward_amount`, `bonus_value`, `max_bonus`, `spins_count` × `spin_value`.
  `bonus_value` is the most used money field in the corpus (per-place prizes, referral bonuses).
- `wagering_applies_to: none` or `is_wager_free: true`: value = `B` (or `X`).
- Wagering stated but its basis not stated: compute with basis `bonus` and show the assumption.
- `max_win` / `keep_winnings_cap` / `max_payout` stated: value ≤ that cap.
- **Break-even wagering** (basis `bonus`): `W* = c / e` (25x at RTP 96%, 100% contribution).
  For `deposit_and_bonus`: `W* = B × c / ((D + B) × e)`.

Known limits of the model, shown as one line under the numbers: it ignores busting before the
wagering ends, slot volatility and max-bet rules; real results can differ either way.

### 5.3 Per promotion type (casino rows, `packages/domain/src/rows.ts`)

| Row / form | Needs (all stated) | Shows |
|---|---|---|
| `deposit_offer` | `match_percent`, `max_bonus` (or a fixed `reward_amount` / `bonus_value`); wagering terms — when none are stated, see O0 | value per player at both deposit scenarios; break-even wagering; headline vs value ("up to $200" → "worth about $X") |
| `deposit_offer` with `deposits_covered` tiers or `levels` | the same per tier / level | value per tier; total "if the player makes every deposit" |
| `signup_reward` | `reward_amount`, `bonus_value` or (`spins_count` + `spin_value`) | value per new player; break-even wagering |
| free spins in any row (`reward_form: free_spins` or `spins_count`) | `spins_count`, `spin_value` | `X = spins × spin_value × RTP`, then wagering and caps |
| `cashback` | `cashback_percent`, `basis` | value per 100 units of the basis (net loss / stake / deposit), capped by `max_amount`; × `(1 − W e / c)` if paid as bonus with wagering |
| `ranked_competition` | `prize_pool`, or a money prize per place in `levels` | total cost = pool, or the sum of the stated place prizes ("total of stated prizes"); average prize per paid place if `places_paid` |
| `random_drops` | `prize_pool` | total cost = pool; per day if `duration_days` |
| `refer_a_friend` | `bonus_value` / `reward_amount` / spins as structured fields | value per referral (CPA-like) |
| `instant_random_reward` | `reward_range` | only "from X to Y per reward"; no value (odds unknown) |
| `missions` | — | not calculable: completion unknown |
| `prize_draw`, `loyalty`, any reward stated only as text | — | not calculable: `prize`, `referrer_reward`, `referee_reward`, `earn_rate` are free text; reading money out of text would be inference |

**Levels** (my call). The schema treats levels as alternatives of one reward, each with its own
condition. So levels are never summed by default: each level is priced on its own. Two named
exceptions, where every level is really paid: place prizes of a `ranked_competition` (sum =
"total of stated prizes") and deposit levels / `deposits_covered` tiers (total "if the player
makes every deposit"). Components in one `choice_group` are alternatives: priced each, never added.

A prize or reward paid as `bonus` with stated wagering goes through the bonus formula. When a
required term is missing, the result is `not_calculable` with the list of missing terms.

### 5.4 Shape (builder's choice of names; this is the contract)

A new pure package `packages/economics` (no I/O, no AI), depending only on `@betpromo/domain`:

- `estimateComponent(component, context) → Estimate | NotCalculable`
  - `context`: currency, RTP assumption (range or exact, per category or per named game), the
    deposit scenario.
  - `Estimate`: a list of named figures (e.g. `value_per_player`, `break_even_wagering`,
    `total_cost`, `per_paid_place`), each a `{low, high}` in the currency or a multiplier, plus
    the assumptions used and a formula id.
  - `NotCalculable`: the missing terms, or the reason (`odds_unknown`, `free_text`).
- `estimatePromotion(promotion, context)`: per component, per level / tier, plus totals where
  they add up.

## 6. Steps (approach A)

**Step 1 — formulas.** `packages/economics` with unit tests: each formula against the worked
examples in the sources (§9), each row of §5.3, missing terms → `not_calculable`, levels and
tiers, caps, both wagering bases. No UI.

**Step 2 — screens.**
- Promotion card (shared layout used by own, competitor and draft tabs): a "Money (estimate)"
  block after the components: value per player as a range, break-even wagering, headline vs
  value, the assumptions line, the model-limits line. Not-calculable components say why.
- "Compare all": a "Money (estimate)" section at the bottom, same rows for every column. Columns
  in different currencies are not compared ("different currency").
- `/compare` list: no change in this phase.

**Step 3 — "what if" on the draft tab.** A panel with the draft's priced terms as editable inputs
(spins, spin value, wagering, match %, max bonus, RTP) and a "players" input. It recomputes in the
browser with the same package. It writes the draft only through Apply, which takes the chat's
path (owner amendment of decision 32, 2026-12-03). The player count is typed here only, never
stored.

**Step 4 — RTP of named games, and the chat.**
- When a promotion names games (`eligible_games`), the card shows "RTP at your casino: [ ]" for
  each. The value is stored per workspace and game name (new migration), with the date it was
  entered, and used wherever that game appears. Older than 90 days → "entered N days ago" warning
  (builder's call on the number).
- A read-only chat tool returns the estimate for a promotion on the line, so the chat quotes the
  same numbers and never computes its own.

Each step ends green on `pnpm verify:s10i`; the owner checks step 2 on real data (with Misho)
before step 3 starts.

## 7. Copy (UI words)

"Money (estimate)" · "Value per player (your cost)" · "Break-even wagering" · "Headline: up to
$200 · worth about $40–$60" · "At RTP 94–97% (slots, typical)" · "Not calculable: spin value not
stated" · "Simple model: ignores busting, volatility and max-bet rules." Builder may polish words;
the meaning stays.

## 8. Open items for the owner

- **O0. No wagering stated — decided (owner, 2026-12-03).** In the corpus 7 of 12 casino deposit /
  bonus / free-spin components state no wagering. Show the face value as an upper bound — "up to
  $X (wagering not stated)" — never assume 0x and never call it the real value. Break-even
  wagering is still shown (it does not depend on the offer's wagering).
- **O1 — decided (owner, 2026-12-03).** Live casino / table games RTP range: 94–99.5%.
- **O2 — decided (owner, 2026-12-03).** No expert review gate for this phase. The numbers stay
  labelled "estimate" with the model-limits line.

## 9. Sources (research 2026-12-03; mostly vendor and affiliate writing, no official standard)

- Bonus EV = bonus − wagering turnover × house edge; worked example $100, 30x, 4% → −$20:
  deucescracked.com (2026 guide), LCB editorial "Comparing the Expected Value of Multiple Bonuses".
- Free spins cost = spins × spin value × RTP, then wagering on winnings; 50 × 0.20 × 96% ≈ 9.6:
  track360.io "Casino Bonus Economics" (2026).
- Busting, win caps and volatility move real value a lot (simulation): casinoshatewinners.com.
- UKGC 10x wagering cap: Gambling Commission consultation response; OLBG news.
