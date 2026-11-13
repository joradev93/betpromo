# G2 Component Boundaries — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the owner's G2 answers: ratify `docs/component-boundaries.md`, add the four
approved taxonomy changes to the domain model, and bring the fixture corpus in line.

**Architecture:** Field changes live in `packages/domain` (`fields.ts` for plain fields,
`schema.ts` for the two structured rules: per-type `levels` and promotion-level checks). The
scorer already compares any key deeply, so the eval needs tests, not new logic. Fixtures change
only where the new rules apply; every change is logged in `fixtures/PROVENANCE.md`.

**Tech Stack:** TypeScript (strict), Zod 4 (`z.strictObject`, `.exactOptional()`, `superRefine`),
Vitest 3 projects.

**Spec:** the owner's G2 answers, 2026-11-13 (recorded below; Task 5 copies them into
`docs/component-boundaries.md`).

| Item | Answer |
|---|---|
| §1.1–1.3 | Confirmed as written. |
| §2.1, 2.2, 2.4, 2.5, 2.7 | Accepted as proposed rules. |
| §2.6 | Accepted. Missions and free tries that only earn draw entries are conditions of the draw, not components. |
| §2.3, §3.1 | New common component field `levels` for tiers inside one component; new common component field `choice_group` for "one of" between components. |
| §3.2 | `duration_days` becomes a common component field, with rules separating it from `expiry_days`. |
| §3.3 | Vertical comes from the promotion wording and what the page itself shows (section heading, tab, URL path). Never from knowledge about the operator. No signal → `multi`. The signal is kept in `raw_text`. |
| D | Promotion-level `starts_on` and `ends_on` (kind `date`). Year missing → fill it only when the page proves it (rule A2); otherwise omit. |

## Global Constraints

- CLAUDE.md rule 2: populate only what the source states; omit unknown fields; no `null`, no `0` filler.
- CLAUDE.md rule 3: `raw_text` on every parsed promotion.
- One kind per field name, defined once in `FIELD_KIND` (`packages/domain/src/fields.ts`).
- Owner-approved taxonomy changes are recorded in `docs/taxonomy-changes.md`; `docs/02-promotion-taxonomy.html` is not edited (AGENTS.md rule 8).
- No commit and no push: every change stays in the working tree for the owner's review.
- `pnpm verify` must pass at the end.

## Field rules (exact)

**`duration_days`** (count, common). Days the offer or its reward runs, counted from the start
of the promotion. Phrases: "for N days", "N spins a day for N days", "during the N days of the
promotion", "N-day tournament".

**`expiry_days`** (count, common, unchanged). Days a reward stays usable, counted from when it
is credited; includes a deadline to complete wagering. Phrases: "valid for N days", "expires
after N days", "must be used / wagered within N days".

Neither field: payout or crediting delays ("credited within 24 hours", "paid within 3 working
days"), windows that are not whole days ("within one hour"), calendar dates. Hours become days
only when divisible by 24. Unclear which field → leave both out.

**`choice_group`** (text, common). Components the customer chooses between carry the same
label. Labels are canonical: `"A"`, `"B"`, … in order of first appearance in `components`.
Each label is used by at least two components. A component that comes with every choice has
no label.

**`levels`** (common, structure depends on the type). Several levels of one reward inside one
component, in page order. Each level is a strict object: `condition` (text, required) plus
fields of that component's type (its own fields and the common fields, except `levels` and
`choice_group`), at least one of them. At least two levels. A field that appears inside a level
must not also appear on the component itself. Not allowed on `other`.

**`starts_on` / `ends_on`** (date, promotion level). Date only; time and timezone stay in
`raw_text`. "until further notice" → no `ends_on`. Dates of events inside the promotion (draws,
tournament days) are not these fields. `starts_on` must not be after `ends_on`.

**Missing year (A2).** Fill the year only if (1) a stated weekday matches the day and month in
exactly one year among capture year − 1, capture year, capture year + 1; or (2) the same
promotion states that date with a year elsewhere on the page. Otherwise omit the field.

**Vertical (§3.3).** Signals on the page count: the promotion wording, its heading, the page
section or tab, the URL path. Knowledge about the operator does not count. No signal → `multi`.

## Review Focus

1. `levels` with a field that belongs to another type (`{condition, boost_percent}` on `cashback`) → rejected.
2. `levels` given only one level, or a level with only `condition` → rejected.
3. The same field both on the component and in a level → rejected (two values for one field).
4. `choice_group` labels that are not canonical (`"B"` before `"A"`, `"X"`) or used once → rejected at promotion level, with a message naming the label.
5. `ends_on` earlier than `starts_on` → rejected; equal dates → accepted (one-day promotion).

---

### Task 1: Common `duration_days` and `choice_group`

