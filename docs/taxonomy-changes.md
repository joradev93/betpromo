# Taxonomy changes

Owner-approved changes to the field model that go beyond `docs/02-promotion-taxonomy.html`.
That file is locked for agents (`AGENTS.md` rule 8) and says "Field names are proposals, not
final"; this file records each change, why it was made, and where it lives in code.

The code is the single source of truth: `packages/domain/src/fields.ts`.

---

## 2026-12-03 — `deposit_wagering_requirement` added

**Decided by:** project owner, after usability test 8 (`reports/user-test/2026-12-03-misho-8-full.md`).

| Field | Level | Kind | Meaning |
|---|---|---|---|
| `deposit_wagering_requirement` | component, common | multiplier | How many times the deposit must be wagered **before** the bonus is given. |

**Why:** totogaming.am's deposit bonus states two wagering steps in order: "Դեպոզիտի խաղարկում՝ x5"
(the deposit x5, then the bonus is given) and "Բոնուսի խաղարկում՝ ×5" (the bonus x5). The existing
`wagering_requirement` with `wagering_applies_to` holds one wagering only; `deposit_and_bonus` means
one wagering of the two together, which is not the same offer (here the bonus does not exist until
the deposit step is done). Without the field the first step survived only in `raw_text`, and the
money layer could not price it.

**Usage:** the bonus's own wagering stays `wagering_requirement` + `wagering_applies_to: bonus`. One
wagering of deposit and bonus together stays `wagering_applies_to: deposit_and_bonus` with no
`deposit_wagering_requirement`. Parser rule in `packages/parser/src/rules.ts`; ground truth
correction E72 (`fixtures/PROVENANCE.md`).

---

## 2026-11-13 — `min_stake` added, `max_stake` made common

**Decided by:** project owner, during S01 ground-truth drafting.

| Field | Level | Kind | Meaning |
|---|---|---|---|
| `min_stake` | component, common to all types | money | The smallest **single** bet or wager that qualifies. |
| `max_stake` | component, common to all types | money | The largest **single** bet or wager allowed (for example the maximum bet while using a bonus). |

**Why:** the fixture corpus states minimum stakes on many offers ("Minimum Stake: $5 USD",
"1000 AMD minimum bet amount", "minimum eligible wager amount per spin … 100 AMD") and maximum
bets on bonus terms ("The maximum bet amount is €15"). Without a field the value survives only in
`raw_text`, the scorecard cannot test it, and offers that differ only in stake rules look identical
in comparison.

**Not covered by these fields:** cumulative requirements such as "wager a min. of €10 during the
day" or "spend £5 or more". They are a total, not a single stake, and stay in `raw_text`.

**Compatibility:** `max_stake` was already a type-specific field on `boosted_odds`,
`best_odds_guaranteed` and `profit_boost_token` with the same kind (money). Making it common does
not change those types.

---

## 2026-11-13 — Gate G2: `levels`, `choice_group`, common `duration_days`, `starts_on` / `ends_on`

**Decided by:** project owner, ratifying `docs/component-boundaries.md` (gate G2). The usage rules
for every field below are in that document, section 3.

| Field | Level | Kind | Meaning |
|---|---|---|---|
| `levels` | component, common to all types except `other` | list of levels: `condition` (text) plus fields of the component's own type | Several levels of one reward inside one component, in page order ("£20 for 20 spins or £50 for 60"; cashback 2% to 10% by level). |
| `choice_group` | component, common to all types including `other` | text: `"A"`, `"B"`, … | Components the customer chooses between ("a £20 Bingo Bonus or 50 Free Spins"). |
| `duration_days` | component, now common to all types | count | Days the reward can be earned or received, counted from the start of the promotion. Was a type field on seven types; their meaning is unchanged. |
| `starts_on` | promotion | date | First day of the stated promotion period. |
| `ends_on` | promotion | date | Last day of the stated promotion period. Absent for "until further notice". |

**Why:**

- `levels` — tiered offers are common in the corpus (`totogaming.am-2026-11-13-3`,
  `vbet.com-2026-11-13-3`, decisions.md case "Deposit £20 for 20 spins or £50 for 60"). The
  existing structures (`deposits_covered` on `welcome_bonus`, `boost_ladder` on `acca_boost`) fit
  one type each. One generic structure covers every type, and its levels are validated against
  the type's own fields. The name `tiers` was not used: it is already the `loyalty_vip` field for
  VIP tiers.
- `choice_group` — "A or B" welcome choices (`meccabingo.com-2026-11-13-4`) could not say that
  only one of the components is given; comparisons would count both.
- `duration_days` — "50 spins a day for five days" had nowhere to put the five days on
  `free_spins`. Making the field common fixes this for any daily rate, as `max_stake` was made
  common before.
- `starts_on` / `ends_on` — pages state promotion periods ("runs from … 2nd November 2026 until …
  30th January 2027"). The overnight alert can then tell a planned end from a removal, and the
  post-V1 ideas in `ideas/` need the period.

**Validation (code):**

- `levels`: at least two levels; each has `condition` and at least one other field; conditions
  are unique; every level sets the same fields; a field set in a level must not also be set on
  the component.
- `choice_group`: labels are canonical (first label `"A"`, then `"B"`, …, in component order),
  each is used by at least two components, at most 26 groups.
- These cross-field checks also run when other fields are invalid, so every problem is reported
  in one pass.
- `ends_on` must not be before `starts_on`.

**Where in code:** `packages/domain/src/fields.ts` (`duration_days`, `choice_group` in the common
list), `packages/domain/src/schema.ts` (`levels`, `Level<T>`, promotion dates, the checks above).

**Compatibility:** all fields are optional. Existing `expected.json` files stay valid; the corpus
was updated where the new rules apply (`fixtures/PROVENANCE.md`, drafting log).

## 2026-11-14 — logic classification (G10, ratified)

The 43 named types are replaced by four logic answers per component and a fixed row table; see
`docs/logic-taxonomy.md`. Ratified by the owner on 2026-11-14 (gate G10).

## 2026-11-14 — `bet_and_get` accepts `any_bet` (G10 amendment)

The owner extended row 9 of `docs/logic-taxonomy.md`: a reward for placing a bet whatever the
result also applies when the offer covers singles and accumulators alike (`any_bet`).

## 2026-11-14 — names are never evidence (G10 amendment, rule 2.2)

The owner replaced rule 2.2 of `docs/logic-taxonomy.md`: a promotion's name, title or category
label is never evidence for a logic answer; only the description and the terms are. Enforced in
code: an answer's evidence must appear in the promotion's `raw_text` outside the lines that repeat
its name.

## 2026-11-15 — list pages only find promotions (G10 amendment, rule 2.4)

The owner ruled that a list page or list endpoint only finds promotions: a card gives the name,
presence and link, never logic, amounts or terms, which come only from each promotion's own page.
The parser reads list pages in a names-only list mode; `ListedPromotion` holds what a list gives;
`needsItemPage` is removed (every listed promotion's page is read). The S03 thresholds apply to
item pages; list pages are scored by name, reported and not gated. Name lines are now recognised by
their words (final review). Design: `docs/superpowers/specs/2026-11-15-list-pages-design.md`.

## 2026-11-15 — evidence made only of name words (G10 amendment, rule 2.2)

The owner chose option A from the final review: evidence that consists only of words of the
promotion's name is rejected, even where the description repeats the name. Enforced in
`packages/domain/src/schema.ts` and stated in the parser rules.
