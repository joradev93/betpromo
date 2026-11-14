# Logic Classification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 43 named promotion types with four logic answers per component, from which code computes the comparison row, and re-run S03 against that model.

**Architecture:** `packages/domain` gains the logic questions, the row table and `rowOf`; components lose `type` and carry `logic` answers with evidence plus one shared field catalogue. The ground truth is re-drafted in the new shape. The scorer matches components by row and gates on row accuracy; the parser's output envelope asks the four questions instead of a type. The old type catalogue is deleted once nothing uses it.

**Tech Stack:** TypeScript (strict, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), Zod 4, Vitest projects (unit, corpus), pnpm workspaces, `@anthropic-ai/sdk` (existing adapter).

**Spec:** `docs/superpowers/specs/2026-11-14-logic-classification-design.md` (approved 2026-11-14); cases in `docs/superpowers/specs/2026-11-14-logic-spike-cases.md`.

**Out of scope here:** the comparison table itself (spec §5.3) is built with the comparison screens; fetching item pages (spec §5.5) belongs to S07/S08. This plan delivers the data they need: the row per component and `needsItemPage`.

## Global Constraints

- The row is computed by code from the answers, never chosen by the model and never derived from title keywords (spec §2, §5.4).
- Each answer is one value from its closed list; an unstated answer is **absent** (no `null`, no `"not_stated"` stored — CLAUDE.md rule 2).
- Every stated answer carries `evidence`: an exact phrase that appears in the promotion's `raw_text` (whitespace-normalised).
- Answers are the plain meaning of stated words; a title counts when its words name the logic; a brand or catchy name does not (decision 4).
- `reward_form` replaces `payout_form`, `reward_form` (field), `bonus_form`, `refund_type`; `physical` → `prize` (spec §5.1).
- Rows, in this order, first match wins: the 21 rows of spec §5.2, then `unclassified` (some answer absent) or `no_matching_row` (all four answered).
- `needs_item_page` ⇔ row is `unclassified`.
- Gated thresholds after G10: row accuracy ≥ 95%, field accuracy ≥ 90%, invented = 0, raw_text = 100%, evidence traceability = 100%, truncation on `vbet.com-2026-11-13` = 0. Per-question accuracy reported, not gated (decision 6). No threshold is lowered (AGENTS.md rule 2).
- Budget: $3.59 left of $10 (`fixtures/parser-runs/spend.json`); ≈ 4 Sonnet sample runs + 1 Opus corpus run; stop and ask before more (decision 7). Report every run's cost.
- Ground-truth changes need the owner's approval as one batch (D8). Locked spec files change only after G10, owner reviews each (spec §7.6).
- Model ids only in `packages/domain/src/models.ts` (CLAUDE.md rule 9). Names: `ParsedPromotion`, never `Promotion`.
- Never commit without the owner's approval for that change (global rule). "Commit" steps below mean: stop, report, wait.

## Review Focus

1. Evidence copied from another promotion on the same list page passes a page-wide check but is wrong — evidence must be found in **that promotion's** `raw_text` (Task 3 test `rejects evidence that is only elsewhere on the page`).
2. Two components of one promotion with the same row (weekly + monthly leaderboard) — matching must pair them in order, not collapse them (Task 5 test `pairs same-row components in order`).
3. An endpoint item with a title only: every answer absent → `unclassified`, kept as a promotion, not dropped as a non-promotion (Task 6 test `keeps a title-only endpoint item as unclassified`).
4. An answer value with wrong case or an unknown value (`"Bet_Loses"`, `"loss"`) — the gate rejects with a message naming the allowed values, so the repair can fix it (Task 6 test `names the allowed values for an unknown answer`).
5. A component in a vertical outside the operator's products is dropped; `multi` is always kept (Task 6 test `drops components outside the active verticals, keeps multi`).

---

### Task 1: Gate G10 — ratification document