**Files:**
- Modify: `packages/domain/src/fields.ts` (FIELD_KIND common section; COMMON_COMPONENT_FIELD_NAMES; header comment)
- Test: `packages/domain/src/component.unit.test.ts`

**Interfaces:**
- Produces: `FIELD_KIND.choice_group = 'text'`; `COMMON_COMPONENT_FIELD_NAMES` gains `'duration_days'` and `'choice_group'` (append, in that order). `duration_days` stays in the seven type rows (taxonomy) — the shared kind is already `count`.

- [ ] **Step 1: Failing tests.** Extend `'lists the taxonomy common component fields plus …'` expected list with `'duration_days'` and `'choice_group'` (rename the test to "…plus the owner-approved additions"). Add `it('accepts duration_days and choice_group on every type')`: for each type, `{ type, vertical, duration_days: 5, choice_group: 'A' }` parses; `duration_days: 1.5` and `choice_group: ''` are rejected.
- [ ] **Step 2: Run** `pnpm vitest run --project unit packages/domain` → FAIL (list mismatch, unknown key).
- [ ] **Step 3: Implement** in `fields.ts`. Move `duration_days` from the count section to the common section and add `choice_group: 'text'` there.
- [ ] **Step 4: Run** the same command → PASS.

### Task 2: `levels` on components

**Files:**
- Modify: `packages/domain/src/schema.ts` (`strictComponent`, `TypedComponent`, new `Level<T>`)
- Modify: `packages/domain/src/index.ts` (export type `Level`)
- Test: `packages/domain/src/component.unit.test.ts`

**Interfaces:**
- Consumes: `COMMON_COMPONENT_FIELD_NAMES` incl. `choice_group` (Task 1).
- Produces: `export type Level<T extends PromotionType> = { readonly condition: string } & { readonly [F in Exclude<FieldsOf<T>, 'choice_group'>]?: FieldValue<(typeof FIELD_KIND)[F]> }`; `TypedComponent<T>` gains `readonly levels?: readonly Level<T>[]`.

- [ ] **Step 1: Failing tests** in a new `describe('levels')`:
  - accepts `{ type: 'free_spins', vertical: 'casino', levels: [{ condition: 'Deposit £20', spins_count: 20 }, { condition: 'Deposit £50', spins_count: 60 }] }` and round-trips it;
  - accepts `{ type: 'cashback', vertical: 'sports', levels: [{ condition: 'Level 1', cashback_percent: 2 }, { condition: 'Level 5', cashback_percent: 10 }] }`;
  - rejects one level only; rejects a level with only `condition`; rejects a level without `condition`;
  - rejects a level field from another type (`boost_percent` on `cashback`); rejects `choice_group` or `levels` inside a level;
  - rejects `spins_count` both on the component and in a level;
  - rejects `levels` on `other`;
  - `it.each(PROMOTION_TYPES)('%s accepts levels built from its own fields')`: two levels, each `{ condition, <first type field>: SAMPLE[kind] }`.
- [ ] **Step 2: Run** `pnpm vitest run --project unit packages/domain` → FAIL.
- [ ] **Step 3: Implement.** In `strictComponent(type)`: build `levelSchema = z.strictObject({ condition: fieldSchema('text'), ...<same field schemas as the component minus choice_group> }).refine(has a key other than condition)`; add `levels: z.array(levelSchema).min(2).exactOptional()` to the shape; wrap the object in `.superRefine` that adds an issue at `['levels', i, field]` when `field` is also set on the component. Keep `z.discriminatedUnion` working: it needs the strict object as the union member, so apply the cross-field check on the union result (`componentSchema = z.discriminatedUnion(...).superRefine(...)`) rather than on each member.
- [ ] **Step 4: Run** → PASS. Also `pnpm typecheck`.

### Task 3: Promotion dates and `choice_group` rules

**Files:**
- Modify: `packages/domain/src/schema.ts` (`parsedPromotionInputSchema`)
- Test: `packages/domain/src/promotion.unit.test.ts`

**Interfaces:**
- Produces: optional promotion fields `starts_on`, `ends_on` (`fieldSchema('date')`); `ParsedPromotion` type picks them up through `z.infer`.

- [ ] **Step 1: Failing tests** in `describe('promotion dates')` and `describe('choice_group')`:
  - accepts `starts_on: '2026-11-02', ends_on: '2027-01-30'`; accepts equal dates; accepts `starts_on` alone;
  - rejects `ends_on: '2026-11-01'` with `starts_on: '2026-11-02'`; rejects `starts_on: '2026-02-30'`;
  - accepts components labelled `A, A` and `A, A, (none), B, B`;
  - rejects `B, B` (first label must be `A`); rejects `A, A, C, C`; rejects a single `A`; rejects `'x'`;
  - the error for a bad label names the label (`expect(z.prettifyError(err)).toContain('"B"')`).
