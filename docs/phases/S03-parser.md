# S03 — Parser and taxonomy

**Owner:** agent · **Depends on:** S01, S02 · **Blocks:** S04, S06, S09, S11

No UI in this phase. None. If promotions cannot be reliably extracted, nothing downstream matters.

**Changed under G10 (2026-11-14):** classification is by logic, not by type name. Each component
answers four questions with evidence; code computes the comparison row
(`docs/logic-taxonomy.md`). The tasks, tests and thresholds below are reworded to match; the
superseded wording is kept struck through where a threshold changed.

**Changed under G10 rule 2.4 (2026-11-15):** a list page only finds promotions. List pages and list
endpoints are read in a names-only list mode; logic, values and evidence are read and scored on
item pages (each promotion's own page) only.

## Read first
- `docs/logic-taxonomy.md` — the four questions, the answer rules and the row table (gate G10). `docs/02-promotion-taxonomy.html` explains it with examples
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
- [ ] Active-vertical scoping: only the operator's verticals are considered (`multi` always). A casino-only operator's parser is never offered a sports vertical, and components outside the active verticals are dropped
- [ ] Structured extraction: per component, the four logic answers (`attaches_to`, `earned_when`, `effect`, `reward_form`), each with an evidence phrase from the promotion's own text, or not stated; value fields from the shared catalogue. Populate **only** what the source explicitly states. Names, titles and category labels are never evidence
- [ ] Field mapping path for endpoint sources: a declarative per-domain map from response fields to schema fields, plus validation
- [ ] `raw_text` stored on every promotion — verbatim source wording, traceable to the sentence it came from
- [ ] Rows are computed by code from the answers, never by the model. A component with an unstated answer is `unclassified`; all four stated with no matching rule is `no_matching_row`. Never forced into a near row (replaces the `other` type)
- [ ] List mode: a list page or list endpoint returns only the names of the promotions it lists (`ListedPromotion`), never logic, values or terms; each name must be on the page
- [ ] Chunking: a page with 20 promotions must not truncate mid-result. Chunk, then merge, then de-duplicate
- [ ] Component boundaries applied exactly as ratified
- [ ] Validation gate before anything is returned — nothing invalid ever reaches a caller. It checks every answer value, that every evidence phrase is in the promotion's `raw_text` outside its name lines, and every value field

## Tests owed
- **corpus:** the accuracy gates below, via `pnpm eval:corpus`
- **unit:** content reduction keeps every promotion-bearing node on each fixture
- **unit:** the three ratified boundary cases split exactly as specified — "100% up to £100 plus 50 spins" → 2 components; "50 spins a day for five days" → 1 with a rate; "deposit £20 for 20 spins or £50 for 60" → 1 with tiers
- **unit:** a source stating no game contribution produces **no** `game_contribution` key
- **unit:** the field-mapping path produces identical output on 100 repeat runs (it is deterministic; assert it)
- **corpus:** the longest fixture returns the full promotion count — no truncation
- **unit:** a sports component is never returned for a casino-only operator
- **unit:** evidence found only in the promotion's name is rejected, also when the name line carries a marker, quotes or punctuation
- **unit:** list mode asks for names only — its schema and instructions carry no logic question, value field or evidence; a list fixture with components or `raw_text` is rejected
- **unit:** the row rules give the expected row for every spike case (`docs/superpowers/specs/2026-11-14-logic-spike-cases.md`)

## Acceptance
```
pnpm verify:s03
```

## Thresholds — gates G7 and G10, do not change them

Confirmed by the owner on 2026-11-14 (G7); the classification rows replaced the same day (G10,
`docs/logic-taxonomy.md` § 5). Ground-truth corrections follow the rule in
`docs/05-execution-plan.md` ("Ground-truth corrections"): each needs the owner's approval.

Measured on item pages (rule 2.4, 2026-11-15); list pages are scored by name — found, missing,
extra — reported, not gated. Truncation stays a list-page check.

- field-level accuracy **≥ 90%**
- row accuracy **≥ 95%** (G10)
- evidence traceability **= 100%** — every evidence phrase is in the promotion's text (G10)
- `raw_text` coverage **= 100%**
- fields populated that `expected.json` does not contain **= 0**
- truncation on the longest fixture **= 0**
- ~~type classification accuracy ≥ 95%~~ — superseded by G10 (row accuracy)
- ~~the active subset must score higher than the full 43 on the same fixtures~~ — superseded by G10 (there is no type list to subset)

Accuracy per logic question is reported, not gated.

## Stop if
- `docs/component-boundaries.md` is still `DRAFT`
- A threshold is missed three times. Record what the row confusion matrix and the per-question accuracy say — which rows and which questions go wrong is the useful output, not the failure itself
