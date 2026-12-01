# S10f — Manual scan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Run scan" / "Run new scan" button on `/scan` that learns unlearned sites with the extension, reads the operator's own website, documents and competitors in a worker process, checks own promotions, and shows every step live — under strict spending limits.

**Architecture:** One server-owned run record (`manual_scans`) with items and steps. The page drives the extension while the run is `learning` and reports outcomes; a long-running worker (`pnpm worker:serve`) claims `queued` runs, reads each source through the existing `scanCompetitor` / identity engine / `readDocument`, writes typed step events, and enforces limits through a budget-guarded `ModelClient`. The page polls `GET /api/scan/run` every second and renders events into words from `scan/copy.ts`.

**Tech Stack:** TypeScript, pnpm workspaces, Next.js 16 (server actions, route handlers), Postgres (`pg`), Vitest (unit, integration), Playwright (e2e), Chrome MV3 extension bridge.

**Spec:** `docs/superpowers/specs/2026-11-30-manual-scan-design.md` (decisions M1–M12). Read it before any task.

## Global Constraints

- **Never commit or push.** The owner reviews the working tree. Every task ends with "leave uncommitted, list changed files" (owner's global rule; it overrides AGENTS.md "commit").
- No test reaches a real site or the real Claude API (AGENTS.md test policy). Real sites only by the owner's own click.
- Model ids only in `packages/domain/src/models.ts` (CLAUDE.md rule 9; `tests/guards/model-ids.unit.test.ts`).
- Limits, env names and defaults: `BETPROMO_SCAN_RUN_LIMIT_USD=5`, `BETPROMO_SCAN_MONTH_LIMIT_USD=10`, `BETPROMO_SCAN_MAX_MODEL_CALLS=150`. Strict: never spend past a limit (M11).
- Only active verticals are stored (rule 8). Incomplete scans remove nothing (decision 39).
- Every UI string lives in `apps/web/src/app/(app)/scan/copy.ts`; the S10d forbidden-claims list (S10d spec §7) and `LOG_FORBIDDEN` apply. No timing promises.
- A step is `done` / a number is shown only from a stored event (rule 6, §7a). "Not checked" is never a tick (rule 7).
- Light theme, desktop ≥1280, shadcn/ui + S10a primitives, `shadow-card` only, skeletons not spinners, no emoji, no pill buttons.
- `apps/web` never imports the worker package entry; it imports single worker files by relative path, and only files without Playwright or parser imports (as S10d does with `targets.ts`). Files under `apps/worker/src/manual/` that the web app imports must keep that rule; a header comment says so.
- Ask the owner before any `packages/parser` change beyond Task 2 (memory: S03b).

## Review Focus

1. **Two tabs open on `/scan` during learning** → only one tab drives the extension; the other shows the same log. Pinned in Task 8 (`learning driver lease`).
2. **Double click on "Start scan"** → one run; the second click gets "A scan is already running". Pinned in Task 3 (unique index) and Task 8.
3. **Worker restarted while a run is `queued`** → the run stays `queued` and is claimed on the next start (not failed); only a `running` run with a dead heartbeat fails. Pinned in Task 3.
4. **Month boundary** → a run started 2026-11-30 23:59 local counts in November; a run on 2026-12-01 sees December's spend as $0.00. Pinned in Task 3.
5. **A source removed or disabled between start and reading** (competitor disabled, own source gone) → that item is skipped with "No longer in your setup", the run goes on. Pinned in Task 7.

---

### Task 1: A failed parse is an item failure (M12, regression first)

**Files:**
- Modify: `apps/worker/src/live-parser.ts`
- Test: `apps/worker/src/live-parser.integration.test.ts` (new; uses `test/site.ts`, `test/db.ts`)

**Interfaces:**
- Produces: `class ParseFailed extends Error { readonly reason: string }` exported from `live-parser.ts`. `liveParser(...)` throws `ParseFailed` when `report.failed` is set; returns promotions otherwise. `scanCompetitor`'s existing parser `catch` turns it into an item error (no change there).

- [ ] **Step 1: Write the failing tests** in `live-parser.integration.test.ts` (database `betpromo_s08_live_parser`):
  - `'a model failure on an item page fails that item and stores no D11 key'`: scripted `ModelClient` whose `complete` returns `{ ok: false, error: 'HTTP 529: overloaded' }`; run `scanCompetitor` on a test site with one casino promotion through `liveParser`. Assert `out.report.complete === false`, `out.report.reasons` contains `'parser failed'`, and `out.scan.pages` has no `kind: 'item'` page for that URL.
  - `'a later complete scan does not remove a promotion whose page failed to parse'`: scan 1 with a working scripted client (promotion stored via `applyScan` + `writeState`); scan 2 with the failing client; assert the record is still `status: 'active'` after `applyScan`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project integration apps/worker/src/live-parser.integration.test.ts` → FAIL (today the failure is stored as an empty page).
- [ ] **Step 3: Implement** the throw in `liveParser`: `if (report.failed !== undefined) throw new ParseFailed(report.failed)`.
- [ ] **Step 4: Run** the test → PASS. Then `pnpm verify:s08` → PASS (night behaviour fixed, S08 still green).
- [ ] **Step 5:** Leave uncommitted; list changed files.

### Task 2: Parser reports the answering model, the error kind and the out-of-scope count; scan model role (M4, M10)

**Files:**
- Modify: `packages/parser/src/model-client.ts`, `packages/parser/src/anthropic.ts`, `packages/parser/src/gate.ts`, `packages/parser/src/extract.ts`
- Modify: `packages/domain/src/models.ts`
- Test: `packages/parser/src/anthropic.unit.test.ts`, `gate.unit.test.ts`, `extract.unit.test.ts`, `packages/domain/src/models.unit.test.ts` (or the existing models test)

**Interfaces:**
- Produces:
  - `ModelReply` ok branch gains `readonly model?: string`; error branch gains `readonly status?: number; readonly errorType?: string` (`error` string unchanged). Optional, so recorded fixtures and fakes stay valid.
  - `GateResult` gains `readonly outOfScope: number`; `ParseReport` gains `outOfScope: number` (summed over chunks; in two-pass mode the first pass's count, as `notWritten`).
  - `export const SCAN_PARSER_MODEL: ModelId = MODELS.sonnet;` with a one-line comment: "Manual and night scans (owner decision M4, 2026-11-30). S03b stays on PARSER_MODEL."

- [ ] **Step 1: Write failing tests:**
  - anthropic: `'toReply carries the answering model'` → `reply.model === 'claude-sonnet-5-5'` for a message with that `model`; `'errorReply keeps status and API error type'` → for an `Anthropic.APIError` with status 400 and error body type `invalid_request_error`, `{ ok: false, status: 400, errorType: 'invalid_request_error' }` and `error` still `'HTTP 400: …'`.
  - gate: `'counts promotions dropped as outside the active verticals'` → two items, one sports-only with verticals `{casino}` → `outOfScope === 1`, `accepted.length === 1`.
  - extract: `'two-pass report carries the first pass out-of-scope count'`.
  - models: `SCAN_PARSER_MODEL === MODELS.sonnet` and `PARSER_MODEL === MODELS.opus`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit packages/parser packages/domain` → the new tests FAIL.
- [ ] **Step 3: Implement.** `errorReply` reads `error.status` and `error.error?.error?.type` (SDK error body) into `errorType`.
- [ ] **Step 4: Run** the unit tests → PASS. Then `pnpm verify:s03` → PASS (offline; recorded runs still replay).
- [ ] **Step 5:** Leave uncommitted; list changed files.

### Task 3: Run tables and the run store

**Files:**
- Create: `db/migrations/0007_manual_scan.sql` (exactly spec §7, including `scan_runs.manual_scan_id` and the `own_sources` columns, plus `driver_tab text` and `driver_seen_at timestamptz` on `manual_scans` for the learning-driver lease, Review Focus 1)
- Create: `apps/worker/src/manual/store.ts` (relative imports only; no Playwright, no parser — the web app imports it)
- Create: `apps/worker/src/manual/limits.ts`
- Test: `apps/worker/src/manual/store.integration.test.ts`, `apps/worker/src/manual/limits.unit.test.ts`; extend the migration test under `db/` that lists tables.

**Interfaces:**
- Produces (`limits.ts`):
  ```ts
  export interface ScanLimits { readonly runUsd: number; readonly monthUsd: number; readonly modelCalls: number }
  export function scanLimits(env?: Readonly<Record<string, string | undefined>>): ScanLimits // defaults 5 / 10 / 150; a value that is not a positive finite number falls back to the default
  ```
- Produces (`store.ts`):
  ```ts
  export type RunStatus = 'learning' | 'queued' | 'running' | 'done' | 'stopped' | 'failed';
  export type ItemKey = 'own-website' | `doc:${string}` | `competitor:${string}` | 'compliance' | 'comparison';
  export interface RunItem { readonly key: ItemKey; readonly learn: boolean }
  export type StepPhase = 'learn' | 'read' | 'check';
  export type StepState = 'in_progress' | 'done' | 'skipped' | 'failed';
  export interface StepRow { readonly id: number; readonly itemKey: ItemKey; readonly phase: StepPhase; readonly kind: string; readonly data: Record<string, unknown>; readonly state: StepState; readonly at: string }
  export interface RunRow { readonly id: number; readonly status: RunStatus; readonly createdAt: string; readonly startedAt?: string; readonly finishedAt?: string; readonly stopRequested: boolean; readonly limits: ScanLimits; readonly spentUsd: number; readonly modelCalls: number; readonly endReason?: string; readonly items: readonly RunItem[] }
  export type StartRefusal = 'already_running' | 'month_limit' | 'worker_not_running';
  export function createRun(client, input: { items: readonly RunItem[]; limits: ScanLimits; now: Date }): Promise<{ id: number } | { refused: 'already_running' }>; // status 'learning' when any item.learn, else 'queued'; catches the unique-index violation
  export function latestRun(client): Promise<RunRow | undefined>;
  export function recentRuns(client, limit: number): Promise<RunRow[]>; // newest first
  export function stepsAfter(client, runId: number, afterId: number): Promise<StepRow[]>;
  export function appendStep(client, runId: number, step: Omit<StepRow, 'id' | 'at'>, now: Date): Promise<number>;
  export function setStepState(client, stepId: number, state: StepState, data?: Record<string, unknown>): Promise<void>;
  export function requestStop(client, runId: number): Promise<void>; // learning|queued → 'stopped' at once with end_reason 'stopped_by_you'; running → stop_requested = true
  export type LearnOutcome = { kind: 'learned' } | { kind: 'failed'; reason: string } | { kind: 'skipped'; reason: 'needs_extension' };
  export function markLearned(client, runId: number, itemKey: ItemKey, outcome: LearnOutcome, now: Date): Promise<RunStatus>; // writes the outcome step; moves to 'queued' when every learn item has one
  export function claimQueued(client, now: Date): Promise<RunRow | undefined>; // FOR UPDATE SKIP LOCKED, oldest first, sets 'running' + started_at
  export function finishRun(client, runId: number, status: 'done' | 'stopped' | 'failed', endReason: string | undefined, now: Date): Promise<void>;
  export function addSpend(client, runId: number, usd: number, calls: number): Promise<void>;
  export function monthSpent(client, now: Date, tzOffsetMinutes: number): Promise<number>; // manual runs created in the local calendar month of `now`
  export function heartbeat(client, worker: string, pid: number, now: Date): Promise<void>;
  export function workerAlive(client, now: Date, withinMs: number): Promise<boolean>;
  export function failDeadRuns(client, now: Date, deadAfterMs: number): Promise<number>; // 'running' with no heartbeat in deadAfterMs → 'failed', end_reason 'worker_stopped'; 'queued' untouched
  ```
  End reasons are codes, not prose: `'stopped_by_you' | 'run_limit' | 'month_limit' | 'call_limit' | 'no_credit' | 'worker_stopped'`. Words come from `copy.ts` (Task 9).

- [ ] **Step 1: Write failing tests** (database `betpromo_s10f_store`; add `s10f` to the `freshDatabase` name pattern in `apps/worker/src/test/db.ts`):
  - `'a second active run is refused'` → second `createRun` returns `{ refused: 'already_running' }`.
  - `'a run with nothing to learn starts queued'`.
  - `'learning moves to queued after the last learn item settles'` (two learn items; after the first `markLearned` status stays `learning`).
  - `'stop while learning ends the run at once'`; `'stop while running only sets stop_requested'`.
  - `'claimQueued claims one run once'` (two clients in parallel, one gets it).
  - `'a queued run survives a dead worker; a running one fails'` (Review Focus 3).
  - `'month spend counts manual runs of the local calendar month'`: runs at 2026-11-30T23:59 local (+04:00 offset) and 2026-12-01T00:01 local; `monthSpent` on 2026-12-01 returns only the second (Review Focus 4).
  - limits unit: defaults 5/10/150; `'abc'`, `'0'`, `'-1'` fall back; `'7.5'` → 7.5.
- [ ] **Step 2: Run** `pnpm exec vitest run --project integration apps/worker/src/manual db` and the unit file → FAIL.
- [ ] **Step 3: Implement** the migration and `store.ts`, `limits.ts`.
- [ ] **Step 4: Run** → PASS. `pnpm db:migrate` applies 0007 on the dev database.
- [ ] **Step 5:** Leave uncommitted; list changed files.

### Task 4: Budget guard (strict limits, no-credit)

**Files:**
- Create: `apps/worker/src/manual/budget.ts`
- Test: `apps/worker/src/manual/budget.unit.test.ts`

**Interfaces:**
- Consumes: `ModelClient`, `ModelReply` (Task 2), `costUsd`, `PRICES`, `SCAN_PARSER_MODEL`, `ScanLimits` (Task 3).
- Produces:
  ```ts
  export type HaltReason = 'stopped_by_you' | 'run_limit' | 'month_limit' | 'call_limit' | 'no_credit';
  export class ScanHalted extends Error { constructor(readonly reason: HaltReason) }
  export interface Ledger { readonly limits: ScanLimits; readonly monthSpentBefore: number; record(usd: number): Promise<void> } // record persists via addSpend
  export const CHARS_PER_TOKEN_BOUND = 2; // input tokens ≤ ceil(chars / 2); pinned by a test
  export function worstCaseUsd(req: ModelRequest, model: ModelId): number; // input bound + req.maxTokens output, at max(price(model), most expensive PRICES entry if model unknown)
  export function isNoCredit(reply: Extract<ModelReply, { ok: false }>): boolean;
  export function budgetedClient(inner: ModelClient, ledger: Ledger, model: ModelId): ModelClient & { readonly spent: number; readonly calls: number };
  ```
  Behaviour: before a call, refuse with `throw new ScanHalted(...)` when `calls >= modelCalls` (`call_limit`), or `spent + reserved + worst > runUsd` (`run_limit`), or `monthSpentBefore + spent + reserved + worst > monthUsd` (`month_limit`). Otherwise reserve `worst`, call, release the reservation, add the real cost (`costUsd(reply.model ?? model, usage, false)`; unknown model id → most expensive price); a reply without usage keeps `worst` as spent. A failed reply where `isNoCredit` → throw `ScanHalted('no_credit')` after recording.
  `isNoCredit`: `status === 400 && errorType === 'invalid_request_error' && /credit balance/i.test(error)`; also `status === 402`. A test pins both shapes.

- [ ] **Step 1: Write failing tests:**
  - `'never passes the run limit with two calls in flight'`: limit $1.00, `worstCaseUsd` ≈ $0.6 for the request; start two calls at once; second throws `run_limit`; recorded total ≤ $1.00.
  - `'month limit counts spend before this run'`: `monthSpentBefore = 9.5`, month limit 10, worst 0.6 → `month_limit`.
  - `'the 151st call is refused'` with `modelCalls: 150`.
  - `'real cost replaces the reservation'` (fake reply with usage and `model: 'claude-sonnet-5-5'`).
  - `'a reply without usage counts its worst case'`.
  - `'unknown answering model is priced at the most expensive entry'`.
  - `'no credit stops the run'` and `isNoCredit` true/false cases.
  - `'input bound is ceil(chars / 2)'`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/worker/src/manual/budget.unit.test.ts` → FAIL.
- [ ] **Step 3: Implement** `budget.ts`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5:** Leave uncommitted; list changed files.

### Task 5: Scan progress events, halt, shared store path, per-competitor lock

**Files:**
- Modify: `apps/worker/src/scan.ts` (events, halt)
- Create: `apps/worker/src/scan-store.ts` (the body of `scanTarget` moved out of `night.ts`), `apps/worker/src/lock.ts`
- Modify: `apps/worker/src/night.ts` (use both), `apps/worker/src/record-scan.ts` (`manualScanId`), `apps/worker/src/cli.ts` (`SCAN_PARSER_MODEL`)
- Test: `apps/worker/src/scan.integration.test.ts` (extend), `apps/worker/src/lock.integration.test.ts`, `apps/worker/src/night.integration.test.ts` (extend)

**Interfaces:**
- Consumes: `ScanHalted`, `HaltReason` (Task 4).
- Produces:
  ```ts
  // scan.ts
  export type ListFailure = 'blocked' | 'geo_refused' | 'timeout' | 'layout_changed' | 'other';
  export type ScanEvent =
    | { kind: 'list_read'; listId: string; count: number }
    | { kind: 'list_failed'; listId: string; failure: ListFailure }
    | { kind: 'item_started'; index: number; total: number; name?: string }
    | { kind: 'item_unchanged'; index: number }
    | { kind: 'item_parsed'; index: number; kept: number; outOfScope: number }
    | { kind: 'item_failed'; index: number; failure: 'unreadable' | 'redirected' | 'parse_failed' }
    | { kind: 'halted'; reason: HaltReason };
  // ScanDeps gains: readonly onProgress?: (e: ScanEvent) => void | Promise<void>; readonly halt?: () => HaltReason | undefined;
  // ScanReport gains: readonly halted?: HaltReason;
  export function listFailureOf(errors: readonly string[]): ListFailure; // classifies fetch errors (HTTP 451 → geo_refused, 403/429 → blocked, timeout → timeout, extractor miss → layout_changed)
  // scan-store.ts
  export interface StoreOptions { readonly night: string; readonly jobId?: number; readonly manualScanId?: number }
  export function scanAndStore(client: ClientBase, deps: NightDeps & { parser: Parser; onProgress?; halt? }, target: ScanTarget, opts: StoreOptions): Promise<NightRun & { halted?: HaltReason }>;
  // lock.ts
  export function withCompetitorLock<T>(client: ClientBase, competitorId: string, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; busy: true }>; // pg_try_advisory_lock(hashtext('scan:' || id))
  // record-scan.ts: ScanRecord gains readonly manualScanId?: number, written to scan_runs.manual_scan_id
  ```
  `item_parsed.kept/outOfScope` need the parser report: `liveParser` returns `ParsedPromotion[]` (Parser contract unchanged); add an optional `onReport?: (r: ParseReport) => void` to `liveParser` opts, and `scanCompetitor` reads it through a per-item closure. Keep the `Parser` type unchanged.
  Halt: checked before each list and each item; a `ScanHalted` thrown by the parser sets `halted` and ends the loop; the report is incomplete with reason `halted: <reason>`.

- [ ] **Step 1: Write failing tests:**
  - `'emits list_read, item_started and item_parsed in order'` (test site, two casino promos, recorded parser).
  - `'an unchanged page emits item_unchanged and makes no parser call'` (second scan).
  - `'halt before the second item stops fetching and leaves the scan incomplete'` → `site.requests` has no request for item 2; `report.halted === 'stopped_by_you'`; nothing removed after `applyScan`.
  - `'a ScanHalted from the parser ends the scan with its reason'`.
  - `listFailureOf` unit cases.
  - lock: `'a busy competitor lock refuses a second scan'` (two clients).
  - night: `'a night job for a locked competitor fails with "a scan of this site is already running"'`; existing night tests still pass after the move to `scanAndStore`.
  - record-scan: `'manual scans carry manual_scan_id; night scans leave it NULL'`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project integration apps/worker` and `--project unit apps/worker` → new tests FAIL.
- [ ] **Step 3: Implement.** Move `scanTarget`'s body unchanged into `scanAndStore`, wrapped in `withCompetitorLock`; `runNight` calls it.
- [ ] **Step 4: Run** → PASS; `pnpm verify:s08` → PASS.
- [ ] **Step 5:** Leave uncommitted; list changed files.

### Task 6: Own website and documents into `own_promotions`

**Files:**
- Create: `apps/worker/src/manual/own-website.ts`, `apps/worker/src/manual/own-documents.ts`
- Test: `apps/worker/src/manual/own-website.integration.test.ts`, `own-documents.integration.test.ts`

**Interfaces:**
- Consumes: `scanCompetitor`, `applyScan`, `loadState`, `writeState`, `inTransaction`, `withCompetitorLock` (Task 5), `readDocument`, `uploadsDir` logic (read `BETPROMO_UPLOADS_DIR` the same way as `apps/web/src/uploads/store.ts`; import that file by relative path if it stays free of web-only imports, else copy the 3-line resolver and note why).
- Produces:
  ```ts
  export const OWN_WEBSITE_ID = 'own-website';
  export function ownWebsiteTarget(workspace: Workspace, websiteUrl: string): ScanTarget; // domain from the URL (lower-case, no leading www.), workspace.verticals, direct egress
  export function readOwnWebsite(client, deps: { fetchers; parser; clock; parserVersion; newId; onProgress?; halt? }, target: ScanTarget): Promise<{ complete: boolean; halted?: HaltReason }>; // identity state under OWN_WEBSITE_ID, then mirrorOwnWebsite, all in one transaction; no recordScan
  export function mirrorOwnWebsite(client, state: CompetitorState, now: Date): Promise<{ inserted: number; updated: number; deleted: number }>; // own_promotions source='website' = records with a promotion; update only when promotion JSON differs
  export type DocumentOutcome = { kind: 'read'; promotions: number } | { kind: 'already_read'; readAt: string } | { kind: 'failed'; reason: string } | { kind: 'halted'; reason: HaltReason };
  export function readOwnDocument(client, source: { id: string; ref: string; name: string; addedAt: string }, deps: { client: ModelClient; verticals: ReadonlySet<Vertical> }, now: Date): Promise<DocumentOutcome>; // sha256 of bytes; same as read_sha256 → already_read; else readDocument(capturedAt = added_at date); rows id 'doc-' + randomUUID(), source 'document', source_ref = source.id; sets read_at, read_sha256; one transaction
  ```

- [ ] **Step 1: Write failing tests** (databases `betpromo_s10f_own_website`, `betpromo_s10f_own_documents`):
  - `'own website promotions land in own_promotions, not in scan_runs or competitor screens'`: `scan_runs` row count 0, `scan_targets` has no `own-website`, `own_promotions` has the casino promo with `source = 'website'`.
  - `'own website ids stay the same over two runs'`.
  - `'a promotion missing from an incomplete own-website read stays'`.
  - `'an out-of-scope promotion is not stored'` (sports promo, verticals {casino}).
  - `'a CSV document is read once'`: first call `read` with N promotions, second `already_read`; zero model calls (fake client throws if called).
  - `'a TXT document uses the model client and stores its promotions'` (scripted client).
  - `'a failed document read stores nothing and keeps read_at NULL'`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5:** Leave uncommitted; list changed files.

### Task 7: Run executor, checks, and `pnpm worker:serve`

**Files:**
- Create: `apps/worker/src/manual/run.ts`, `apps/worker/src/serve.ts`, `scripts/dev-all.ts`
- Modify: `package.json` (`"worker:serve": "tsx apps/worker/src/serve.ts"`, `"dev:all": "tsx scripts/dev-all.ts"`), `apps/web/src/data/compliance-store.ts` (add `activeRuleCount`)
- Test: `apps/worker/src/manual/run.integration.test.ts`, `apps/worker/src/serve.unit.test.ts` (loop logic with injected deps)

**Interfaces:**
- Consumes: everything from Tasks 3–6; `recheckStale` and new `activeRuleCount(ruleset: Ruleset, jurisdictions: readonly string[]): number` from `compliance-store.ts` (imported by relative path, as `scripts/compliance/recheck.ts` does); `loadWorkspace`.
- Produces:
  ```ts
  export interface RunDeps { clock: Clock; launcher: BrowserLauncher; fetcherOptions?: FetcherOptions; model: ModelClient /* unguarded; run wraps it */; newId: () => string; tzOffsetMinutes: number; parserVersion: string; ruleset: Ruleset; uploadsDir: string }
  export function runManualScan(client, deps: RunDeps, run: RunRow): Promise<void>; // reads items in run order, writes steps, finishes the run
  export function serveLoop(deps: { client; runDeps: RunDeps; worker: string; pid: number; tickMs: number; signal: AbortSignal }): Promise<void>;
  ```
  Executor rules (spec §6.1–6.4):
  - Each item: skip with a `skipped` step when its learn outcome failed (`data.reason` = stored reason), when the site has no manifest (`not_learned`), or when the source no longer exists or is disabled (`not_in_setup`, Review Focus 5).
  - Halt source = `stop_requested` read from the run row before each item/page (`halt` callback reads a cached flag refreshed every page) OR `ScanHalted` from the budget guard. On halt: remaining read items get a `skipped` step with the halt reason; `compliance` and `comparison` still get their step (skipped, `run_ended`); run ends `stopped` with the reason.
  - Steps from `ScanEvent`s are written as they arrive: `item_started` creates an `in_progress` step, the matching `item_parsed` / `item_unchanged` / `item_failed` sets it `done` / `done` / `failed`.
  - `compliance`: `activeRuleCount(...) === 0` → `skipped` `{ reason: 'no_active_rules' }`; else `recheckStale` → `done` `{ checked }`.
  - `comparison`: `done` when `own_promotions` has ≥1 row and some listed competitor has an active record with a promotion; else `skipped` `{ reason: 'no_own_promotions' | 'no_competitor_promotions' }`.
  - Competitor `night` = worker local date; `manualScanId` = run id.
  - Spend: the guard's `Ledger.record` calls `addSpend`.
  - `serve.ts`: load `.env`, exit 2 without `ANTHROPIC_API_KEY` (same message as `cli.ts`); model = `anthropicClient({ effort: 'medium', model: SCAN_PARSER_MODEL })`; every `tickMs = 2000`: `heartbeat`, `failDeadRuns(now, 60_000)`, `claimQueued` → `runManualScan`. SIGINT during a run: set `stop_requested`, let the executor stop, then exit.
  - `dev-all.ts`: spawns `pnpm dev` and `pnpm worker:serve` with inherited stdio, kills both on SIGINT or when either exits.

- [ ] **Step 1: Write failing tests** (database `betpromo_s10f_run`, test site, scripted model with usage):
  - `'a run reads own website, then documents, then competitors, then checks'` → item step order and run `done`.
  - `'run limit stops reading, marks the rest skipped, keeps scans incomplete'` (limits `{ runUsd: 0.5 }`, worst case per call > 0.25) → run `stopped`, `end_reason = 'run_limit'`, `spent_usd ≤ 0.5`, nothing removed.
  - `'Stop while running ends after the page in hand'`.
  - `'no credit ends the run with no_credit'`.
  - `'compliance with no active rules is skipped, never done'`.
  - `'a competitor disabled after start is skipped as not in setup'` (Review Focus 5).
  - `'promotions of inactive verticals are not stored'`.
  - serve unit: `'claims a queued run, beats every tick, fails dead runs'` with injected store functions and fake clock.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; `pnpm verify:s08` still PASS.
- [ ] **Step 5:** Leave uncommitted; list changed files.

### Task 8: Web server side — start, learning reports, stop, run feed

**Files:**
- Create: `apps/web/src/data/manual-scan.ts` (server-only reads/writes over `apps/worker/src/manual/store.ts`)
- Modify: `apps/web/src/app/(app)/scan/actions.ts`
- Create: `apps/web/src/app/api/scan/run/route.ts`
- Test: `apps/web/src/data/manual-scan.integration.test.ts`

**Interfaces:**
- Consumes: Task 3 store, `scanLimits`, `loadWorkspace`, `loadCapture`.
- Produces:
  ```ts
  // data/manual-scan.ts
  export interface StartPreview { readonly toLearn: readonly { key: ItemKey; label: string }[]; readonly toRead: readonly { key: ItemKey; label: string }[]; readonly limits: ScanLimits; readonly monthSpent: number; readonly workerRunning: boolean; readonly refusal?: StartRefusal }
  export function startPreview(client, now: Date): Promise<StartPreview>; // items: own-website (if a website source exists), doc:<id> per document, competitor:<id> per listed competitor (loadCapture order), then compliance, comparison; learn = no site_manifests row for the domain
  export function startRun(client, now: Date): Promise<{ id: number } | { refused: StartRefusal }>; // refusal order: worker_not_running (no heartbeat in 15 s), month_limit (monthSpent ≥ monthUsd), already_running
  export interface RunFeed { readonly run?: RunRow; readonly steps: readonly StepRow[]; readonly workerRunning: boolean; readonly monthSpent: number; readonly recent: readonly RunRow[] /* last 5 ended */ }
  export function runFeed(client, afterStepId: number, now: Date): Promise<RunFeed>; // calls failDeadRuns(now, 60_000) first, so a dead worker's run ends even while no worker runs (spec §6.1)
  export function claimLearningDriver(client, runId: number, tabId: string, now: Date): Promise<boolean>; // lease on manual_scans.driver_tab / driver_seen_at: true when no driver, the driver is this tab, or it was seen > 5 s ago (Review Focus 1)
  // actions.ts (all check the session; arguments validated like S10d)
  export async function startScanAction(): Promise<{ id: number } | { refused: StartRefusal }>;
  export async function stopScanAction(runId: number): Promise<void>;
  export async function reportLearningProgress(runId: number, itemKey: string, tabId: string, lines: string[]): Promise<{ driver: boolean }>; // appends new recon_line steps (only lines beyond those stored); max 200 lines, each ≤ 500 chars
  export async function reportLearningOutcome(runId: number, itemKey: string, tabId: string, outcome: LearnOutcome): Promise<void>; // 'failed' stores the reason like S10d (competitor_learning / own_sources.last_failure, failureText); 'learned' clears it; 'skipped' (no extension, spec §6.2) stores nothing; then markLearned
  // route.ts: GET ?after=<stepId> → RunFeed as JSON; 401 without session; Cache-Control: no-store
  ```
  The existing `recordLearningFailure` / `clearLearningFailure` stay for their writes but are called from `reportLearningOutcome` only; the S10d auto-learning entry points go away in Task 9.

- [ ] **Step 1: Write failing tests** (database `betpromo_s10f_manual_scan`; the web integration tests use the same `freshDatabase` helper pattern as S10d's):
  - `'preview lists own website, documents and competitors in reading order with learn flags'`.
  - `'start is refused without a worker heartbeat'`, `'… at the month limit'`, `'… while a run is active'` (Review Focus 2).
  - `'a learning outcome stores the failure and queues the run after the last site'`.
  - `'a skipped learn item (no extension) stores no failure and the site is skipped in reading'`.
  - `'runFeed fails a running run whose worker heartbeat is older than 60 s'`.
  - `'only one tab drives learning'` (two tab ids within 5 s; second gets `false`; after 6 s the second gets `true`).
  - `'runFeed returns steps after the given id and the last 5 ended runs'`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project integration apps/web/src/data/manual-scan.integration.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5:** Leave uncommitted; list changed files.

### Task 9: The `/scan` screen

**Files:**
- Modify: `apps/web/src/app/(app)/scan/page.tsx`, `capture.tsx` (becomes the learning driver only while the run is `learning`), `capture-view.tsx`, `steps.ts`, `copy.ts`, `loading.tsx`
- Create: `apps/web/src/app/(app)/scan/run-view.tsx` (header, sections, history), `start-dialog.tsx`, `run-steps.ts` (pure: feed → blocks)
- Modify: `apps/web/src/app/(app)/scan/sources/*` (own source counts from `own_promotions`)
- Test: `run-steps.unit.test.ts`, `copy.unit.test.ts` (or extend the existing forbidden-claims test), `capture-view.unit.test.tsx`, `steps.unit.test.ts`

**Interfaces:**
- Consumes: Task 8 actions and `RunFeed`; Task 5 `ScanEvent` kinds; S10d `CompetitorBlock`, `SourcesBlock`, `settleRun`, `countMiss`, extension bridge.
- Produces:
  ```ts
  // run-steps.ts
  export interface RunBlock { readonly key: ItemKey; readonly section: 'own' | 'competitors' | 'checks'; readonly label: string; readonly detail?: string; readonly steps: readonly CaptureStep[] }
  export function runBlocks(feed: RunFeed, sources: CaptureSource[], competitors: CaptureCompetitor[]): RunBlock[]; // an item with no step yet → one 'waiting' step; words only from copy.ts
  export function runHeader(feed: RunFeed): { state: string; spend: string; month: string; calls: string };
  ```
  Copy to add (exact, owner-approved wording in spec §6 and §8): `SCAN_TITLE = 'Scan'`, `RUN_SCAN = 'Run scan'`, `RUN_NEW_SCAN = 'Run new scan'`, `START_SCAN = 'Start scan'`, `LEARNING_NEEDS_PAGE = 'Learning needs this page open. Reading does not.'`, `WORKER_NOT_RUNNING = 'The scan worker is not running. Start it with pnpm worker:serve.'`, `WAITING_FOR_WORKER = 'Waiting for the scan worker — it is not running.'`, `ALREADY_RUNNING = 'A scan is already running'`, `NOT_IN_SETUP = 'No longer in your setup'`, `NO_ACTIVE_RULES = 'Not checked — no active rules yet'`, `NEEDS_EXTENSION_SKIP = 'Skipped — needs the extension'`, `endReason(code, limits)` → `'Stopped — the $5 limit for one run was reached'`, `'Stopped — the $10 limit for this month was reached'`, `'Stopped — the limit of 150 model calls was reached'`, `'Stopped — the Claude API account has no credit left'`, `'Stopped by you'`, `'The scan stopped unexpectedly'`; one function per `ScanEvent` kind (e.g. `listRead(n)` → `'List read — 12 promotions'`, `readingItem(i, n, name)` → `'Reading promotion 4 of 12: "Weekly cashback"'`, `itemSummary(read, kept, none)` → `'Read 28 promotion pages · 9 with casino or live casino offers · 19 with none of your products'`). Money: `$` + two decimals; "—" for the month line when no run ever existed.

- [ ] **Step 1: Write failing tests:**
  - `'no run → one waiting step per source, nothing done'`.
  - `'item_started without an end is in progress; item_parsed makes it done'`.
  - `'a skipped item carries its reason'`; `'compliance with no active rules is skipped, not done'`.
  - `'header shows $0.00 for a run that spent nothing and — for the month with no run ever'`.
  - forbidden claims and `LOG_FORBIDDEN` over every new string and every event rendering.
  - `capture-view`: the empty view renders "Run scan"; the ended view renders "Run new scan".
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web/src/app/\(app\)/scan` → FAIL.
- [ ] **Step 3: Implement.** Page server-renders the first `RunFeed`; a client component polls `/api/scan/run?after=` every 1 s only while the run is active, and calls `router.refresh()` on the transition to an ended state. `capture.tsx` keeps its ping/recon/status loop but starts a site only when the run is `learning`, `claimLearningDriver` (via `reportLearningProgress`) says this tab drives, and the item's learn step is unsettled; Stop calls `stopScanAction`. When the run is `learning` and the extension is `missing` or `not_chrome` after the first ping round, the driver reports each unsettled learn item as `{ kind: 'skipped', reason: 'needs_extension' }`, so the run moves on (spec §6.2); the start dialog already listed those sites with the S10d install block. Remove the auto-start without a run and the per-site "Try again".
- [ ] **Step 4: Run** → PASS. Start `web-check` (port 3102) with `preview_start`, sign in, open `/scan`, screenshot the empty view (no extension message in the console before the click).
- [ ] **Step 5:** Leave uncommitted; list changed files.

### Task 10: E2e suite and acceptance wiring

**Files:**
- Create: `e2e/s10f/scan.spec.ts`, `e2e/s10f/seed.ts`, `apps/worker/src/test/serve-fake.ts` (test-only worker: scripted model with usage, `allowLocal`, `apps/worker/src/test/site.ts` site)
- Modify: `playwright.config.ts` (project `scan`, its own server on port 3103 with database `betpromo_e2e_scan`, plus the fake worker as a `webServer` entry), `db/e2e.ts` (create and migrate `betpromo_e2e_scan`), `scripts/verify/steps.ts` (S10f steps), `package.json` (`verify:s10f`)
- Create: `docs/phases/S10f-manual-scan.md`
- Modify: `docs/05-execution-plan.md` (row `S10f | Manual scan | both | S08, S10d, S11, S06 | pnpm verify:s10f | todo`, and one paragraph: S08a/S08b unchanged, owner decision 2026-11-30), `PROGRESS.md` (entry at the end)

**Interfaces:**
- Consumes: everything. The extension test double is S10d's `window.__betpromoExtension` init script.
- Produces: `pnpm verify:s10f` = typecheck, lint, format, browsers present, extension build, unit (`apps/web apps/worker packages/parser packages/domain tests/guards`), postgres up, migrate, integration (`apps/web apps/worker db`), `db:e2e`, e2e (`e2e/s10f --project scan`), then `pnpm verify:s03` and `pnpm verify:s08` (parser and worker changed).

- [ ] **Step 1: Write the e2e tests** (they fail until wiring exists):
  - `'empty view: Run scan, no extension message and no run row before the click'` (count `manual_scans` = 0; the test double records zero `recon` messages).
  - `'click → confirm → learning lines appear live → reading steps appear, none done early'` (assert a step is `in_progress` before the fake worker's next event; the fake model waits on a test-controlled gate).
  - `'worker not running → Run scan disabled with the command'` (stop the fake worker via its control endpoint, or seed a stale heartbeat).
  - `'run ended → Run new scan; reload shows the same log'`.
  - `'limit reached → the stop line with the $ amount'`.
  - Four states for `/scan`: default (ended run), loading (skeleton via `?delay=`), empty (no run), first-run (everything waiting).
- [ ] **Step 2: Run** `pnpm exec playwright test e2e/s10f --project scan` → FAIL, then wire config, seed and fake worker until it passes.
- [ ] **Step 3: Write the phase file, plan row and verify steps.**
- [ ] **Step 4: Run** `pnpm verify:s10f` → PASS. Then each done phase's acceptance, one by one, except S02 and the live S07 steps (they read real sites; ask the owner first). Record results.
- [ ] **Step 5:** Append the PROGRESS.md entry (format in AGENTS.md; status `todo` until the owner decides, as with S10b/S10d). Leave everything uncommitted; list changed files and tell the owner the first real-site run is their click (`pnpm dev:all`, then `/scan`).
