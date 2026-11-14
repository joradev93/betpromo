# Classify promotions by logic, not by type name — design

Status: DRAFT for the owner's approval (2026-11-14). The owner accepted decisions 1–8 in the
conversation; the document as a whole awaits approval. Supersedes decision 15 ("43 types") once
approved; decisions 16 (vertical is a separate field), 18 (product type scopes everything) and 26
(a promotion is one offer with many components) stay.

## 1. Intent and why

The owner's words: names and types are not unique — every market and every website names the
same thing differently, and the description can be badly written. **What stays the same is the
logic.** If the logic is the same and the names differ, the operator must see a match: "Express
Bonus" on one site and "Acca Boost" on another sit **in the same row of the comparison table**,
compared side by side.

Evidence behind the decision:

- Industry research (`reports/iGaming promotion types taxonomy check.md`): there is no shared
  vocabulary of promotion types. Professionals classify on separate axes — mechanic, reward form,
  trigger/audience, product — and brand names vary per operator.
- S03 stopped after four runs (`PROGRESS.md`). Most remaining disagreements came from forcing a
  promotion into one of 43 words, several of which mix axes or are locked to one vertical.
- A spike (2026-11-14, scratchpad only) answered four factual questions for 44 components from six
  sites and computed the row with fixed rules. Same logic under different names landed in one row
  (Express Bonus, Combi Boost, MultiBoost, Extra Cash for Multiple Bets); look-alike names with
  different logic separated (first bet refunded win-or-lose is not cashback). Five title-only list
  cards did not carry enough information.

## 2. Goals, non-goals, anti-goals

**Goals**
- The comparison row of a component is decided by its logic, never by its name or wording style.
- The same logic always gives the same row, on every site, in every language, on every scan.
- What the page does not state stays "not stated"; a row is never guessed (CLAUDE.md rule 2).
- Rows have short human names the operator reads ("Accumulator winnings boost").
- Experts can validate the system by checking a small set of questions and rules.

**Non-goals**
- Recognising known campaign names or game formats from outside knowledge (open policy question,
  see section 9).
- Changing verticals, the component model, `raw_text`, or identity rules other than the key below.

**Anti-goals** (failure even if it technically works)
- A row decided by keywords in the title ("cashback" in the name → cashback row).
- Rows so fine that the same offer splits across sites, or so coarse that unrelated offers merge.
- Rows that change between two scans of an unchanged page.

## 3. Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | Keep a named type list (≈38 types), redefined by logic | Smallest change; the model still compresses everything into one word, so the boundary disputes stay | Rejected |
| **B** | **The model answers factual logic questions per component; code computes the row with fixed rules** | Names play no part; reproducible; honest "not stated"; experts check rules, not labels. Bigger change: schema, ground truth, scorer, prompt | **Chosen by the owner** |
| C | A model compares two promotion texts pairwise ("same logic?") | No taxonomy, but not explainable or reproducible; breaks scan-to-scan stability (S04) | Rejected |

## 4. Decisions taken in the conversation

1. Approach B. The row is decided by the **mechanic** — what the player is rewarded for. Reward
   form, amounts, audience and conditions are **columns** compared within the row
   (e.g. three accumulator boosts paying cash, bonus or free bet share one row).
2. "Deposit match" (a % of the deposit) and "a fixed reward for a deposit" (e.g. 50 free spins) are
   **one row**: "Deposit offer". The difference shows in the columns.
3. When a list page shows only a title, the system **opens the promotion's own page** to read its
   logic. *(Superseded 2026-11-15: a list page never feeds logic; every listed promotion's own page
   is read — `docs/logic-taxonomy.md` rule 2.4, `2026-11-15-list-pages-design.md`.)*
