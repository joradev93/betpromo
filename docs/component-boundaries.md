# Component boundaries

**RATIFIED — 2026-11-13, by the project owner (gate G2).** The cases and rules were drafted by
an AI from the fixture corpus (`fixtures/PROVENANCE.md`) and decided item by item by the owner.
A gambling-promotions expert has not reviewed them yet.

**Changed under G10 (2026-11-14):** the examples are restated with the four logic answers
(`docs/logic-taxonomy.md`) instead of type names. The boundary rules themselves are unchanged. In
the JSON below, `logic` holds only the answers the quoted wording states, each with its evidence;
an answer the wording does not state is left out. The same examples are in the parser's
instructions (`packages/parser/src/rules.ts`, `BOUNDARY_EXAMPLES`).

Where one component of a promotion ends and the next begins, and the field rules that keep the
same offer parsing the same way on every run. Decision 26 settles the model (one promotion, many
components). Without fixed rules the same offer splits differently on different runs, and every
re-read looks like a change (S04 identity).

Every rule below obeys `CLAUDE.md` rule 2: populate only what the source states. Totals,
durations, years and verticals the page does not state are left out, never computed or guessed.

New fields named here are recorded in `docs/taxonomy-changes.md`; the code is
`packages/domain/src/fields.ts` and `packages/domain/src/schema.ts`.

---

## 1. Settled cases (from `docs/decisions.md`) — confirmed

### 1.1 A match plus spins is two components

> "100% up to £100 plus 50 spins"

**Rule:** parts with their own terms are separate components, even inside one offer.

```json
[
  { "vertical": "multi", "logic": {}, "match_percent": 100, "max_bonus": 100 },
  {
    "vertical": "casino",
    "logic": {
      "effect": { "value": "reward", "evidence": "50 spins" },
      "reward_form": { "value": "free_spins", "evidence": "spins" }
    },
    "spins_count": 50
  }
]
```

The match is `multi` here only because nothing on the page says where it applies (rule 3.3). This
short wording does not say what the match is attached to, so the first component has no answers
and is `unclassified`; on a real page the surrounding text ("on your first deposit") supplies them.
(Originally `welcome_bonus` + `free_spins`.)

### 1.2 A daily rate is one component, not one per day

> "50 spins a day for five days"

**Rule:** a repeated allowance is one component carrying the rate, not one component per
repetition.

```json
[
  {
    "vertical": "casino",
    "logic": {
      "effect": { "value": "reward", "evidence": "50 spins" },
      "reward_form": { "value": "free_spins", "evidence": "spins" }
    },
    "spins_per_day": 50,
    "duration_days": 5
  }
]
```

`spins_count` is left out: the wording states a rate, not a total, and 250 would be computed,
not read. "for five days" is `duration_days` (rule 3.2).

### 1.3 Alternative deposit levels are one component with levels

> "Deposit £20 for 20 spins or £50 for 60"

**Rule:** "A for X or B for Y" is one component with `levels` (rule 3.1), not two components.

```json
[
  {
    "vertical": "casino",
    "logic": {
      "attaches_to": { "value": "deposit", "evidence": "Deposit" },
      "effect": { "value": "reward", "evidence": "20 spins" },
      "reward_form": { "value": "free_spins", "evidence": "spins" }
    },
    "levels": [
      { "condition": "Deposit £20", "spins_count": 20 },
      { "condition": "Deposit £50", "spins_count": 60 }
    ]
  }
]
```

---

## 2. Rules from the corpus — ratified

Each case was found while writing the `expected.json` files.

### 2.1 Same mechanic, different rule per sport → one component per sport

> "Foot : ton équipe mène de 2 buts … Basket : ton équipe mène de 20 points … Hockey-sur-glace : ton équipe mène de 3 buts"
> — `daznbet.fr-2026-11-13-5`

Three components with the same logic (`effect = paid_as_winner`, `earned_when = match_event` —
row "Bet paid as winner on a match event"), each with its own `trigger_condition`, `sport`,
`markets`. (Originally three `early_payout` components.)
**Rule:** when one mechanic has a different trigger per sport, each sport is a component.

### 2.2 Offer with two different rewards → two components

> "Ton 1er pari doublé … jusqu'à 50€ en BonusBets … Et profite également d'un cashback jusqu'à 50€"
> — `daznbet.fr-2026-11-13-2`

**Rule:** as 1.1 — rewards with their own terms are separate components.

### 2.3 "A or B" choice between rewards → `choice_group`

> "a £20 Bingo Bonus or 50 Free Spins … plus a £10 Club Voucher" — `meccabingo.com-2026-11-13-4`

The bingo bonus component (bingo, `reward_form = bonus`) and the spins component (casino,
`reward_form = free_spins`) both carry `"choice_group": "A"`; the club voucher comes with either
choice and has no label. (Originally `welcome_bonus` and `free_spins`.)
**Rule:** components the customer chooses between share a `choice_group` label (rule 3.1).

### 2.4 Championship with free entry tickets → two components

> "compete for your share of £675K … Get 10 Tickets FREE" — `meccabingo.com-2026-11-13-2`

A ranked component (`earned_when = rank`, prize pool) + a free tickets component
(`reward_form = tickets`, 10 tickets). Under G10 the category label "Championship" is not evidence
for `rank` (`docs/logic-taxonomy.md` § 2.2); the description must state the ranking. (Originally
`tournament` + `free_bingo_tickets`.)
**Rule:** a free entry reward is its own component when it has its own terms.

### 2.5 Tournament series with named events → one component

> "198 tournaments … $2,000,000 guaranteed across the series" plus a table of six events
> — `stake.com-2026-11-13-4`