- [ ] **Step 2: Run** `pnpm vitest run --project unit packages/domain` → FAIL.
- [ ] **Step 3: Implement.** Add both fields with `.exactOptional()`; add `.superRefine` on the promotion object: date order (string compare is correct for `YYYY-MM-DD`); collect labels in component order, expect the n-th distinct label to equal `String.fromCharCode(65 + n)`, and every label count ≥ 2.
- [ ] **Step 4: Run** → PASS; `pnpm typecheck`.

### Task 4: Scorecard covers the new fields

**Files:**
- Test: `scripts/eval/score.unit.test.ts`
- Modify (only if a test fails): `scripts/eval/score.ts`

- [ ] **Step 1: Tests** (`describe('G2 fields')`):
  - `starts_on`/`ends_on` count as promotion fields: identical → correct; missing in actual → not correct; present only in actual → listed in `invented`;
  - `levels` identical → 1 correct field; one level value different → 0 correct;
  - `choice_group` and `duration_days` score like any other component field.
- [ ] **Step 2: Run** `pnpm vitest run --project unit scripts/eval`. Expected: PASS without changing `score.ts` (deep compare already covers them). If not, fix `sameValue` minimally and re-run.

### Task 5: Docs — ratify G2, record taxonomy changes

**Files:**
- Modify: `docs/component-boundaries.md`, `docs/taxonomy-changes.md`, `docs/HUMAN-GATES.md` (G2 status), `fixtures/PROVENANCE.md` (drafting rules), `PROGRESS.md`

- [ ] `component-boundaries.md`: header "RATIFIED by the project owner, 2026-11-13 (gate G2)"; §1 marked confirmed; §2 cases become rules (2.3 resolved with `choice_group`, 2.6 with the condition rule, 2.7 points to `levels`); §3 becomes "Decisions" with the exact Field rules above; add the A2 year rule and the §3.3 vertical rule.
- [ ] `taxonomy-changes.md`: four dated entries (`levels`, `choice_group`, `duration_days` common, `starts_on`/`ends_on`), same table format as the `min_stake` entry, each with "Why" and "Where in code".
- [ ] `HUMAN-GATES.md` G2: status line "Ratified 2026-11-13 by the owner; proposals were AI-drafted."
- [ ] `PROVENANCE.md` "Drafting rules applied": add the duration/expiry, dates (A2), vertical, `levels` and `choice_group` rules.
- [ ] `PROGRESS.md`: entry "G2 ratified" with what changed.
- [ ] Run `pnpm format:check` → PASS.

### Task 6: Fixtures follow the ratified rules

**Files:**
- Modify: `fixtures/*/expected.json` (only those listed below), `fixtures/PROVENANCE.md` (drafting log)

For each fixture: read `reading.md` (`pnpm capture read <id>` if missing), apply the Field rules,
change only what a rule requires, log each change in one line in the drafting log.

- [ ] **choice_group:** `meccabingo.com-2026-11-13-4` → `welcome_bonus` and `free_spins` get `"choice_group": "A"`; club voucher stays unlabelled.
- [ ] **levels:** `totogaming.am-2026-11-13-3` (cashback 2–10%: add `levels` only if the page states a condition per percent); `vbet.com-2026-11-13-3` (free bet 50/75/100%: `acca_insurance` has no percent field, so `levels` cannot hold it — leave as is and add the gap to "Taxonomy gaps"); search all `raw_text` for "or £", "or €", "level", "tier", "%-" to find other tier wording.
- [ ] **duration_days:** check the daily-rate candidates `meccabingo.com-2026-11-13`, `-3`; `promos.www.adjarabet.am-2026-11-13-2`; `stake.com-2026-11-13`, `-5`; `totogaming.am-2026-11-13`; `vbet.com-2026-11-13`, `-4`, `-5`.
- [ ] **dates:** add `starts_on`/`ends_on` where the page states them; apply A2 to dates without a year (e.g. Mecca "Tuesday 21st July" → 2026 only if the weekday check holds).
- [ ] **vertical:** re-check every `multi` component (`adjarabet.am-2026-11-13`, `meccabingo.com-2026-11-13-4`, `stake.com-2026-11-13`, `-5`, `totogaming.am-2026-11-13`, `vbet.com-2026-11-13`) against the §3.3 page signals.
- [ ] Run `pnpm test:corpus` → PASS (every `expected.json` validates against the new schema).

### Task 7: Verify and review

- [ ] Run `pnpm verify` → every `done` phase PASS.
- [ ] Fresh reviewer (most capable model) reads this plan and the working-tree diff; fix confirmed findings with TDD; re-run `pnpm verify`.
- [ ] Report to the owner; no commit, no push.
