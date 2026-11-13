# S01 — Domain model, capture tool, fixture corpus

**Owner:** both — the corpus ground truth is human (**G1**), the rest is agent
**Depends on:** S00 · **Blocks:** S02, S03, S04

This phase produces the artifact everything downstream is measured against. It is the most important phase in the project and the one most likely to be rushed.

## Read first
- `docs/02-promotion-taxonomy.html` — all 43 types, all fields. This is the schema
- `docs/decisions.md` — decisions 15, 16, 17, 26; and the component-boundary section
- `CLAUDE.md` rules 2, 3, 4

## Tasks — agent

### Domain model
- [ ] `ParsedPromotion` and `PromotionRecord` as separate types. **Never** name both `Promotion` (`CLAUDE.md` § Naming)
- [ ] Zod schemas: promotion level (`name`, `raw_text`, `terms_url`, `min_deposit`, `currency`, `new_customers_only`, `country_restrictions`, derived `verticals[]`) and component level (`type`, `vertical`, wagering fields, `expiry_days`, `max_win`, `game_contribution`, `eligible_games`, `eligible_sports`, `payout_form`, plus per-type fields)
- [ ] All 43 types across 6 verticals, plus `other` carrying the wording that failed to classify
- [ ] Validation that **rejects a number arriving as text**. A percentage that came in as a string must never reach the database
- [ ] Validation that rejects a field the schema does not know, rather than dropping it silently
- [ ] Active-subset resolution: given a product mix, return the allowed type set (26 sports-only, 27 casino-only, 38 both, 43 all)

### Capture tool
- [ ] `tools/capture` — dev-only. A bookmarklet plus a CLI that write `fixtures/<domain>-<YYYY-MM-DD>/page.html` and `meta.json` (url, captured-at, viewport, notes)
- [ ] Excluded from every production build. Add a test asserting nothing in `apps/*` imports it

### Eval harness
- [ ] `pnpm eval:corpus` — runs the parser over every fixture, compares to `expected.json`, prints field-level accuracy, type accuracy, a per-type confusion matrix, and a list of every field populated that `expected.json` does not contain
- [ ] Works against a stub parser returning nothing. **0% is a passing result for this phase** — what is being proved is that the harness measures, not that the parser is good
- [ ] Corpus tests must run offline. Add a test that fails if any fixture test opens a socket

### Boundary ruleset draft
- [ ] Draft `docs/component-boundaries.md` from the fixtures: where one component ends and the next begins. Start from the three settled cases in `docs/decisions.md`, then add every ambiguous case the corpus actually contains
- [ ] Leave it marked `DRAFT — awaiting ratification`. **Gate G2.** S03 does not start until a human ratifies it

## Tasks — human · gate G1
- [ ] Capture 12–15 pages: ≥5 operators, all 6 verticals, all 7 page patterns (static grid, tab filter, modal, side drawer, paginated, client-rendered, login-gated), ≥3 protected sites
- [ ] Write `expected.json` for each by hand
- [ ] Record, per fixture, the **human count** of promotions actually on the page. S07 measures acquisition completeness against this number
- [ ] Ratify `docs/component-boundaries.md`

## Tests owed
- **unit:** every one of the 43 types round-trips through its schema; each rejects a wrong-typed field; the active subset returns exactly 26 / 27 / 38 / 43
- **unit:** `verticals[]` is derived from components, never set directly
- **unit:** a promotion with no stated wagering has **no** `wagering_requirement` key at all — not `null`, not `0`
- **corpus:** every fixture has a schema-valid `expected.json`
- **unit:** capture tool is not reachable from `apps/*`; corpus tests make no network calls

## Acceptance
```
pnpm verify:s01
```
Passes when: all tests above pass, `pnpm eval:corpus` runs end to end and prints a scorecard, and every fixture directory contains `page.html`, `meta.json` and a schema-valid `expected.json`.

## Stop if
- There are no fixtures yet, or any fixture lacks `expected.json`. **Do not write fixture content yourself.** Write the blocked entry naming G1
- `docs/component-boundaries.md` is still `DRAFT` when S03 is about to start