One component for the series (`earned_when = rank` where the text states the ranking); the
events are its schedule. (Originally one `tournament` component.)
**Rule:** scheduled events inside one series are not components unless each is claimable alone.

### 2.6 Multi-mechanic campaign → one component per reward route

> Weekly and monthly leaderboards, weekly draws, Grand Bonus Draw, missions, daily free tries
> — `promos.www.adjarabet.am-2026-11-13-2`

**Rule:** each way to win a reward is a component. A mechanic that only earns entries for
another component (missions that give draw tickets, tries that feed a draw) is a condition of
that component, not a component of its own; its wording stays in `raw_text`.

**Added 2026-11-16 by the project owner:** several games played with one shared allowance (the
same tries, spins or credits — here the daily tries from one progress bar, spent on Wheel, 3-Reel
Slot, Super Wheel and Honey Wins) are one component, even when each game has its own prize list.
Runs that gave each game its own component made the same page parse differently on every run.

**Added 2026-11-16 by the project owner:** when the page names the eligible games for the whole
promotion ("All slot games, Crash games and Galaxsys games are eligible during the promo"),
`eligible_games` goes on every component earned by play (`attaches_to = play`).

### 2.7 Tiered percentages → one component with `levels`

> Cashback 2% / 4% / 6% / 8% / 10% by activity level — `totogaming.am-2026-11-13-3`;
> free bet 50% / 75% / 100% by lost selections — `vbet.com-2026-11-13-3`

**Rule:** one component; each stated level goes in `levels` (rule 3.1). A level value is
recorded only if a value field exists for it. Under G10 all value fields form one shared
catalogue, so the field the old `acca_insurance` type lacked is now available to every component.
The vbet levels are still in `raw_text` only; adding them to the ground truth is a later
correction that needs the owner's approval (D8, `fixtures/PROVENANCE.md`).

---

## 3. Field rules — ratified

### 3.1 `levels` and `choice_group`

**`levels`** — several levels of one reward inside one component, in page order.

- Each level is `condition` plus value fields from the shared catalogue (originally: fields of the
  component's own type and the common fields); at least one besides `condition`.
- `condition` is exact page text that identifies the level: the level's name when the page names
  it ("Bronze", "VIP"), otherwise its qualifying wording ("Deposit £50"). Requirements behind a
  named level stay in `raw_text`.
- At least two levels. Each level has its own `condition`, and every level sets the same fields
  (levels are alternatives of one reward, so they differ in values, not in shape).
- A field set inside a level is not also set on the component. Fields that are the same for
  every level stay on the component.
- Never inside a level (`levels`, `choice_group`). (The original "not used on `other`" ended
  with the `other` type.)

**Added 2026-11-16 by the project owner:** steps a player passes one after another (a running
total of stakes or deposits) are `levels` only when each step states a fixed reward ("100€
staked → 10€ BonusBets"). Steps that only give tries, spins, kicks or tickets are a condition of
the component they feed and stay in `raw_text` (rule 2.6).

**`choice_group`** — "one of" between components.

- Components the customer chooses between carry the same label.
- Labels are `"A"`, `"B"`, … in order of first appearance in `components`, so the same offer
  always gets the same labels.
- Each label is used by at least two components; at most 26 groups (`"A"` to `"Z"`). A component that comes with every choice has
  no label. Allowed on every component.

**Added 2026-11-16 by the project owner:** an option that bundles several rewards (totogaming
welcome bonus: "choose one of 4 packages", the fourth being "50 free spins + 50 free bets +
1,300 AMD Live Casino bonus") is one component with `reward_form = mixed`, the option's label,
its vertical from what the option names (several → `multi`), and only the values stated for the
bundle as a whole (its bonus amount, its total maximum win). Values of its parts stay in
`raw_text`. Splitting the parts made the data read "choose one of six".

### 3.2 `duration_days` versus `expiry_days`

**Ask: from which moment are the days counted?**

| Counted from | Field | Phrases |
|---|---|---|
| The start of the promotion: how long the reward can be earned or received | `duration_days` | "for N days", "N spins a day for N days", "during the N days of the promotion", "N-day tournament" |
| The moment the reward is credited: how long it can be used | `expiry_days` | "valid for N days", "expires after N days", "must be used / wagered within N days" |

- `duration_days` is a common component field (it was on seven types only).
- Neither field: payout or crediting delays ("credited within 24 hours", "paid within 3 working
  days"), windows that are not whole days ("within one hour"), calendar dates (rule 3.4).
- Hours become days only when divisible by 24 ("72 hours" → 3; "36 hours" → not recorded).
- Unclear which field → neither.

### 3.3 Vertical of a component

- The vertical comes from what the page itself shows: the promotion wording, its heading, the
  page section or tab it sits in, and the URL path (for example `/casino/promotions`).
- Knowledge about the operator does not count ("this is a bingo brand").
- No signal on the page → `multi`.
- The signal used is kept in `raw_text` where it is text (heading, section name), so the vertical
  can be traced to the page.

### 3.4 Promotion period: `starts_on` and `ends_on`

- Promotion-level fields, kind `date` (`YYYY-MM-DD`). Date only: time and timezone stay in
  `raw_text`.
- "until further notice" → no `ends_on`.
- Dates of events inside the promotion (draws, tournament days, matches) are not these fields;
  `draw_date` and `schedule` exist for them.
- `starts_on` is never after `ends_on`.

**Missing year.** A date written without a year gets a year only when the page proves it:

1. a stated weekday matches the day and month in exactly one of: capture year − 1, capture
   year, capture year + 1 (example: "Tuesday 21st July", captured in 2026 → 2026, because
   21 July is a Monday in 2025 and a Wednesday in 2027); or
2. the same promotion states that date with a year elsewhere on the page.

Otherwise the field is left out.
