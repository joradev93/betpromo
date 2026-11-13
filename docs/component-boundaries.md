# Component boundaries

**DRAFT — awaiting ratification (gate G2)**

Where one component of a promotion ends and the next begins. Decision 26 settles the model
(one promotion, many components); `docs/decisions.md` → "Open — component boundaries" settles
three cases and leaves the rest to the corpus. Without fixed rules the same offer splits
differently on different runs, and every re-read looks like a change (S04 identity).

S03 does not start until a human ratifies this document (`docs/HUMAN-GATES.md`, G2).

Every rule below obeys `CLAUDE.md` rule 2: populate only what the source states. Totals,
durations and verticals the wording does not state are left out, never computed or guessed.

---

## 1. Settled cases (from `docs/decisions.md`)

### 1.1 A match plus spins is two components

> "100% up to £100 plus 50 spins"

**Rule:** parts with their own terms are separate components, even inside one offer.

```json
[
  { "type": "welcome_bonus", "vertical": "multi", "match_percent": 100, "max_bonus": 100 },
  { "type": "free_spins", "vertical": "casino", "spins_count": 50 }
]
```

`welcome_bonus` uses `multi` here only because the wording does not say where the match
applies (S01 Q1). If the page says "casino welcome bonus", it is `casino`. Whether this wording
is instead one `deposit_match_spins` component is a classification question for the corpus;
the decision text says two components.

### 1.2 A daily rate is one component, not one per day

> "50 spins a day for five days"

**Rule:** a repeated allowance is one component carrying the rate, not one component per
repetition.

```json
[{ "type": "free_spins", "vertical": "casino", "spins_per_day": 50 }]
```

`spins_count` is left out: the wording states a rate, not a total, and 250 would be computed,
not read. See open item 3.2 for the "five days".

### 1.3 Alternative deposit levels are one component with tiers

> "Deposit £20 for 20 spins or £50 for 60"

**Rule:** "A for X or B for Y" is one component with tiers, not two components.

Not representable yet: the taxonomy has no tier field for this shape. See open item 3.1.

---

## 2. Cases from the corpus

Every ambiguous split found while writing `expected.json` files: the wording, the fixture id,
the component list chosen, and the rule in one sentence. The answers were AI-drafted (see
`fixtures/PROVENANCE.md`), so each case below is a **proposal for the ratifier**, not a settled rule.

### 2.1 Same mechanic, different rule per sport → one component per sport

> "Foot : ton équipe mène de 2 buts … Basket : ton équipe mène de 20 points … Hockey-sur-glace : ton équipe mène de 3 buts"
> — `daznbet.fr-2026-11-13-5`

Chosen: three `early_payout` components, each with its own `trigger_condition`, `sport`, `markets`.
**Proposed rule:** when one mechanic has a different trigger per sport, each sport is a component.

### 2.2 Welcome offer with two different rewards → two components

> "Ton 1er pari doublé … jusqu'à 50€ en BonusBets … Et profite également d'un cashback jusqu'à 50€"
> — `daznbet.fr-2026-11-13-2`

Chosen: `other` (first bet doubled) + `cashback` (stake milestones).
**Proposed rule:** consistent with 1.1 — rewards with their own terms are separate components.

### 2.3 "A or B" welcome choice → not representable

> "a £20 Bingo Bonus or 50 Free Spins … plus a £10 Club Voucher" — `meccabingo.com-2026-11-13-4`

Chosen: `welcome_bonus` (bingo) + `free_spins` (casino) + `other` (club voucher), with nothing
marking that the first two are alternatives. **Open:** the model needs a way to say "one of".
Related to 3.1 (tiers).

### 2.4 Championship with free entry tickets → two components

> "compete for your share of £675K … Get 10 Tickets FREE" — `meccabingo.com-2026-11-13-2`

Chosen: `tournament` (prize pool) + `free_bingo_tickets` (10 tickets).
**Proposed rule:** a free entry reward is its own component when it has its own terms.

### 2.5 Tournament series with named events → one component

> "198 tournaments … $2,000,000 guaranteed across the series" plus a table of six events
> — `stake.com-2026-11-13-4`

Chosen: one `tournament` component for the series; the events are its schedule.
**Proposed rule:** scheduled events inside one series are not components unless each is claimable alone.

### 2.6 Multi-mechanic campaign → one component per reward route

> Weekly and monthly leaderboards, weekly draws, Grand Bonus Draw, missions, daily free tries
> — `promos.www.adjarabet.am-2026-11-13-2`

Chosen: two `leaderboard` + one `prize_draw`. Missions and free tries (which feed the draws) were
not modelled. **Open:** whether qualifying mechanics (missions) are components or conditions.

### 2.7 Tiered percentages → one component, percent omitted

> Cashback 2% / 4% / 6% / 8% / 10% by activity level — `totogaming.am-2026-11-13-3`;
> free bet 50% / 75% / 100% by lost selections — `vbet.com-2026-11-13-3`

Chosen: one component each, percent omitted because it is not a single value. Same open question as 3.1.

---

## 3. Open — needs a human decision

### 3.1 How tiers are represented

Case 1.3 needs a component that holds several (deposit → reward) levels. The taxonomy has
`deposits_covered` (`welcome_bonus`: "100% first, 50% second, 25% third") and `boost_ladder`
(`acca_boost`), but neither fits "£20 for 20 spins or £50 for 60" on `free_spins`.

Not invented here. Options for the ratifier: add a tier list to `free_spins` (and which other
types); reuse one structure across types; or record such offers as `other` until decided.

### 3.2 Duration of a daily rate

Case 1.2 states "for five days". `free_spins` has no field for how many days a rate runs
(`expiry_days` is validity, not duration; `duration_days` exists on other types only).
Until a field is ratified, the duration is kept only in `raw_text`.

### 3.3 Vertical of an unspecified match

Case 1.1 uses `multi` when the wording does not name a product. Confirm that a component on a
casino-only page is still `multi` when the wording itself is silent, or whether page context
counts as the source stating it.
