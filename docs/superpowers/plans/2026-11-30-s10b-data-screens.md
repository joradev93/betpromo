# S10b — Data screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the dashboard, competitor detail, comparison and compliance screens, each in four states, with the tables, change log and coverage logic they read.

**Architecture:** One migration adds `workspace`, `own_promotions`, `promotion_changes` and `compliance_results`. The night run writes the change log and per-vertical counts. A new pure package `packages/compare` computes coverage and gaps. Next.js server components read Postgres through `apps/web/src/data/`; the only write from a screen is confirm/reject of a provisional match.

**Tech Stack:** TypeScript, pnpm workspaces, Postgres (`pg`), Next.js 16 server components and server actions, Tailwind + shadcn/ui (S10a), Vitest (unit, integration), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-11-30-s10b-data-screens-design.md` (owner-approved 2026-11-30). Phase file: `docs/phases/S10b-data-screens.md`. Screen copy: spec `docs/01-v1-specification.html` stages 09–12, `docs/design-brief.md` §7a and §8 screens 11–14.

## Global Constraints

- **No commits, no pushes** (owner's global rule). Every task ends with the work left in the working tree; the owner reviews it in his IDE. There are no commit steps in this plan.
- Test layers by file suffix: `*.unit.test.ts(x)` (no DB, no network), `*.integration.test.ts` (real Postgres), e2e in `e2e/` (Playwright). TDD: the failing test first.
- CLAUDE.md rule 6: a value that depends on history that does not exist is an em-dash via `HistoricValue`, never `0`. The lint rule `betpromo/no-zero-fallback` must stay green.
- CLAUDE.md rule 7: a rule not checked is shown via `NotAssessedRow`, never a tick and never omitted.
- Each §7a convention has exactly one implementation: use the S10a primitives in `apps/web/src/components/honesty/`; the guard `tests/guards/ui-honesty.unit.test.ts` fails on a second one.
- Competitor promotions never get a compliance result, flag or not-assessed row (decision "Compliance scope", 2026-11-27).
- Vertical colour is never the only carrier of meaning: every vertical badge has its text label (`VerticalBadge`).
- No shadows, no backdrop-blur, radii ≤ 8px, no pill buttons, colours only from tokens (S10a design audit guard).
- Skeletons on page load, never a spinner (`tests/guards/ui-spinner.unit.test.ts`).
- Naming: `ParsedPromotion` for parsed objects, `PromotionRecord` for stored rows; never `Promotion`.
- The competitor limit (default 3) and the stale threshold are configuration, not literals in screen code.
- Nothing fabricated in the app: seed data exists only in `e2e/s10b/`.
- Text in the repo (code, comments, docs) is in English.

## Review Focus

1. **A competitor whose latest scan is incomplete after earlier complete ones.** Status reads `Stale`; presence and "has history" still come from complete scans only. Test in Task 5.
2. **A record with `status: 'pending_removal'` or no parsed `promotion` (list-only).** Coverage counts only `active` records with a parsed promotion; the competitor detail lists pending-removal rows labelled "Not seen in the last scan" and list-only rows labelled "Own page not read yet", with no fields. Tests in Tasks 3 and 8.
3. **A workspace with no licence jurisdictions.** The compliance screen shows one `NotAssessedRow` "No licence jurisdictions set", never an empty page that reads as "all clear". Test in Task 10.
4. **An unknown or differently-cased domain in `/competitors/[domain]`.** Lower-cased before lookup; unknown → `notFound()`, not a crash. Test in Task 8 (e2e in Task 11).
5. **A `changed` diff for a promotion that is later removed from the state.** The activity panel still names it, from the name stored with the change at write time. Test in Task 2.

---

## File structure

| Path | Responsibility |
|---|---|
| `db/migrations/0005_data_screens.sql` | The four new tables |
| `db/e2e.ts` + script `db:e2e` | Create (if missing) and migrate the `betpromo_e2e` database |
| `apps/worker/src/change-log.ts` | Pure: baseline test, rows to store, per-vertical counts |
| `apps/worker/src/night.ts` | Writes the change log and the counts in the existing transaction |
| `packages/identity/src/engine.ts` | Exports `scanObservations` (the join `applyScan` already does) |
| `packages/compare/` | Pure coverage and gap logic |
| `packages/compliance/src/version.ts` | `rulesetVersion` |
| `apps/web/src/data/*.ts` | Read layer, pure rules, compliance store, server action |
| `scripts/compliance/recheck.ts` + script `compliance:recheck` | Re-check stale or missing results |
| `apps/web/src/app/(app)/{dashboard,competitors,compare,compliance}/` | The screens |
| `e2e/s10b/seed.ts`, `e2e/s10b-data-screens.spec.ts` | Seeds per state and the e2e suite |
| `scripts/verify/steps.ts` | The `S10b` acceptance steps |

---

### Task 1: Migration for the four tables, and the e2e database

**Files:**
- Create: `db/migrations/0005_data_screens.sql`, `db/e2e.ts`
- Modify: `package.json` (script `"db:e2e": "tsx db/e2e.ts"`), `db/migrate.integration.test.ts`, `apps/worker/src/test/db.ts` (name check becomes `/^betpromo_(s08|s10b)_[a-z0-9_]+$/`)

**Interfaces:**
- Produces (SQL):
  - `workspace(id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'), name text NOT NULL, website text, products jsonb NOT NULL, jurisdictions jsonb NOT NULL, competitor_limit integer NOT NULL DEFAULT 3 CHECK (competitor_limit > 0), created_at timestamptz NOT NULL)`
  - `own_promotions(id text PRIMARY KEY, source text NOT NULL CHECK (source IN ('website','document')), source_ref text NOT NULL, promotion jsonb NOT NULL, added_at timestamptz NOT NULL, updated_at timestamptz NOT NULL)`
  - `promotion_changes(id bigserial PRIMARY KEY, competitor_id text NOT NULL, scan_run_id bigint NOT NULL REFERENCES scan_runs(id), night date NOT NULL, promotion_id text NOT NULL, name text NOT NULL, diff jsonb NOT NULL, provisional jsonb, decision text CHECK (decision IN ('confirmed','rejected')), recorded_at timestamptz NOT NULL)` with an index on `(competitor_id, recorded_at)`
  - `compliance_results(promotion_id text PRIMARY KEY REFERENCES own_promotions(id) ON DELETE CASCADE, observed_on date NOT NULL, ruleset_version text NOT NULL, jurisdictions jsonb NOT NULL, report jsonb NOT NULL, checked_at timestamptz NOT NULL)`
- Produces (TS): `db/e2e.ts` exports `e2eDatabaseUrl(): string` (the `databaseUrl()` with database `betpromo_e2e`) and, when run, creates the database if missing and calls `migrate`.

- [ ] **Step 1: Write the failing test** in `db/migrate.integration.test.ts`: after `migrate` on an empty database, `information_schema.tables` contains `workspace`, `own_promotions`, `promotion_changes`, `compliance_results`; inserting a second `workspace` row with `id = 'other'` fails the CHECK; deleting an `own_promotions` row deletes its `compliance_results` row.
- [ ] **Step 2: Run** `pnpm db:up && pnpm exec vitest run --project integration db` → FAIL (tables missing).
- [ ] **Step 3: Write the migration and `db/e2e.ts`.**
- [ ] **Step 4: Run** the same command → PASS. Run `pnpm db:e2e` twice → both exit 0 (second run applies nothing).
- [ ] **Step 5: Leave uncommitted.**

### Task 2: The night run writes the change log and per-vertical counts

*Order: do Task 3 before this task (it defines `VerticalCounts`).*

**Files:**
- Create: `apps/worker/src/change-log.ts`, `apps/worker/src/change-log.unit.test.ts`
- Modify: `packages/identity/src/engine.ts` and `index.ts` (export `scanObservations`), `apps/worker/src/night.ts`, `apps/worker/src/night.integration.test.ts`

**Interfaces:**
- Consumes: Task 1 tables; `applyScan`, `DiffItem`, `ProvisionalMatch`, `CompetitorState` from `@betpromo/identity`.
- Produces:
  - `scanObservations(state: CompetitorState, scan: Scan): Observation[]` in `@betpromo/identity`: the joined observations `applyScan` matches (same code path, extracted; `applyScan` calls it).
  - `isBaseline(before: CompetitorState): boolean` — true when `before.pages.length === 0` (the alert's first-scan test, `packages/alert/src/changes.ts:98`).
  - `interface StoredChange { readonly promotion_id: string; readonly name: string; readonly diff: DiffItem; readonly provisional?: { readonly signature: string; readonly score: number } }`
  - `changeRows(result: ScanResult): StoredChange[]` — one per diff; `name` from the diff when it has one, else from the record in `result.state`; `provisional` set when `result.provisional` has the diff's `promotion_id`.
  - `VerticalCounts` is defined in `@betpromo/compare` (Task 3) so the web app never imports from `apps/worker`; `apps/worker` adds `@betpromo/compare` as a dependency. Task 3 runs before this task's Step 4.
  - `verticalCounts(observations: readonly Observation[], verticals: readonly Vertical[]): VerticalCounts` — per active vertical, the number of observations whose parsed promotion has a component in that vertical or in `multi`; `unknown` = observations with no parsed promotion.
  - `scan_runs.report` gains `verticals: VerticalCounts`.

- [ ] **Step 1: Write the failing unit tests** in `change-log.unit.test.ts`: `isBaseline(emptyState('c'))` is true; a `changed` diff gets its `name` from the state record; a diff whose promotion is in `provisional` carries `{ signature, score }`; `verticalCounts` with one casino promotion, one `multi` promotion and one list-only observation over `['casino','live_casino']` gives `{ by_vertical: { casino: 2, live_casino: 1 }, unknown: 1 }`. Use `makePromotion`, `observed`, `listed` from `packages/identity/src/test-support.ts`.
- [ ] **Step 2: Write the failing integration tests** in `night.integration.test.ts` (existing local-site setup): first night of a competitor writes **zero** `promotion_changes` rows and a `scan_runs.report.verticals` object; second night after one known change writes exactly the rows `changeRows` returns, with `scan_run_id` of that night's run; a failure inside the transaction (force `finishJob` to throw) leaves no `promotion_changes` row; a promotion changed on night 2 and removed on night 3 keeps its name in the night-2 row (Review Focus 5).
- [ ] **Step 3: Run** `pnpm exec vitest run --project unit apps/worker/src/change-log` and `pnpm exec vitest run --project integration apps/worker/src/night` → FAIL.
- [ ] **Step 4: Implement** `scanObservations`, `change-log.ts`, and in `scanAndStore` (night.ts): `INSERT INTO scan_runs … RETURNING id`, then, unless `isBaseline(state)`, insert each `changeRows(result)` row in the same `inTransaction` block; add `verticals` to the report JSON using `target.active_verticals`.
- [ ] **Step 5: Run** both commands, then `pnpm exec vitest run --project unit packages/identity` → PASS (identity's byte-identical guarantee unchanged).
- [ ] **Step 6: Leave uncommitted.**

### Task 3: `packages/compare` — coverage and gaps

**Files:**
- Create: `packages/compare/package.json` (`@betpromo/compare`, deps `@betpromo/domain`), `tsconfig.json`, `src/index.ts`, `src/types.ts`, `src/coverage.ts`, `src/coverage.unit.test.ts`
- Modify: root `package.json` dependencies, `apps/web/package.json` dependencies

**Interfaces:**
- Produces:
  - `type Form = LogicValue<'reward_form'> | 'not_stated'`
  - `type Presence = 'present' | 'absent' | 'unknown' | 'not_scanned'`
  - `interface VerticalCounts { readonly by_vertical: Readonly<Partial<Record<Vertical, number>>>; readonly unknown: number }` (stored in `scan_runs.report.verticals`, Task 2)
  - `type Cell = 'covered' | 'not_covered' | Exclude<Presence, 'present'>`
  - `interface CompetitorParty { readonly id: string; readonly label: string; readonly promotions: readonly ParsedPromotion[]; readonly presence: Readonly<Partial<Record<Vertical, Presence>>> }`
  - `interface CompareInput { readonly verticals: readonly Vertical[]; readonly own: readonly ParsedPromotion[]; readonly competitors: readonly CompetitorParty[] }` — `verticals` are the active verticals without `multi`.
  - `interface Line { readonly key: string; readonly row: RuleRowId; readonly form: Form; readonly label: string; readonly cells: Readonly<Record<string, Cell>> }` — `key` is `${row}:${form}`; `label` is `${ROW_NAMES[row]} · ${formLabel}` (form labels: cash, bonus, free bet, free spins, tickets, prize, points, mixed, not stated); `cells` keyed by `'you'` and each competitor id.
  - `interface CoverageTable { readonly vertical: Vertical; readonly lines: readonly Line[]; readonly gaps: readonly string[]; readonly excluded: readonly { readonly id: string; readonly label: string; readonly presence: Exclude<Presence, 'present'> }[]; readonly unplaced: Readonly<Record<string, number>> }`
  - `interface CompareResult { readonly status: 'compared' | 'nothing_to_compare'; readonly tables: readonly CoverageTable[] }`
  - `compare(input: CompareInput): CompareResult` — one table per vertical, in `VERTICALS` order; lines sorted by `ROWS` order then form.
  - `summaryLine(table: CoverageTable): string` — e.g. `"1 real gap. bet365.com excluded, no casino product."`; zero gaps: `"No gaps."`; exclusion reasons: absent → `no <vertical> product`, unknown → `<vertical> not confirmed`, not_scanned → `not scanned for <vertical> yet`.

- [ ] **Step 1: Write the failing tests** in `coverage.unit.test.ts`, each with promotions built from logic answers (no names as evidence):
  - welcome package (one promotion: deposit-offer component with `reward_form: bonus`, deposit-offer component with `reward_form: free_spins`, both casino) covers `deposit_offer:bonus` **and** `deposit_offer:free_spins` for its party;
  - competitor casino deposit offer paying `free_spins`, operator's only deposit offer paying `cash` → `gaps` is `['deposit_offer:free_spins']`;
  - a competitor with `presence.casino = 'absent'` covering nothing → its cells are `'absent'`, it is in `excluded`, and a line only it would cover is not a gap; `summaryLine` names it;
  - operator with casino and live casino → two tables, no line appears in the wrong one;
  - a `multi` component counts in both tables;
  - a component with no `reward_form` → line `…:not_stated`; it is never in `gaps` and never fills `…:cash`;
  - a component whose `rowOf` is `unclassified` → no line, `unplaced[party]` is 1;
  - `own: []` → `status: 'nothing_to_compare'` and every table's `gaps` is empty;
  - a competitor promotion from a record that is not active is simply not passed in (caller's job) — assert `compare` has no status input at all (type-level: `CompareInput` has no record fields).
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit packages/compare` → FAIL.
- [ ] **Step 3: Implement** `compare` and `summaryLine`. `rowOf` from `@betpromo/domain`; a component belongs to a table when its `vertical` is that table's vertical or `multi`.
- [ ] **Step 4: Run** → PASS; `pnpm typecheck` → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 4: Ruleset version and the compliance store

**Files:**
- Create: `packages/compliance/src/version.ts`, `version.unit.test.ts`; `apps/web/src/data/compliance-store.ts`, `compliance-store.integration.test.ts`; `scripts/compliance/recheck.ts`
- Modify: `packages/compliance/src/index.ts`, root `package.json` (script `"compliance:recheck": "tsx scripts/compliance/recheck.ts"`)

**Interfaces:**
- Consumes: Task 1 tables; `checkPromotion`, `loadRuleset`, `bundledRegulatoryRules`, `bundledCategoryMap`, `ComplianceReport`, `JudgeFactory`.
- Produces:
  - `rulesetVersion(ruleset: Ruleset): string` — SHA-256 hex of a key-sorted JSON of the rules (sorted by id) and the category map.
  - `interface ComplianceDeps { readonly ruleset: Ruleset; readonly today: string; readonly judge?: JudgeFactory }`
  - `checkOwnPromotion(client: ClientBase, promotionId: string, deps: ComplianceDeps): Promise<ComplianceReport>` — loads the promotion and the workspace jurisdictions, runs `checkPromotion`, upserts `compliance_results` with `rulesetVersion(deps.ruleset)` and the jurisdictions used.
  - `recheckStale(client: ClientBase, deps: ComplianceDeps): Promise<{ readonly checked: number }>` — every own promotion with no result, or a result whose version or jurisdictions differ.
  - `compliance-store.ts` imports nothing through the `@/` alias (the CLI imports it by relative path).

- [ ] **Step 1: Write the failing tests:** `rulesetVersion` is equal for the same rules in a different order, and differs when one rule's `status` changes; integration (`freshDatabase('betpromo_s10b_compliance')`): `checkOwnPromotion` with the bundled ruleset and jurisdictions `['UKGC','Curacao']` stores a report whose coverage has UKGC `not_covered` / `rules_pending_review` and Curacao `not_covered` / `no_ruleset`, makes no judge call (pass a judge that throws); `recheckStale` after changing the workspace jurisdictions re-checks that promotion (`checked: 1`) and a second call checks none.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit packages/compliance/src/version` and `pnpm exec vitest run --project integration apps/web/src/data/compliance-store` → FAIL.
- [ ] **Step 3: Implement** `version.ts`, `compliance-store.ts`, and the CLI (connects with `DATABASE_URL`, today's date, no judge, prints `checked N`).
- [ ] **Step 4: Run** both → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 5: Read layer and the pure screen rules

**Files:**
- Create: `apps/web/src/data/config.ts`, `rules.ts`, `rules.unit.test.ts`, `workspace.ts`, `competitors.ts`, `own.ts`, `changes.ts`, `compliance.ts`, `read.integration.test.ts`
- Modify: `apps/web/package.json` (deps `@betpromo/compare`, `@betpromo/alert`, `@betpromo/compliance`, `@betpromo/identity`)

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces:
  - `config.ts`: `STALE_AFTER_HOURS = 36`, `CHANGES_WINDOW_DAYS = 7`, `ACTIVITY_LIMIT = 20`.
  - `rules.ts` (pure):
    - `hasHistory(completeScans: number): boolean` — `>= 2`.
    - `competitorStatus(latest: { readonly finished_at: string; readonly complete: boolean } | undefined, now: Date): 'active' | 'stale' | 'not_scanned'` — stale when incomplete or older than `STALE_AFTER_HOURS`.
    - `presenceOf(latestComplete: VerticalCounts | undefined, vertical: Vertical, targetVerticals: readonly Vertical[]): Presence` — `not_scanned` when the target lacks the vertical or there is no complete scan; `absent` when the count is 0 **and** `unknown` is 0; `unknown` when the count is 0 and `unknown > 0`; else `present`.
    - `isResultCurrent(stored: { readonly ruleset_version: string; readonly jurisdictions: readonly string[] }, current: { readonly version: string; readonly jurisdictions: readonly string[] }): boolean` — jurisdictions compared as sets.
    - `changesKpi(perCompetitor: readonly { readonly hasHistory: boolean; readonly changed: number }[]): { readonly value?: number; readonly withHistory: number; readonly total: number }` — `value` absent when no competitor has history.
  - `workspace.ts`: `interface Workspace { readonly name: string; readonly website?: string; readonly products: readonly Product[]; readonly verticals: readonly Vertical[]; readonly jurisdictions: readonly string[]; readonly competitorLimit: number }` (`verticals` = `activeVerticals(products)` without `multi`); `loadWorkspace(client: ClientBase): Promise<Workspace | undefined>`.
  - `competitors.ts`: `interface CompetitorSummary { readonly id: string; readonly domain: string; readonly presence: Readonly<Partial<Record<Vertical, Presence>>>; readonly status: 'active' | 'stale' | 'not_scanned'; readonly lastScanAt?: string; readonly completeScans: number }`; `loadCompetitors(client, workspace: Workspace, now: Date): Promise<CompetitorSummary[]>` (enabled `scan_targets`, at most `competitorLimit`, ordered by domain); `loadCompetitorRecords(client, competitorId: string): Promise<PromotionRecord[]>`; `findCompetitorByDomain(client, domain: string): Promise<CompetitorSummary | undefined>` (domain lower-cased); `countTracked(client, competitorIds: readonly string[]): Promise<number>` (records with `status = 'active'`, for the Tracked KPI).
  - `own.ts`: `interface OwnPromotion { readonly id: string; readonly source: 'website' | 'document'; readonly sourceRef: string; readonly promotion: ParsedPromotion }`; `loadOwnPromotions(client): Promise<OwnPromotion[]>`.
  - `changes.ts`: `interface ActivityItem { readonly id: number; readonly domain: string; readonly promotionId: string; readonly name: string; readonly diff: DiffItem; readonly recordedAt: string; readonly provisional?: { readonly signature: string; readonly score: number }; readonly decision?: 'confirmed' | 'rejected' }`; `loadActivity(client, now: Date): Promise<ActivityItem[]>` (significant diffs only via `isSignificant`, newest first, `ACTIVITY_LIMIT`); `changedPromotions(client, competitorId: string, now: Date): Promise<number>` (distinct `promotion_id` with a significant diff in `CHANGES_WINDOW_DAYS`).
  - `compliance.ts`: `interface OwnCompliance { readonly promotion: OwnPromotion; readonly state: 'current' | 'not_checked'; readonly report?: ComplianceReport }`; `loadCompliance(client, workspace: Workspace, version: string): Promise<{ readonly items: readonly OwnCompliance[]; readonly flags: number }>` — `flags` counts `breach` results in current reports only.
  - `apps/web/src/data/coverage.ts`: `loadComparison(client, workspace, now): Promise<CompareResult>` — builds `CompareInput` from active records with a parsed promotion and `presenceOf` per vertical.

- [ ] **Step 1: Write the failing unit tests** in `rules.unit.test.ts`: `hasHistory` for 0, 1, 2; `competitorStatus` for none / complete 2h ago / complete 40h ago / incomplete 1h ago (Review Focus 1); `presenceOf` for no complete scan, target without the vertical, count 0 with unknown 0, count 0 with unknown 2, count 3; `isResultCurrent` for same / other version / same jurisdictions in another order / one more jurisdiction; `changesKpi` with none, one of three, all three with history.
- [ ] **Step 2: Write the failing integration test** `read.integration.test.ts` (`freshDatabase('betpromo_s10b_read')`): with a workspace, three targets, scan runs and records inserted directly: `loadCompetitors` returns presence `absent` for the target whose latest complete scan counted 0 casino and 0 unknown, even though its latest scan (incomplete) is newer; `findCompetitorByDomain('LeoVegas.com')` finds `leovegas.com`; `loadComparison` ignores a `pending_removal` record and a list-only record (Review Focus 2); `loadActivity` drops a non-significant `changed` diff and keeps `new`; `loadCompliance` reports a result with an older version as `not_checked` and does not count its flags.
- [ ] **Step 3: Run** `pnpm exec vitest run --project unit apps/web/src/data` and `pnpm exec vitest run --project integration apps/web/src/data/read` → FAIL.
- [ ] **Step 4: Implement** the modules. All SQL lives here; pages never query directly.
- [ ] **Step 5: Run** both → PASS.
- [ ] **Step 6: Leave uncommitted.**

### Task 6: Shell wiring and shared page helpers

**Files:**
- Create: `apps/web/src/lib/delay.ts`, `apps/web/src/lib/delay.unit.test.ts`, `apps/web/src/app/(app)/competitors/page.tsx`, `apps/web/src/app/(app)/competitors/loading.tsx`, `apps/web/src/components/data/competitor-table.tsx`, `apps/web/src/components/data/no-workspace.tsx`
- Modify: `apps/web/src/app/(app)/layout.tsx` (project name from `loadWorkspace`, falls back to `"BetPromoAI"` when none), `apps/web/src/components/shell/nav.ts` (Compliance loses `soon`), `apps/web/src/app/(app)/primitives/page.tsx` (uses `awaitDelay`), `apps/web/src/components/shell/shell.unit.test.tsx`

**Interfaces:**
- Produces:
  - `awaitDelay(searchParams: Promise<{ readonly delay?: string }>): Promise<void>` — the S10a `?delay` rule (≤ 3000 ms), shared by every screen.
  - `<CompetitorTable competitors={CompetitorSummary[]} verticals={Vertical[]} />` — columns Domain (link to `/competitors/<domain>`), Verticals (`VerticalBadge` for present ones; `AbsentVertical` for absent; text "not scanned yet" for not_scanned and unknown), Last scan (relative time, or "not scanned yet"), Status (`StatusDot` + "Active" / "Stale" / "Not scanned"). No sorting, filtering or paging.
  - `<NoWorkspace />` — empty state text: "No workspace yet. Onboarding sets up your product mix, licences and competitors." (S10d builds onboarding.)
  - `/competitors` renders the heading "Competitors" and `<CompetitorTable>`; its empty state reads "No competitors yet."

- [ ] **Step 1: Write the failing unit tests:** `awaitDelay` resolves at once for missing, `0`, `abc`; caps `9000` at 3000 (fake timers); `NAV_ITEMS` Compliance has no `soon`; `CompetitorTable` markup for an absent-casino competitor contains "no casino" and no empty-circle element, and every `VerticalBadge` has its text.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; `pnpm exec playwright test e2e/s10a-design-system.spec.ts` → PASS (shell unchanged for S10a).
- [ ] **Step 5: Leave uncommitted.**

### Task 7: Dashboard with the activity panel and provisional confirm/reject

**Files:**
- Create: `apps/web/src/app/(app)/dashboard/page.tsx`, `loading.tsx`, `kpi-strip.tsx`, `activity-panel.tsx`, `kpi-strip.unit.test.tsx`; `apps/web/src/data/decide-match.ts`, `decide-match.integration.test.ts`; `apps/web/src/app/(app)/dashboard/actions.ts`

**Interfaces:**
- Consumes: Tasks 5–6; `HistoricValue`, `ProvisionalMatch`, `Skeleton`; `confirmMatch`, `rejectMatch`, `loadState`, `writeState`, `inTransaction` from `@betpromo/identity`; `fieldLabel`, `valueText` from `@betpromo/alert`.
- Produces:
  - `decideMatch(client: ClientBase, changeId: number, decision: 'confirmed' | 'rejected'): Promise<'decided' | 'already_decided' | 'not_provisional'>` — in one transaction: loads the change, applies `confirmMatch` / `rejectMatch` to that competitor's state with the stored signature, `writeState`, sets `promotion_changes.decision`.
  - Server action `decideMatchAction(changeId: number, decision: 'confirmed' | 'rejected'): Promise<void>` in `actions.ts` (calls `decideMatch` with `dbPool()`, then `revalidatePath('/dashboard')`).
  - KPI strip, in this order: Your promos (`loadOwnPromotions().length`), Tracked (active competitor records), Your gaps (sum of gaps; with no own promotions an empty state "Add your promotions to see gaps", not a number), Flags (`loadCompliance().flags`), Changes 7d (`HistoricValue`: no value → em-dash + "first scan"; partial → caption `"<withHistory> of <total> competitors"`).
  - Activity panel: no history → "Activity appears after the next scan." (spec stage 09 copy); else one line per `ActivityItem` (domain, name, the change in words via `fieldLabel`/`valueText`); provisional items render through `ProvisionalMatch` wired to `decideMatchAction`.
  - Subtitle: `"<products in words> · <n> competitors"` and `"<n> of <limit> used"`.

- [ ] **Step 1: Write the failing tests:** unit — `KpiStrip` with `changes: { withHistory: 0, total: 3 }` renders an em-dash, "first scan", and **no digit** inside the Changes slot; with `{ value: 7, withHistory: 2, total: 3 }` renders `7` and "2 of 3 competitors"; with no own promotions the gaps slot has the empty-state text and no digit. Integration — `decideMatch(…, 'rejected')` adds the signature to the record's `rejected_matches`, sets `decision`; a second call returns `'already_decided'`; a change with no `provisional` returns `'not_provisional'` and changes nothing.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web/src/app` and `pnpm exec vitest run --project integration apps/web/src/data/decide-match` → FAIL.
- [ ] **Step 3: Implement** the page (server component: `awaitDelay`, `loadWorkspace` → `<NoWorkspace />` when undefined), `loading.tsx` (skeletons only), the strip, the panel, `decideMatch`, the action.
- [ ] **Step 4: Run** both → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 8: Competitor detail

**Files:**
- Create: `apps/web/src/app/(app)/competitors/[domain]/page.tsx`, `loading.tsx`, `promotion-table.tsx`, `promotion-table.unit.test.tsx`

**Interfaces:**
- Consumes: `findCompetitorByDomain`, `loadCompetitorRecords`, `rowOf`, `ROW_NAMES`, `VerticalBadge`, `fieldLabel`, `valueText`.
- Produces: page header `"<domain>"` with `"<n> promotions · <verticals> · scanned <relative time>"`. One table row per record; columns Promotion (name), Verticals (`VerticalBadge` with text), Row (`ROW_NAMES[rowOf(...)]` per component, joined), Status. Rows expand (`<details>`) to two columns: extracted fields per component (label: value via `fieldLabel`/`valueText`, only stated fields) and the verbatim `raw_text`; a "Terms" link to `terms_url` when stated (`rel="noreferrer"`, `target="_blank"`). Pending-removal rows labelled "Not seen in the last scan"; list-only rows "Own page not read yet" and not expandable. Unknown domain → `notFound()`. A competitor with no records → "No promotions read yet."

- [ ] **Step 1: Write the failing unit tests** for `PromotionTable`: an expanded row shows the field `wagering` value and the exact `raw_text`; a record with no `promotion` shows "Own page not read yet" and no `<details>`; a `pending_removal` record shows "Not seen in the last scan"; no field the promotion does not state is rendered (no `undefined`, no `0` filler).
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web/src/app` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 9: Comparison and gaps

**Files:**
- Create: `apps/web/src/app/(app)/compare/page.tsx`, `loading.tsx`, `coverage-table.tsx`, `coverage-table.unit.test.tsx`

**Interfaces:**
- Consumes: `loadComparison`, `summaryLine`, `CoverageTable`, `AbsentVertical`.
- Produces: one section per `CoverageTable`, heading `"<Vertical> lines"`; columns You + each competitor; cells: covered `●`, not covered `○` (both with an `aria-label` "offers" / "does not offer"), absent `AbsentVertical`, unknown and not scanned as text ("not confirmed", "not scanned yet"); gap lines marked with the text "gap" next to the label; under each table `summaryLine(table)` and, when any `unplaced` count > 0, `"<n> promotions of <party> could not be placed in a line"`. `status: 'nothing_to_compare'` → "Nothing to compare against yet. Add your promotions to see gaps." above the tables.

- [ ] **Step 1: Write the failing unit tests** for `CoverageTable`: an absent competitor column renders "no casino" in every cell and no `○`; the summary names the excluded competitor; a gap line carries the text "gap"; the unplaced sentence appears for `unplaced: { you: 2 }`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 10: Compliance review

**Files:**
- Create: `apps/web/src/app/(app)/compliance/page.tsx`, `loading.tsx`, `flag-card.tsx`, `compliance-list.tsx`, `compliance-list.unit.test.tsx`

**Interfaces:**
- Consumes: `loadCompliance`, `rulesetVersion`, `loadRuleset` with the bundled rules, `NotAssessedRow`.
- Produces: heading `"Compliance flags · <n> need review"` (`n` = current flags). Per own promotion: one `FlagCard` per `breach` (severity, rule id, jurisdiction, detail, citation link from the rule's source URL); one `NotAssessedRow` per `not_assessed` result (its reason and detail); one `NotAssessedRow` per held jurisdiction whose coverage is `not_covered` (reason `rules_pending_review` → "rules pending review"; `no_ruleset` → "rules not yet covered") or `partial`; `state: 'not_checked'` → `NotAssessedRow` "Not checked yet". No jurisdictions → one `NotAssessedRow` "No licence jurisdictions set" (Review Focus 3). No own promotions → "No promotions of yours to check yet." Competitor promotions are never passed to this screen.

- [ ] **Step 1: Write the failing unit tests:** a report with coverage UKGC `rules_pending_review` and Curacao `no_ruleset` renders two `NotAssessedRow`s with those reasons and **no** check icon; a breach renders its rule id and a link whose `href` is the rule's source; empty jurisdictions render "No licence jurisdictions set"; a `not_checked` item renders "Not checked yet" and no flag.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 11: e2e seeds, the e2e suite and the acceptance steps

**Files:**
- Create: `e2e/s10b/seed.ts`, `e2e/s10b-data-screens.spec.ts`
- Modify: `playwright.config.ts` (web server `env` gains `DATABASE_URL: e2eDatabaseUrl()`), `scripts/verify/steps.ts` (add `S10b`; add `{ label: 'migrate e2e database', command: ['pnpm', 'db:e2e'] }` after `db:up` in `S07`), `scripts/verify/verify.unit.test.ts` if it pins step lists, `e2e/README.md`

**Interfaces:**
- Consumes: everything above; corpus ground truth `fixtures/*/expected.json` (casino components) for seed promotions, validated with `parsePromotion`.
- Produces:
  - `seedState(state: 'empty' | 'first-run' | 'default'): Promise<void>` — connects to `e2eDatabaseUrl()`, truncates `workspace, own_promotions, compliance_results, promotion_changes, scan_runs, scan_jobs, competitor_promotions, competitor_pages, scan_targets` (never `site_manifests`), then inserts:
    - `empty`: a workspace (casino only, jurisdictions `['UKGC','Curacao']`), no targets, no own promotions.
    - `first-run`: workspace casino + live casino; three targets; one complete scan each; one target's report counts casino 0 and unknown 0; own promotions; stored compliance results from `checkOwnPromotion`.
    - `default`: as first-run plus a second complete scan per target, `promotion_changes` including one provisional item, at least one gap.
  - The `S10b` verify steps: typecheck, lint, format, browsers, unit (`packages/compare apps/web apps/worker packages/compliance tests/guards`), `db:up`, `db:migrate`, integration (`apps/worker apps/web db`), `db:e2e`, e2e (`e2e/s10b-data-screens.spec.ts e2e/s10a-design-system.spec.ts`).

- [ ] **Step 1: Write the e2e suite** (`test.describe.configure({ mode: 'serial' })`; `beforeAll` per state calls `seedState`):
  - every screen (`/dashboard`, `/competitors/<domain>`, `/compare`, `/compliance`) in `default`, `empty`, `first-run`, and `loading` (`?delay=1500`: `[data-skeleton]` visible, `[data-spinner]` count 0) — 16 cases;
  - first-run dashboard: the Changes slot has an em-dash and "first scan" and its text matches no `/\d/`;
  - the no-casino competitor renders "no casino" on `/compare`, is not counted in the gap line, and the summary names it;
  - `/compliance` with Curacao held: a not-assessed row containing "Curacao" is **visible** (asserted present);
  - every flag card on screen has a rule id and a link; each link's `href` returns a non-error status when requested (`page.request.head`, falling back to `get`) — skip only if no flag is on screen and assert the not-assessed rows instead;
  - every element with `data-vertical` has non-empty text;
  - `default`: clicking Reject on the provisional item removes "Provisional" and shows "Rejected" after reload;
  - `/competitors/LeoVegas.com` (case) resolves; `/competitors/unknown.example` shows the 404 page (Review Focus 4).
- [ ] **Step 2: Run** `pnpm db:up && pnpm db:e2e && pnpm exec playwright test e2e/s10b-data-screens.spec.ts` → FAIL before the seed exists, PASS after Step 3.
- [ ] **Step 3: Implement** `seed.ts`, the config change and the verify steps.
- [ ] **Step 4: Run** `pnpm verify:s10b` → PASS. Run `pnpm verify:s07` e2e step → still PASS on the e2e database.
- [ ] **Step 5: Run** the S10b e2e file 20 times (`--repeat-each 20 --workers 4`) → 0 failures (no new flaky test).
- [ ] **Step 6: Leave uncommitted.**

### Task 12: Docs and the phase close

**Files:**
- Modify: `docs/phases/S10b-data-screens.md` (note under the title: coverage is by comparison row · reward form, owner decision 2026-11-30, superseding "component types"), `docs/05-execution-plan.md` (S10b status `done` only after Step 2 passes), `PROGRESS.md` (entry per the template)

- [ ] **Step 1: Run** `pnpm verify:s10b` → PASS.
- [ ] **Step 2: Run** `pnpm verify` (every `done` phase in order) → PASS. If it stops on a phase S10b did not touch, record it in `PROGRESS.md` and ask the owner; do not mark S10b `done`.
- [ ] **Step 3: Update** the three docs; record open items: terms-level gaps ("wager-free cashback"), "mark absent and stop looking" (spec stage 11), and that S10d must write `workspace`, `scan_targets.active_verticals` from it, `own_promotions` and call `checkOwnPromotion`.
- [ ] **Step 4: Leave uncommitted** and report to the owner what changed and where.
