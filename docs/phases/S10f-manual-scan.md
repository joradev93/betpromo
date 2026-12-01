# S10f — Manual scan

> **Owner decisions, 2026-11-30** (M1–M12, `docs/decisions.md`, "Manual scan").
> - `/scan` shows "Run scan" after onboarding; nothing runs before the click. After a run the button reads "Run new scan" and is always there.
> - A run learns every site not learned yet (own website and competitors, in the browser, with the extension), reads the own website, the documents not read yet and every competitor (worker), checks the own promotions and points to the comparison. Every step is shown live; nothing looks done before it is.
> - Real sites from the owner's machine (`direct` egress), with strict limits from `.env`: $5 per run, $10 per calendar month, 150 model calls per run. A confirmation before every run.
> - Scans use `SCAN_PARSER_MODEL` (Sonnet); the S03b gate stays on `PARSER_MODEL` (Opus).
> - A separate worker process (`pnpm worker:serve`) runs the reading; `pnpm dev:all` starts the web app and the worker together.
> - This replaces S10d's O3 and O4 for runs the operator starts. S08a and S08b stay `pending`; gate G6 is not resolved by this.
>
> Spec: `docs/superpowers/specs/2026-11-30-manual-scan-design.md` · Plan: `docs/superpowers/plans/2026-11-30-manual-scan.md`

**Owner:** both (the agent builds; the first run on real sites is the owner's own click) · **Depends on:** S08, S10d, S11, S06 · **Blocks:** nothing

Screen: `/scan` (title "Scan"): the empty view with "Run scan", the confirm dialog, the live run log by section ("Your promotions", "Competitors", "Checks"), the ended run with "Run new scan" and links, the earlier runs. `/scan/sources` shows each own source's stored promotions once read.

## Read first
- The spec above, §6 (the run), §7 (data), §8 (screens), §9 (tests)
- `docs/decisions.md` — "Manual scan", "MVP product scope", decision 39
- `docs/design-brief.md` §7a (honesty conventions)
- `docs/phases/S10d-onboarding.md` — the extension bridge, the learning log and its test double

## Tasks
- [ ] M12 first: a failed model call on an item page is an item failure, never "0 promotions" with a D11 key (regression test first; it changes the night run too)
- [ ] M10: a model reply carries the answering model, a failure its HTTP status and API error type; `ParseReport` counts promotions dropped as other products
- [ ] Run store and migration `0007_manual_scan.sql`: one active run, items, steps, heartbeat, `scan_runs.manual_scan_id`, own-source read state
- [ ] Budget guard: strict run, month and call limits with in-flight reservations; no credit stops the run
- [ ] Progress events from `scanCompetitor`; the per-competitor lock in the manual path and the night run
- [ ] Own website (reserved identity id `own-website`, no `scan_targets` row, no `scan_runs`) and documents read once (same bytes are not read again)
- [ ] Run executor and `pnpm worker:serve` (heartbeat on its own timer, dead-worker check, one worker process); `pnpm dev:all`
- [ ] Web side: start (and its refusals), Stop, learning reports from one driving tab, the feed `/api/scan/run`
- [ ] The `/scan` screen, the confirm dialog and `/scan/sources` counts; every word in `scan/copy.ts`
- [ ] E2e suite with a test-only worker; `pnpm verify:s10f`

## Tests owed
- **unit:** budget guard (never passes a limit with two calls in flight, worst-case bound, failed call keeps its reservation, unknown model price, month sum); parser reply fields (M10); no-credit recognition; event → words for every kind; nothing done without its event; forbidden claims and `LOG_FORBIDDEN` over the new copy
- **integration:** start refusals (active run, month limit, no heartbeat); learning outcomes move the run to `queued`; one claim per run; own website writes `own_promotions` and no `scan_runs`; stable ids over two runs; a document is read once; Stop and a limit leave an incomplete scan that removes nothing; a busy lock skips a competitor (manual and night); a dead worker's run is failed and not restarted; inactive verticals are not stored
- **e2e** (`e2e/s10f/scan.spec.ts`, project `scan`, port 3103, database `betpromo_e2e_scan`): no extension message and no run before the click; confirm → learning lines live → reading steps live, a page in progress before the next event and nothing done early; reload mid-run shows the same log; worker not running → the button is disabled with the command; run ended → "Run new scan", reload shows the same log, unchanged pages are not read again; the month limit stops the run with the `$` amount and no call is made; a failed learning and a missing extension skip the site with the reason; Stop while learning starts nothing more; four states (default, loading, empty, first-run)
- No test reads a real site or calls the Claude API. The e2e worker (`apps/worker/src/test/serve-fake.ts`) runs the real worker loop with a scripted model and a local site on 127.0.0.1; it never loads `.env`, refuses any database but `betpromo_e2e_scan`, and no product file imports it (`tests/guards/fake-worker-isolation.unit.test.ts`)

## Acceptance
```
pnpm verify:s10f
```
It ends with `pnpm verify:s03` and `pnpm verify:s08` again: the parser (M10) and the worker (M12, the shared competitor scan, the lock) changed.

Known on 2026-12-01: `verify:s03`'s corpus step fails on 10 alert snapshots in `fixtures/alerts` that are still dark-themed (the renderer is light since commit 2352075). This predates S10f; the owner decides whether to re-record them.

The first run on real sites is not part of `verify`: it is the owner's own click (`pnpm dev:all`, then `/scan`).

## Stop if
- A limit would be passed, or a step would show done (or a number) before the worker stored it — never work around the guard or the honesty rules.
- A `packages/parser` change beyond M10 seems needed (ask the owner; S03b).
- A real site or the real API would be reached from a test.
