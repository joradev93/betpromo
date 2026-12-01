# Promotion identity across scans

**Decisions 38–40.** Change detection is the payoff of the whole product. Without a reliable
identity, every scan reports every promotion as both new and expired.

**Changed under G10 (2026-11-14):** the structural key uses the comparison **row** (computed from
the four logic answers, `docs/logic-taxonomy.md`) where it used the type. Tiers 2 and 3, component
identity, and the note on `unclassified` below are the only changes.

## The core rule

**Identity is assigned once and carried forward. It is never recomputed.**

A promotion receives a permanent internal id the first time it is seen. Every later scan is a
*matching* problem — reconciling today's parsed promotions against yesterday's stored ones and
carrying the id across.

A fingerprint is **not** the identity. It is one matching aid among several.

This is what lets an offer be renamed, repriced and restructured over six months and remain
recognisably the same promotion.

### Why naive approaches fail

You want to detect changes to the fields, so **you cannot identify by the fields.**

| Approach | Why it fails |
|---|---|
| Hash the whole promotion | Any change = deletion + addition. 100% churn, zero signal. |
| Hash the name | Marketing rewrites headlines constantly. Also collides. |
| Hash row + vertical | Immediate collision — one operator runs five deposit offers. |
| Position on page | Reorders constantly; promos rotate. |

## The matching ladder

Four tiers. Each runs only on what the previous tier could not match.

### Tier 1 — Operator-assigned anchors
- a promo-specific terms URL (`/promotions/welcome-bonus/terms`)
- the URL the promotion card links to
- a bonus code in the copy (`use code WELCOME100`)

Exact when present. The operator's own identifier — survives every rename and repricing.
Check first: it is free.

### Tier 2 — Structural signature
**row** + `vertical` + **normalised name**, where the row is the one computed from the logic
answers (`docs/logic-taxonomy.md` § 3). For a promotion with several components, the row and
vertical of every component take part, in a fixed order.

Normalisation: lowercase, strip punctuation, and **strip all numbers and currency amounts**.

```
"£100 Welcome Bonus"        → welcome bonus
"Welcome Bonus up to £200"  → welcome bonus
```

Stripping amounts is deliberate — the amount changing is exactly what you are detecting, so
it must not participate in identity.

### Tier 3 — Similarity, on leftovers only
Score each candidate pair: row and `vertical` **must** match (hard gate), then field
overlap, name token similarity, `raw_text` similarity. Above a threshold → same promotion,
renamed.

One place a model earns its keep, and the call is small and bounded: *"here are 3 unmatched
old and 2 unmatched new deposit offers — which, if any, are the same offer renamed?"*

### `unclassified` is not a row for matching (G10)

A list page only finds promotions (`docs/logic-taxonomy.md` rule 2.4): a promotion seen only on its
list has a name and no components yet, and components with rows come from its own page. A
component is `unclassified` when its own page does not state some logic answer; a later version of
that page may state it. That is new information, not a new promotion. So:

- in tier 2, a signature that contains `unclassified` is stored in `known_fingerprints` like any
  other, and the new signature is added when the row becomes known;
- in tier 3, `unclassified` on either side passes the row gate (the vertical still must match);
- the change is reported as a change of the component's logic, never as removed + added.

### A list card whose own page held only other products (S10f, rule 8)

A list that mixes products (a "multi" list) shows cards of products the operator does not run.
When a card's own page is read and the parser keeps none of its promotions and reports at least
one left out as another product, the card is not a promotion of the operator's products: the scan
leaves it out of the list's observations, so no list-only record is made for it. The verdict is
stored with the item page as a page observation `{ kind: 'other_products', count }` (in
`competitor_pages.observations`, no schema change), which the engine keeps with the page and
otherwise ignores. It therefore holds while the page is unchanged (D11, not read again), and while
it fails or is not reached; reading the page again replaces it. A page that kept none with no
promotion reported as another product (0 or unknown) is no evidence, and its card stays. Dropping a
card never removes anything by itself: a record made from it earlier goes the usual way, removed
only by complete scans (decision 39).

The exact rule is settled in S04 against the corpus; this note fixes the intent.

### Tier 4 — Whatever remains
Genuinely new, or genuinely gone.

## Component identity

Once a promotion is matched, its **components** must be matched too — otherwise "they added
free spins to the welcome package" degrades to "welcome package changed", which is exactly
the vague alert people mute.

Easy, because scope is 1–4 items:
1. match on row + `vertical` within the matched promotion (`unclassified` as above)
2. on collision, fall back to order or nearest field values
3. unmatched old = **removed**, unmatched new = **added**

Produces the sharp alert: *component added — Deposit offer, free spins, 50 spins, wager-free.*

## Stability — avoiding flip-flop

If matching is non-deterministic, the same pair matches Monday and not Tuesday, generating
phantom churn forever.

- **Matching must be deterministic** given the same inputs.
- Each stored promotion keeps **every fingerprint and name it has ever matched under**. A
  promo that was X, became Y, and reverted to X still matches.

## Removal — decision 39

**No return window. A promotion that disappears is removed immediately.** No resurrection, no
zombie records.

Accepted consequences: a seasonal offer returning next year is a **new** promotion with no
prior history; there is no "this promotion is back" alert.

### The rule that protects this — important

**A single absence is not evidence of removal.** Without a guard, one flaky scan wipes real
history and fires a wave of false "expired" alerts. At a limit of 3 competitors that is
highly visible.

1. **A failed or incomplete scan produces no removals at all.** Only a scan that completed
   successfully across all active verticals may generate removal events.
2. **Disappearance is confirmed across two consecutive complete scans** before deletion.

With daily scans this delays a removal alert by one day — negligible against eliminating the
single largest source of false alerts.

## Ambiguous matches — decision 40

Surfaced, not hidden.

- Default to **"same, changed"**, marked **provisional**
- Confirm-or-reject **inline on the change item** — not a separate queue
- **The alert never waits on an answer**
- The answer is stored as an anchor for that competitor
- **A rejection is stored too** — an anti-anchor. The same pair is never queried twice

Both answers are training data for that competitor, so accuracy improves per customer.

## Which error to prefer when uncertain

| Error | Consequence |
|---|---|
| **False "same"** — two offers merged | Reports a change that didn't happen; loses one promotion from the count |
| **False "different"** — one offer split into removal + addition | Reports **two** confident, wrong facts |

**Lean toward "same, changed".** The diff shows which fields differ, so a human spots a wrong
merge. A fake removal plus a fake addition presents as two clean confident statements with
nothing signalling doubt — and doubles the alert noise, which is what gets emails muted.

## What to store

```
CompetitorPromotion
  id                  permanent, assigned on first sight
  competitor_id
  first_seen / last_seen
  status              active | pending_removal
  anchor              terms_url / promo_code / slug, if any
  known_fingerprints  every signature ever matched to this
  known_names         every name ever seen
  rejected_matches    pairs the user confirmed are NOT the same
  current             the parsed promotion + its components
```

`status: pending_removal` holds a promotion between its first and second confirmed absence.
It is **not** a return window.

## How you know it works

**Scan an unchanged page twice and get zero diffs.** Sounds trivial, fails surprisingly
easily — a reordered list, a rotating banner, a session-dependent headline, and you report
fourteen changes on a page nobody touched.

Then: take a real fixture, make one known change, confirm exactly one diff of the expected
shape.

Same fixture corpus that proves extraction accuracy, doing double duty. **Build it before the
parser.**
