# S04 — Identity and diff engine

**Owner:** agent · **Depends on:** S03 · **Blocks:** S05, S08, S10b

Change detection is the payoff of the product. Without stable identity every scan reports every promotion as both new and expired.

**Changed under G10 (2026-11-14):** the structural key uses the comparison row (computed from the
logic answers, `docs/logic-taxonomy.md`) where it used `type`.

## Read first
- `docs/promotion-identity.md` — the whole document. It is the specification for this phase
- `docs/decisions.md` — decisions 38, 39, 40

## The core rule
Identity is **assigned once and carried forward, never recomputed**. A fingerprint is a matching aid, not the identity. You are detecting changes to the fields, therefore you cannot identify by the fields.

## Tasks
- [ ] Tier 1 — operator anchors: promo-specific terms URL, the URL the card links to, a bonus code in the copy. Exact when present, checked first because it is free
- [ ] Tier 2 — structural signature: row + `vertical` + normalised name, lowercased, punctuation stripped, **all numbers and currency amounts stripped**
- [ ] Tier 3 — similarity, on leftovers only. Row and `vertical` are a hard gate (`unclassified` passes the row gate — see the identity document). One small bounded model call over what is left
- [ ] Tier 4 — remainder is genuinely new or genuinely gone
- [ ] Component matching **within** a matched promotion: match on row + `vertical`, fall back to order or nearest field values on collision, unmatched old = removed, unmatched new = added
- [ ] Storage: `known_fingerprints`, `known_names`, `rejected_matches`, `anchor`, `first_seen`, `last_seen`, `status: active | pending_removal`
- [ ] Removal guard: a failed or incomplete scan produces **zero** removals. Disappearance is confirmed across **two consecutive complete scans** before deletion
- [ ] Ambiguous matches default to "same, changed", marked provisional. Both a confirmation and a rejection are stored as anchors — the same pair is never queried twice
- [ ] Field-level diff output: new / changed(field, from, to) / expired / component added / component removed

## Tests owed
- **corpus:** parse and match the same fixture twice → **0 diffs**, on every fixture
- **corpus:** 10 hand-made single-change mutations → **exactly 1 diff** each, of the expected shape
- **unit:** 10 repeat runs → byte-identical output. Matching is deterministic
- **unit:** "£100 Welcome Bonus" and "Welcome Bonus up to £200" reduce to the same tier-2 signature
- **unit:** a renamed, repriced, restructured promotion keeps its id when an anchor is present
- **unit:** an incomplete scan produces 0 removals even when promotions are missing from it
- **unit:** absent once → `pending_removal`; absent twice → removed; present again while `pending_removal` → back to `active` with the same id
- **unit:** a rejected pair is never re-queried
- **unit:** when uncertain, the engine leans to "same, changed" — assert on a constructed borderline pair
- **unit:** a promotion that was X, became Y, and reverted to X still matches, via `known_fingerprints`
- **unit:** a component that was `unclassified` and gets a real row when its own page states more keeps its promotion id and is reported as a logic change, not as removed + added
- **unit:** a promotion seen only on its list page (name, no components yet) and later read from its own page keeps its id

## Acceptance
```
pnpm verify:s04
```

## Thresholds — gate G7

Confirmed by the owner on 2026-11-14.

- diffs on an unchanged page **= 0**
- diffs on one known change **= exactly 1**
- byte-identical across **10** repeat runs

## Stop if
- Zero-diff cannot be reached. Log **what** differed — a reordered list, a rotating banner, a session-dependent headline are the named suspects in the identity document. That log is the useful output