4. **Answers are the plain meaning of the stated words.** An answer is allowed when it is the
   direct meaning of words on the page ("Bet £10 get £30" → `earned_when = any_result`; "50 free
   spins with your first deposit" → `effect = reward`). No outside knowledge, no guessing what the
   page does not say. A title counts as evidence when its words name the logic ("Acca Boost" →
   `attaches_to = accumulator`, `effect = extra_winnings`); a brand or catchy name does not.
   *(Superseded 2026-11-14 by the owner: names are never evidence — `docs/logic-taxonomy.md`
   rule 2.2.)*
5. **The ground truth is re-drafted in full**: the four answers with evidence, the value fields
   (the shared catalogue allows fields that had no home under the types), and component splits
   where the rows change them. One batch for the owner's approval (D8).
6. **Acceptance measures and thresholds** (replacing the G7 rows for S03, to be ratified in G10):
   row accuracy ≥ 95% (replaces type accuracy), field accuracy ≥ 90%, invented fields = 0,
   raw_text coverage = 100%, evidence traceability = 100% (new), truncation on the longest fixture
   = 0. Per-question accuracy is reported, not gated. The active-subset comparison row is retired:
   it compared type lists, which no longer exist.
7. **A fresh S03 attempt** with three new strikes. Development runs on the sample with Sonnet 5.5
   (≈ $0.45 each); the acceptance run on the full corpus with Opus 5.5 (≈ $1.4, Message Batches).
   The remaining $3.59 covers about four development runs and one acceptance run; the agent stops
   and asks before going beyond.
8. **Item pages are not needed before acceptance.** In a list-page fixture, a title-only card's
   expected result is `unclassified` with `needs_item_page`, and the parser giving that is correct.
   Capturing item pages belongs to S07/S08. *(Superseded 2026-11-15: list fixtures hold names only
   and are scored by name, reported and not gated; logic is scored on item pages only;
   `needs_item_page` is removed — `2026-11-15-list-pages-design.md`.)*

## 5. Design

### 5.1 Logic questions (per component)

Every component answers these questions. Each answer is one value from a closed list, or
`not_stated`. Each answer other than `not_stated` carries **evidence**: the exact page phrase that
states it, which the gate checks verbatim against the page text (as raw_text lines are checked
today).

| Question | Values (v0, from the spike) |
|---|---|
| `attaches_to` — what the offer is attached to | `single_bet`, `accumulator`, `any_bet` (singles and accumulators alike), `bet_builder`, `selection` (a market the operator picks), `customer_bet` (a bet the customer chooses to apply it to), `deposit`, `play` (play over a period), `registration`, `referral`, `free_entry` |
| `earned_when` — when the reward is earned | `any_result` (just for doing it), `bet_wins`, `bet_loses`, `match_event`, `rank`, `random_in_play`, `random_pick` (player spins, opens or picks), `draw`, `tasks`, `level` (loyalty level or points) |
| `effect` — what the player gets | `better_odds`, `extra_winnings`, `paid_as_winner`, `stake_back`, `share_back` (a % back over a period), `deposit_match`, `reward` (a separate reward) |
| `reward_form` | `cash`, `bonus`, `free_bet`, `free_spins`, `tickets`, `prize` (physical or named prize), `points`, `mixed` |

Each answer is **one value** (builder's call, recorded here). Two different logics on one page are
two components, as the ratified boundary rules already say; a choice between reward forms uses
`choice_group` as today; `reward_form = mixed` covers one reward paid in several forms.

`reward_form` **replaces** the four existing reward-form fields (`payout_form`, `reward_form`,
`bonus_form`, `refund_type`, kind `payout_form`); `physical` maps to `prize`. The fact is stored
once, as a logic answer (designer's call).

Other value fields (amounts, percents, legs, odds, dates, wagering, expiry, levels, choice groups)
stay as they are in the domain today, as one shared catalogue usable by any component. The
type-specific field lists (`TYPE_FIELD_NAMES`) go away with the types.

### 5.2 Rows (mechanic rules)

Rows live in one table in `packages/domain`: an id, a human name, and the answer conditions. The
first rule whose conditions hold names the row. The table is versioned; a change is a ratified
taxonomy change (`docs/taxonomy-changes.md`).

Rows v0 (from the spike, with decision 2 applied):

| Row id | Name | Conditions |
|---|---|---|
| `odds_boost` | Odds boost on a selection | effect = better_odds |
| `acca_winnings_boost` | Accumulator winnings boost | effect = extra_winnings, attaches_to = accumulator |
| `bet_builder_boost` | Bet builder boost | effect = extra_winnings, attaches_to = bet_builder |
| `profit_boost` | Profit boost the customer applies | effect = extra_winnings, attaches_to = customer_bet |
| `paid_as_winner_on_event` | Bet paid as winner on a match event | effect = paid_as_winner, earned_when = match_event |
| `stake_back_on_event` | Stake back on a match event | effect = stake_back, earned_when = match_event |
| `acca_loss_refund` | Accumulator loss refund | effect = stake_back, earned_when = bet_loses, attaches_to = accumulator |
| `bet_loss_refund` | Bet refund on loss | effect = stake_back, earned_when = bet_loses |
| `bet_and_get` | Bet and get | earned_when = any_result, attaches_to ∈ {single_bet, accumulator} |
| `cashback` | Cashback over a period | effect = share_back |
| `deposit_offer` | Deposit offer | attaches_to = deposit, effect ∈ {deposit_match, reward} |
| `signup_reward` | Reward for signing up | attaches_to = registration, effect = reward |
| `ranked_competition` | Ranked competition | earned_when = rank |
| `random_drops` | Random prizes during play | earned_when = random_in_play |
| `instant_random_reward` | Instant random reward (wheel, box, pick) | earned_when = random_pick |
| `prize_draw` | Prize draw | earned_when = draw |
| `missions` | Missions | earned_when = tasks |
| `loyalty` | Loyalty levels and points | earned_when = level |
| `refer_a_friend` | Refer a friend | attaches_to = referral |
| `free_entry_games` | Free-entry games with prizes | attaches_to = free_entry |
| `unclassified` | Not enough information | some answer is `not_stated` and no rule matched; the known answers are shown; sets `needs_item_page` when the card links to its own page |
| `no_matching_row` | Logic not in the table yet | every answer is stated and no rule matched; a candidate for a ratified row-table change, never for an item-page fetch |

Each row also names its **comparison columns** — the value fields the table shows for it (for
`acca_winnings_boost`: reward form, boost ladder or maximum %, minimum legs, minimum odds,
vertical). Extra stated fields are kept but not shown as columns.

### 5.3 Comparison table

- One table row per (row id, vertical) across the operator and the competitors.
- Matching is per **component**; components are grouped under their promotion for display, so
  "deposit match + spins" against "deposit match only" shows a partial match.
- `unclassified` components appear in their own section with the known answers and the reason
  ("title only — item page not read yet").

### 5.4 Parser (S03 rework)

- The output envelope replaces `type` with the four answers and their evidence; vertical, value
  fields, name and raw_text stay.
- The gate checks: every answer is a listed value or `not_stated`; every evidence phrase is on the
  page; value fields validate as today. The row is computed by code after the gate, never by the
  model.
- The instructions describe the questions and their values with neutral, invented examples; the
  row table is **not** shown to the model, so it answers facts, not categories.
- Active-subset scoping (decision 18) stays: by vertical.

### 5.5 Following item pages (decision 3)

*Superseded 2026-11-15 (`2026-11-15-list-pages-design.md`): every listed promotion's own page is
read, and only it gives logic — the card's answers never "win" or combine with it. The text below is
kept as the record.*

- When a list-page component ends `unclassified` (or with `not_stated` answers) and the card links
  to its own page, capture fetches that page and the parser reads it; the item page's answers win.
- This belongs to the capture/fetch phases (S07 extension, S08 fetcher). S03 records a
  `needs_item_page` flag with the link; it does not fetch.
- The corpus gains item pages for the title-only cards it already has where they can be captured
  (human gate, like S01) — later, not before the S03 acceptance run (decision 8).

### 5.6 Ground truth and scoring

- `expected.json` components carry the four answers (with evidence) instead of `type`; the
  expected row is computed by the same code. The re-draft is AI-made, logged in
  `fixtures/PROVENANCE.md`, and approved by the owner as one batch (D8).
- The scorer reports: accuracy per question, **row accuracy** (replaces type accuracy), field
  accuracy, invented fields, raw_text and evidence traceability. Components match by row within a
  promotion, not by position.
- Gated measures and thresholds are those of decision 6, ratified in G10 before the acceptance run.
  No threshold is lowered. A component whose row is wrong is unmatched, so its fields count as
  missing and its stated values as invented — the same strictness as a wrong type today.

### 5.7 Other phases

- **Identity (S04)**: the structural signature uses row id + vertical where it used type +
  vertical (`docs/promotion-identity.md`, tiers 2 and component identity). Rows are more stable
  than types, which helps the zero-diff goal.
- **Compliance (S06)**: no rule references a type name today (`docs/compliance-rules.md`); rules
  use fields and verticals. No change expected; checked when S06 starts.
- **Generation (S09)**: counter-promotions are proposed per row, changing columns (form, amount).

## 6. Constraints

- CLAUDE.md rules 2–4, 8, 9 unchanged. "Not stated" is a valid, honest answer.
- Every value and every logic answer traces to page text.
- Remaining S03 budget is $3.59 (D6); spend follows decision 7, and every live run's cost is
  reported.
- Nothing is committed without the owner's approval per change.

## 7. Delivery order

1. Gate **G10 — logic taxonomy** (G8 and G9 are taken): the owner ratifies the questions, values and rows v0 (this
   document plus a short ratification doc, like G2). Experts review it when available.
2. Domain: questions, values, rows table, shared field catalogue, schema; tests from the spike cases.
3. Ground truth re-draft (answers + evidence) for all 31 fixtures; owner approves the batch.
4. Parser and gate; scorer with row accuracy; offline re-scoring where possible.
5. Owner ratifies row-accuracy thresholds; one acceptance run.
6. Spec updates: decision 15 superseded, `docs/02-promotion-taxonomy.html` rewritten around rows,
   `docs/promotion-identity.md` key change, S03 phase doc. These files are locked (AGENTS.md rule
   8): the agent edits them only after G10 ratifies the content, and the owner reviews every change
   before it is committed (as in G2).

The 44 spike cases with their answers are in `2026-11-14-logic-spike-cases.md`; they seed the
domain tests (step 2) and the re-draft (step 3).

## 8. Left to the builder

- Exact names of fields in the output envelope and how evidence is encoded.
- Whether `not_stated` evidence is omitted or empty.
- How comparison columns per row are declared.
- Test structure and file layout, following the existing packages.

## 9. Open questions (for the owner, then experts)

- Values or rows that the 31 fixtures do not exercise (bet builder boost, loyalty, missions):
  keep in v0 or add when first seen?
- Policy: may the system recognise known network campaigns or game formats (Drops & Wins = drops +
  tournaments) from a cited list, or only from page words? (report Q10)
- Should a `match_event` row distinguish sports (goal lead vs substitute scores) or keep them
  together, as v0 does?
