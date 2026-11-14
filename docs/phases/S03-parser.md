# S03 — Parser and taxonomy

**Owner:** agent · **Depends on:** S01, S02 · **Blocks:** S04, S06, S09, S11

No UI in this phase. None. If promotions cannot be reliably extracted, nothing downstream matters.

## Read first
- `docs/02-promotion-taxonomy.html` — the whole type catalogue and the active-subset section
- `docs/component-boundaries.md` — must be **ratified**, not `DRAFT` (gate G2)
- `fixtures/probe/verdicts.md` — decides how much of this phase needs a model at all
- `CLAUDE.md` rules 2, 3, 4, 8, 9

## The parser is a cascade too

Follow the source, not a single strategy:

| Source | Strategy | Model involved |
|---|---|---|
| endpoint returning **named promotion fields** | per-domain field mapping, learned once, applied deterministically | no |
| endpoint returning **HTML inside JSON** | unwrap, then treat as HTML | yes |
| SSR / HTML | content reduction, then model extraction | yes |

The mapping branch is exact and free. Prefer it wherever S02 says it exists. Do not route an endpoint source through the model because it is easier.

## Tasks
- [ ] Content reduction: strip a page to meaningful content, target ~90% smaller. Measure and log the ratio
- [ ] Active-subset scoping: only the operator's verticals are considered. A casino-only operator's parser never sees sports types
- [ ] Structured extraction against the active subset, populating **only** what the source explicitly states
- [ ] Field mapping path for endpoint sources: a declarative per-domain map from response fields to schema fields, plus validation
- [ ] `raw_text` stored on every promotion — verbatim source wording, traceable to the sentence it came from
- [ ] `other` type: capture the wording, flag for review, never force into a near neighbour
- [ ] Chunking: a page with 20 promotions must not truncate mid-result. Chunk, then merge, then de-duplicate
- [ ] Component boundaries applied exactly as ratified
- [ ] Validation gate before anything is returned — nothing invalid ever reaches a caller

## Tests owed
- **corpus:** the accuracy gates below, via `pnpm eval:corpus`
- **unit:** content reduction keeps every promotion-bearing node on each fixture
- **unit:** the three ratified boundary cases split exactly as specified — "100% up to £100 plus 50 spins" → 2 components; "50 spins a day for five days" → 1 with a rate; "deposit £20 for 20 spins or £50 for 60" → 1 with tiers
- **unit:** a source stating no game contribution produces **no** `game_contribution` key
- **unit:** the field-mapping path produces identical output on 100 repeat runs (it is deterministic; assert it)
- **corpus:** the longest fixture returns the full promotion count — no truncation
- **unit:** a sports type is never returned for a casino-only active subset

## Acceptance
```
pnpm verify:s03
```

## Thresholds — gate G7, do not change them

Confirmed by the owner on 2026-11-14. Ground-truth corrections follow the rule in
`docs/05-execution-plan.md` ("Ground-truth corrections"): each needs the owner's approval.

- field-level accuracy **≥ 90%**
- type classification accuracy **≥ 95%**
- `raw_text` coverage **= 100%**
- fields populated that `expected.json` does not contain **= 0**
- truncation on the longest fixture **= 0**
- the active subset must score **higher** than the full 43 on the same fixtures — if it does not, the argument in the taxonomy document is unproven and that is a finding worth recording

## Stop if
- `docs/component-boundaries.md` is still `DRAFT`
- A threshold is missed three times. Record what the confusion matrix says — which type pairs are being confused is the useful output, not the failure itself
