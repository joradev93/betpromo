# S03 — Parser and taxonomy

**Owner:** agent · **Depends on:** S01, S02 · **Blocks:** S03b, S04, S06, S09, S11

No UI in this phase. None. If promotions cannot be reliably extracted, nothing downstream matters.

**Changed under G10 (2026-11-14):** classification is by logic, not by type name. Each component
answers four questions with evidence; code computes the comparison row
(`docs/logic-taxonomy.md`). The tasks, tests and thresholds below are reworded to match; the
superseded wording is kept struck through where a threshold changed.

**Changed under G10 rule 2.4 (2026-11-15):** a list page only finds promotions. List pages and list
endpoints are read in a names-only list mode; logic, values and evidence are read and scored on
item pages (each promotion's own page) only.

**Split on 2026-11-27 (owner decision):** this phase is the parser as code — the tasks and the
tests owed below. The accuracy thresholds and the live acceptance run moved to
`docs/phases/S03b-parser-accuracy.md`, unchanged, so that the phases that need only the
`ParsedPromotion` contract are not held back while accuracy work goes on.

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
- [x] Content reduction: strip a page to meaningful content, target ~90% smaller. Measure and log the ratio
- [x] Active-vertical scoping: only the operator's verticals are considered (`multi` always). A casino-only operator's parser is never offered a sports vertical, and components outside the active verticals are dropped
- [x] Structured extraction: per component, the four logic answers (`attaches_to`, `earned_when`, `effect`, `reward_form`), each with an evidence phrase from the promotion's own text, or not stated; value fields from the shared catalogue. Populate **only** what the source explicitly states. Names, titles and category labels are never evidence
- [x] Field mapping path for endpoint sources: a declarative per-domain map from response fields to schema fields, plus validation
- [x] `raw_text` stored on every promotion — verbatim source wording, traceable to the sentence it came from
- [x] Rows are computed by code from the answers, never by the model. A component with an unstated answer is `unclassified`; all four stated with no matching rule is `no_matching_row`. Never forced into a near row (replaces the `other` type)
- [x] List mode: a list page or list endpoint returns only the names of the promotions it lists (`ListedPromotion`), never logic, values or terms; each name must be on the page
- [x] Chunking: a page with 20 promotions must not truncate mid-result. Chunk, then merge, then de-duplicate
- [x] Component boundaries applied exactly as ratified
- [x] Validation gate before anything is returned — nothing invalid ever reaches a caller. It checks every answer value, that every evidence phrase is in the promotion's `raw_text` outside its name lines, and every value field

## Tests owed
- **corpus:** the accuracy gates in `docs/phases/S03b-parser-accuracy.md`, via `pnpm eval:corpus`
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
Unit tests (parser, domain, eval) and corpus tests (content reduction keeps every expected
promotion). Offline, no model call. The accuracy gate is `pnpm verify:s03b`.

## Thresholds

Moved to `docs/phases/S03b-parser-accuracy.md` (2026-11-27), unchanged.
