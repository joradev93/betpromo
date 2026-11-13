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

Empty until the fixture corpus exists (gate G1). Every ambiguous split found while writing
`expected.json` files is added here as: the verbatim wording, the fixture id, the component
list chosen, and the rule in one sentence.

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