**Files:**
- Create: `docs/logic-taxonomy.md` (status `DRAFT`)
- Modify: `docs/HUMAN-GATES.md` (add G10), `docs/05-execution-plan.md` (S03 status `blocked` → `todo`; threshold rows), `docs/taxonomy-changes.md` (one entry)

**Interfaces:** Produces the ratified question values and rows that Task 2 encodes verbatim, and the ☑ threshold rows Task 5 reads.

- [ ] **Step 1:** Write `docs/logic-taxonomy.md`: the four questions and values (spec §5.1, verbatim), answer rules (decision 4, with the spec's examples), the row table (spec §5.2), `unclassified` / `no_matching_row`, and the shared field catalogue rule. One section per item with a `Ratified: ☐` line, like `docs/component-boundaries.md`.
- [ ] **Step 2:** `docs/HUMAN-GATES.md`: add `## G10` — logic taxonomy ratification; who: owner; what: tick every item in `docs/logic-taxonomy.md` and the new threshold rows.
- [ ] **Step 3:** `docs/05-execution-plan.md`: set S03 status to `todo`. In the threshold table, append "— superseded by G10" to the two S03 rows for type accuracy and the active-subset comparison (they stay ☑ as history), and add unticked rows exactly:
  `| S03 | row accuracy ≥ 95% | ☐ |` and `| S03 | evidence traceability = 100% | ☐ |`.
- [ ] **Step 4:** `docs/taxonomy-changes.md`: entry "2026-11-14 — logic classification (G10, pending): types replaced by logic answers and rows; see `docs/logic-taxonomy.md`."
- [ ] **Step 5:** Run `pnpm verify`. Expected: PASS (S00–S02; S03 is not `done`).
- [ ] **Step 6: STOP — human gate G10.** Report to the owner and wait until every item and both rows are ticked. Do not start Task 2 before.

### Task 2: Logic questions and row rules (domain)

**Files:**
- Create: `packages/domain/src/logic.ts`, `packages/domain/src/rows.ts`
- Test: `packages/domain/src/rows.unit.test.ts`, `packages/domain/src/logic.unit.test.ts`
- Modify: `packages/domain/src/index.ts`

**Interfaces:**
- Produces (logic.ts):
  ```ts
  export const LOGIC_QUESTIONS: { attaches_to: readonly [...]; earned_when: readonly [...]; effect: readonly [...]; reward_form: readonly [...] } // as const, values from spec §5.1
  export type LogicQuestion = keyof typeof LOGIC_QUESTIONS;
  export type LogicValue<Q extends LogicQuestion> = (typeof LOGIC_QUESTIONS)[Q][number];
  export interface Answer<Q extends LogicQuestion> { readonly value: LogicValue<Q>; readonly evidence: string }
  export type LogicAnswers = { readonly [Q in LogicQuestion]?: Answer<Q> };
  ```
- Produces (rows.ts):
  ```ts
  export type RowId = /* the 21 ids of spec §5.2 */ | 'unclassified' | 'no_matching_row';
  export interface RowRule { readonly id: Exclude<RowId, 'unclassified' | 'no_matching_row'>; readonly name: string;
    readonly when: { readonly [Q in LogicQuestion]?: readonly LogicValue<Q>[] }; readonly columns: readonly FieldName[] }
  export const ROWS: readonly RowRule[];          // spec §5.2 order
  export const ROW_NAMES: Readonly<Record<RowId, string>>;
  export function rowOf(logic: LogicAnswers): RowId;
  export function needsItemPage(row: RowId): boolean;
  ```

- [ ] **Step 1: Write the failing tests.**
  - `logic.unit.test.ts`: `reward_form values are cash, bonus, free_bet, free_spins, tickets, prize, points, mixed`; `attaches_to includes any_bet`.
  - `rows.unit.test.ts`:
    - `matches every spike case` — a table test over all 44 rows of `2026-11-14-logic-spike-cases.md` (copy answers and expected row into the test; spike `target`/`when`/`form` map to `attaches_to`/`earned_when`/`reward_form`; `Welcome Offer: 50 Free Spins` and both welcome bonuses expect `deposit_offer`; the five title-only cards expect `unclassified`).
    - `rows are tried in table order` — `{effect: better_odds, attaches_to: accumulator}` → `odds_boost`.
    - `all four answered and no rule matches gives no_matching_row` — `{attaches_to: single_bet, earned_when: bet_wins, effect: reward, reward_form: cash}` → `no_matching_row`.
    - `an empty answer set is unclassified`, and `needsItemPage` is true only for `unclassified`.
- [ ] **Step 2:** Run `pnpm exec vitest run --project unit packages/domain`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement `logic.ts` and `rows.ts`. `rowOf`: first rule whose every `when` entry contains the answer's value; else `no_matching_row` if all four questions are answered, else `unclassified`. Columns per row are the builder's choice (spec §8): value field names only (the reward form is an answer and is always shown, so it is not listed); Task 3 tests that each name is in the shared catalogue.
- [ ] **Step 4:** Run the same command. Expected: PASS. Run `pnpm typecheck && pnpm lint`. Expected: clean.
- [ ] **Step 5: Commit (owner approval).** `feat(domain): logic questions and comparison rows`.

### Task 3: Logic component and promotion schema (domain)

**Files:**
- Create: `packages/domain/src/logic-schema.ts`
- Modify: `packages/domain/src/fields.ts` (add `COMPONENT_FIELD_NAMES`), `packages/domain/src/index.ts`
- Test: `packages/domain/src/logic-schema.unit.test.ts`

**Interfaces:**
- Consumes: `LOGIC_QUESTIONS`, `LogicAnswers` (Task 2); `FIELD_KIND`, `fieldSchema`, `VERTICALS`, the existing level/choice-group/date checks in `schema.ts` (reuse, do not copy).
- Produces:
  ```ts
  export const COMPONENT_FIELD_NAMES: readonly FieldName[]; // every FIELD_KIND key except payout_form, reward_form, bonus_form, refund_type, unclassified_wording
  export type ComponentFieldName = (typeof COMPONENT_FIELD_NAMES)[number];
  export type LogicLevel = { readonly condition: string } & { readonly [F in Exclude<ComponentFieldName, 'choice_group'>]?: FieldValue<(typeof FIELD_KIND)[F]> };
  export type LogicComponent = { readonly vertical: Vertical; readonly logic: LogicAnswers; readonly levels?: readonly LogicLevel[] } & { readonly [F in ComponentFieldName]?: FieldValue<(typeof FIELD_KIND)[F]> };
  export type LogicPromotion = /* ParsedPromotion's promotion-level fields */ & { readonly components: readonly LogicComponent[]; readonly verticals: readonly Vertical[] };
  export function parseLogicPromotion(input: unknown): LogicPromotion; // throws ZodError
  export const logicPromotionInputSchema: z.ZodType;
  ```
  These names are temporary; Task 7 renames them to `Component`, `ParsedPromotion`, `parsePromotion`.

- [ ] **Step 1: Write the failing tests** (`logic-schema.unit.test.ts`):
  - `accepts a component with answers, evidence and shared fields` — `{vertical: 'sports', logic: {attaches_to: {value: 'accumulator', evidence: 'multiple bets'}}, boost_ladder: [...], min_legs: 3}` inside a promotion whose `raw_text` contains "multiple bets".
  - `accepts a component with no answers` — `logic: {}`.
  - `rejects an unknown answer value` and `rejects a stated answer without evidence`.
  - `rejects evidence that is only elsewhere on the page` — evidence not in this promotion's `raw_text` → issue at `components.0.logic.effect.evidence`.
  - `matches evidence across line breaks and repeated spaces`.
  - `rejects the retired reward-form fields` — `payout_form: 'cash'` on a component → unknown key error.
  - `any field of the shared catalogue is allowed on any component` — e.g. `boost_ladder` with `logic.effect = reward`.
  - `allows every vertical, including multi` (the vertical locks are gone).
  - `every row column is a component field` — each `ROWS[i].columns` entry is in `COMPONENT_FIELD_NAMES`.
  - Existing behaviour kept: levels (≥ 2, same fields, not also on the component), choice groups (A, B… each used twice), `ends_on` not before `starts_on` — one test each, reusing the cases from `component.unit.test.ts` / `promotion.unit.test.ts` adapted to the new shape.
- [ ] **Step 2:** Run `pnpm exec vitest run --project unit packages/domain`. Expected: FAIL.
- [ ] **Step 3:** Implement `logic-schema.ts`: a strict component object (`vertical`, `logic`, `levels`, every `COMPONENT_FIELD_NAMES` field `exactOptional`); the answer schema per question is `z.strictObject({value: z.enum(values), evidence: trimmed non-empty text})`; evidence traceability as a promotion-level `superRefine` (normalise whitespace in both, substring). Export the existing checks from `schema.ts` instead of duplicating them.
- [ ] **Step 4:** Run the domain unit tests, `pnpm typecheck`, `pnpm lint`. Expected: PASS / clean.
- [ ] **Step 5: Commit (owner approval).** `feat(domain): logic component schema with evidence`.

### Task 4: Ground truth re-draft

**Files:**
- Modify: all 31 `fixtures/*/expected.json`, `fixtures/PROVENANCE.md`
- Modify: `scripts/eval/fixtures.ts` (expected parsed with `parseLogicPromotion`), `scripts/eval/fixtures.unit.test.ts`, any S01 corpus check that reads `type` (find with `grep -rn "\.type\b\|unclassified_wording" scripts tests tools`)
- Create: `scripts/fixtures/to-logic.ts` (one-off converter; deleted in Step 7)

**Interfaces:**
- Consumes: `parseLogicPromotion`, `rowOf` (Tasks 2–3).
- Produces: every `expected.json` valid under `parseLogicPromotion`; Task 5 scores against it.

- [ ] **Step 1: Write the failing test** in `scripts/eval/fixtures.unit.test.ts`: `every fixture's expected.json parses as a logic promotion` (loads all fixtures; zero problems).
- [ ] **Step 2:** Run `pnpm exec vitest run --project unit scripts/eval/fixtures.unit.test.ts`. Expected: FAIL (old shape).
- [ ] **Step 3:** Converter `scripts/fixtures/to-logic.ts`: for each component drop `type` and `unclassified_wording`; move `payout_form`/`reward_form`/`bonus_form`/`refund_type` into `logic.reward_form` with `evidence: ""` placeholder (`physical` → `prize`); add `logic: {}` otherwise; write `fixtures/<id>/logic-draft.json` beside each fixture listing the old type and old fields per component for the drafter.
- [ ] **Step 4:** Re-draft every component (decisions 4, 5): fill each answer the `raw_text` states, with the exact evidence phrase; leave the rest absent; add value fields the page states that had no home under the types (e.g. Stake "10% uplift", vbet levels); split or merge components only where the rows require it (one logic per component). Seed from the 44 spike cases. Title-only list cards keep only what the title states (they end `unclassified`).
- [ ] **Step 5:** Run the Step 1 test, `pnpm test:corpus`, and a one-off row census (`node -e` over the fixtures: count of components per `rowOf`). Expected: tests PASS; census printed for the PROVENANCE log.
- [ ] **Step 6:** `fixtures/PROVENANCE.md`: section "Logic re-draft (2026-11-14, AI-drafted, pending owner approval)": the rules applied, the census, every component split or merge with its reason, every added field with its quoted sentence.
- [ ] **Step 7:** Delete the converter and the `logic-draft.json` files. Run `pnpm verify`. Expected: PASS (S00–S02).
- [ ] **Step 8: STOP — owner approves the ground-truth batch (D8).** Then commit (owner approval): `fixtures: re-draft ground truth as logic answers`.

### Task 5: Scorer, thresholds and scorecard

**Files:**
- Modify: `scripts/eval/score.ts`, `scripts/eval/score.unit.test.ts`, `scripts/eval/thresholds.ts`, `scripts/eval/thresholds.unit.test.ts` (if present; else the test that ties thresholds to docs/05), `scripts/eval/report.ts`, `scripts/eval/cli.ts`
- Delete: `scripts/eval/subset.ts` and its use in `cli.ts` (`--subset`); retired with the subset row
- Move: `fixtures/parser-runs/acceptance/full/*.json` → `fixtures/parser-runs/archive/opus-5-5-types/` (+ a README like the Sonnet archive's)

**Interfaces:**
- Consumes: `LogicPromotion`, `rowOf`, `LOGIC_QUESTIONS` (Tasks 2–3), `reduceHtml`/`normaliseSpace` from `@betpromo/parser`.
- Produces:
  ```ts
  export interface FixtureScore { fieldsExpected; fieldsCorrect; componentsExpected; rowsCorrect;
    answersExpected: Record<LogicQuestion, number>; answersCorrect: Record<LogicQuestion, number>;
    evidenceTotal; evidenceTraced; promotionsExpected; promotionsMatched; rawTextPresent;
    promotionsMissing; promotionsExtra; confusion: Confusion /* expected row → actual row */; invented: string[]; outputsInvalid: string[] }
  export function scoreParserOutput(expected: readonly LogicPromotion[], actual: unknown, fixtureId: string, pageText: string): FixtureScore;
  export const THRESHOLDS: { row: 0.95; field: 0.9; rawText: 1; evidence: 1; invented: 0; truncation: 0 };
  ```

- [ ] **Step 1: Write the failing tests** (`score.unit.test.ts`):
  - `matches components by row, not position` — expected `[ranked_competition, instant_random_reward]`, actual in reverse order → 2/2 rows correct.
  - `pairs same-row components in order` — two `ranked_competition` components, fields compared pairwise in order.
  - `a component with the wrong row is unmatched` — its expected fields count as missing, its actual fields and answers as invented; the confusion matrix records expected row → actual row.
  - `scores each question separately` — one wrong `reward_form` lowers only `reward_form` accuracy.
  - `an answer the parser states that the ground truth leaves absent is invented`.
  - `counts evidence found on the page` — `evidenceTraced / evidenceTotal`.
  - Keep: D11 one-vs-one position match of promotions and the name as a scored field.
  - Thresholds test: `THRESHOLDS equal the ratified S03 rows of docs/05` (now: row, field, rawText, evidence, invented, truncation).
- [ ] **Step 2:** Run `pnpm exec vitest run --project unit scripts/eval`. Expected: FAIL.
- [ ] **Step 3:** Implement. Matching inside a matched promotion: group expected and actual components by `rowOf`; within a row pair in order; leftovers are unmatched (pair leftovers by order only to fill the confusion matrix). `ratifiedS03Thresholds` patterns: `/row accuracy/`, `/field-level accuracy/`, `/raw_text\` coverage/`, `/evidence traceability/`, `/does not state/`, `/truncation/`. `checkThresholds` reports misses by these names. Scorecard (`report.ts`) prints row accuracy, per-question accuracy, evidence, and the row confusion matrix instead of types. `cli.ts` passes `normaliseSpace(reduceHtml(html))` (pages) or the mapped endpoint text as `pageText`.
- [ ] **Step 4:** Move the old recordings. Run the unit tests and `pnpm eval:corpus`. Expected: tests PASS; scorecard runs with every page recording `missing` (stub scores).
- [ ] **Step 5: Commit (owner approval).** `eval: score by row and logic answers`.

### Task 6: Parser — logic envelope, gate, instructions

**Files:**
- Modify: `packages/parser/src/output-schema.ts`, `gate.ts`, `instructions.ts`, `rules.ts`, `endpoint.ts`, `extract.ts`, `index.ts` and their unit tests; `scripts/eval/live.ts`, `scripts/eval/live-cli.ts` (drop `--kind`; scope by verticals of all products), `scripts/eval/recording.ts` if it names `runKind` values
- Delete: `packages/parser/src/descriptions.ts`

**Interfaces:**
- Consumes: `LOGIC_QUESTIONS`, `parseLogicPromotion`, `COMPONENT_FIELD_NAMES`, `VERTICALS`, `PRODUCTS`.
- Produces:
  ```ts
  export function activeVerticals(products: readonly Product[]): ReadonlySet<Vertical>; // in packages/domain/src/catalogue.ts; always includes 'multi'; sports_betting → sports, virtuals
  export function outputJsonSchema(verticals: ReadonlySet<Vertical>): Record<string, unknown>;
  export function buildInstructions(verticals: ReadonlySet<Vertical>): string;
  export function instructionsHash(verticals: ReadonlySet<Vertical>): string;
  export function gate(items: readonly unknown[], ctx: { verticals: ReadonlySet<Vertical>; text: string }): GateResult; // salvage(...) same ctx
  ```
  Envelope component: `{ vertical: enum, attaches_to: {value: enum ∪ {"not_stated"}, evidence: string}, earned_when: {...}, effect: {...}, reward_form: {...}, fields: string }` — every property required (structured outputs allow 24 optional parameters); `"not_stated"` and its evidence are dropped by `toDomainInput`.

- [ ] **Step 1: Write the failing tests.**
  - `output-schema.unit.test.ts`: no optional parameter anywhere; component properties are exactly `vertical, attaches_to, earned_when, effect, reward_form, fields`; each answer's `value` enum is the question's values plus `not_stated`; vertical enum is the active verticals.
  - `gate.unit.test.ts`: `drops not_stated answers`; `names the allowed values for an unknown answer`; `rejects evidence not in the promotion's raw_text`; `drops components outside the active verticals, keeps multi`; `salvage removes a bad answer but keeps the component`; existing raw_text-order and misplaced-field tests kept, adapted.
  - `instructions.unit.test.ts`: `lists every question and value`; `states the plain-meaning rule and that a title counts when its words name the logic`; `never mentions a row id or a retired type name` (check against `ROWS` ids and the old 43 names, kept as a test-local list).
  - `endpoint.unit.test.ts`: `keeps a title-only endpoint item as unclassified` (all answers `not_stated` → kept, row `unclassified`).
- [ ] **Step 2:** Run `pnpm exec vitest run --project unit packages/parser packages/domain`. Expected: FAIL.
- [ ] **Step 3:** Implement. `rules.ts`: remove the type-choice rules and boundary examples' `type` keys (rewrite the three ratified boundary examples as answers + fields); add the answer rules (decision 4) with invented examples only (no corpus titles); keep name, raw_text, never-infer, levels, choice_group, duration/expiry, vertical, period and currency rules. `instructions.ts`: a "Questions" section generated from `LOGIC_QUESTIONS` with one-line meanings, the shared field list with kinds, the Output section for the new envelope. `activeVerticals` replaces `activeTypes`/`parserTypes` everywhere.
- [ ] **Step 4:** Run the parser and domain unit tests, `pnpm typecheck`, `pnpm lint`. Expected: PASS / clean.
- [ ] **Step 5: Commit (owner approval).** `parser: ask logic questions instead of types`.

### Task 7: Remove the type catalogue

**Files:**
- Modify: `packages/domain/src/catalogue.ts` (delete `TYPE_GROUPS`, `PROMOTION_TYPES`, `OTHER_TYPE`, `activeTypes`, the type unions), `fields.ts` (delete `TYPE_FIELD_NAMES`, `TYPE_FIELDS`, `COMMON_COMPONENT_FIELD*` if unused), `schema.ts` (delete the typed component union and `ALLOWED_VERTICALS`; keep shared checks), `index.ts`; delete or rewrite `catalogue.unit.test.ts`, `component.unit.test.ts`, `promotion.unit.test.ts`
- Rename everywhere: `LogicComponent` → `Component`, `LogicPromotion` → `ParsedPromotion`, `parseLogicPromotion` → `parsePromotion`, `logicPromotionInputSchema` → `parsedPromotionInputSchema`; merge `logic-schema.ts` into `schema.ts`

**Interfaces:** Produces the final names; `PromotionRecord` (`record.ts`) wraps the new `ParsedPromotion`.

- [ ] **Step 1:** Add a guard test `tests/guards/no-type-catalogue.unit.test.ts`: no source file under `packages/` or `scripts/` contains `TYPE_GROUPS`, `PROMOTION_TYPES`, `activeTypes`, `TYPE_FIELD_NAMES` or `parseLogicPromotion`. Run it. Expected: FAIL.
- [ ] **Step 2:** Delete and rename as listed.
- [ ] **Step 3:** Run `pnpm verify`. Expected: PASS (S00–S02), guard test PASS.
- [ ] **Step 4: Commit (owner approval).** `domain: remove the 43-type catalogue`.

### Task 8: Development runs (live, budgeted)

**Files:** Modify only `packages/parser/src/rules.ts`, `instructions.ts`, `gate.ts` and their tests, as findings require.

- [ ] **Step 1:** Run `pnpm parse:sample --model sonnet` (≈ $0.45). Report the cost and the phase total. Then `pnpm eval:corpus --set sample`.
- [ ] **Step 2:** For each disagreement, decide: parser habit (fix with a failing unit test first, then the rule or gate change), or ground-truth candidate (collect for one correction batch, D8 — never edit `expected.json` without approval).
- [ ] **Step 3:** Repeat Steps 1–2 at most three more times (four runs in total, ≈ $1.80). Stop early when the sample meets every threshold. Never start a run that would take the phase total above $10 minus $1.50 (kept for the acceptance run); ask the owner instead.
- [ ] **Step 4:** Ledger each run (scores, cost, rulings). Commit rule changes (owner approval): `parser: tune logic rules after sample run N`.

### Task 9: Acceptance

**Files:**
- Modify: `packages/domain/src/models.ts` (`PARSER_MODEL = MODELS.opus`) and `models.unit.test.ts`; `scripts/verify/steps.ts` (S03 steps) and `scripts/verify/verify.unit.test.ts`; `docs/05-execution-plan.md` (S03 status); `PROGRESS.md`

- [ ] **Step 1: Write the failing test** in `verify.unit.test.ts`: `S03 runs the live corpus parse only when requested, then the gate, unit and corpus tests` — steps: `liveOnly` `pnpm parse:corpus`; `pnpm eval:gate`; `vitest unit packages/parser packages/domain scripts/eval`; `pnpm test:corpus`. Run. Expected: FAIL.
- [ ] **Step 2:** Add the S03 steps; set `PARSER_MODEL` to Opus (update its unit test first). Run unit tests. Expected: PASS.
- [ ] **Step 3:** Run `pnpm verify:s03` (Opus corpus batch, ≈ $1.40). Report the cost. Expected: `eval:gate` PASS. A miss counts as a strike (three → stop, PROGRESS `blocked`, confusion matrix recorded).
- [ ] **Step 4:** On PASS: S03 status `done`; PROGRESS entry (scores, cost, model, runs); `pnpm verify` PASS (S00–S03). Fresh whole-change review (most capable model). Commit (owner approval).

### Task 10: Specification updates (locked files, after G10)

**Files:** `docs/decisions.md` (decision 15 superseded; new decision text), `docs/02-promotion-taxonomy.html` (rewritten around questions and rows; the 43-type tables moved to an appendix "retired 2026-11-14"), `docs/promotion-identity.md` (tier 2 and component identity use row id + vertical), `docs/phases/S03-parser.md` (tasks reworded for logic answers), `docs/phases/S04-identity.md` (key change), `docs/component-boundaries.md` (examples restated as answers).

- [ ] **Step 1:** Make the edits; each file states "changed under G10 (2026-11-14)".
- [ ] **Step 2:** Run `pnpm verify` and `pnpm format:check`. Expected: PASS.
- [ ] **Step 3: STOP — owner reviews every changed spec file**, then commit (owner approval): `docs: specification moved to logic classification`.
