# Manual scan improvements (owner requests, 2026-12-01)

Follow-ups from the first real manual scan (run 1: stopped on the $5 run limit, $3.00 recorded vs
$1.56 in the Anthropic console, three promotions "could not be understood"). Owner-approved in the
conversation; executed natively (one final review), e2e updated but not run (owner: "update the
test but don't run").

## Part A — worker

**A1. Call log.** Every model call of a manual run is stored in a new table `manual_scan_calls`
(migration `0008_scan_calls.sql`): run, item key, time, answering model, the four usage token
counts, our cost, `worst_case` (a failure without usage counted at its worst case), HTTP status and
error text. The budget guard (`apps/worker/src/manual/budget.ts`) passes the call to
`Ledger.record`; `run.ts` writes the row next to `addSpend`. Worker only: the web never reads it.
Purpose: compare our spend with the console line by line.

**A2. Failure reasons.** A page that fails (`item_failed`) carries its reason in the event
(`detail`, worker only). `run.ts` stores it in `manual_scan_failures` (same migration): run, item
key, page index, time, reason. Steps keep codes only (run.ts rule: no error text in steps), so the
page never shows the text.

**A3. Consensus crash.** `packages/parser/src/consensus.ts`: when both passes name a promotion but
no component pairs (different rows), the promotion is dropped (listed in `dropped`) instead of
`parsePromotion` throwing on an empty `components`. `extractPromotions` reports how many of the
first pass's promotions were dropped whole (`ParseReport.unsure`). In `scan.ts`, a page with any
promotion dropped this way is a failed page with the new code `not_sure`, also when its other
promotions agreed (so a page is never stored without one): not stored, no D11 key (read again next
scan), scan incomplete (nothing removed, decision 39). The web shows "— the AI was not sure about
this promotion". A document with an unsure promotion is not read either
(`packages/documents/src/prose-parse.ts`), so it is read again next run.

## Part B — /scan page

**B4. Plain words.** The scan copy shown to users names no command, worker or API vendor:
`WORKER_NOT_RUNNING`, `WAITING_FOR_WORKER`, `WORKER_RUNNING`, the `no_credit` lines, the
`worker_stopped` line.

**B5. Progress.** A step in progress shows a turning loader (lucide `LoaderCircle`, `animate-spin`,
no `data-spinner`); the page-load rule "skeletons, never spinners" is untouched. The S10a guard
`tests/guards/ui-spinner.unit.test.ts` allows it in the run log only (owner decision, recorded in
`docs/decisions.md`). While a run reads, the header shows
"Reading <site> — promotion i of n", a thin progress bar for that site and the time the run has
been running; the block being read has an accent border.

**B6. Order.** Inside a source block the newest line is first, so the line being read is on top.
Finished promotion lines (done) are folded into one summary line ("17 promotions done · Show all");
failed, skipped and in-progress lines stay visible.

**B7. One scroll.** The page scrolled as well as `main`: absolutely positioned `sr-only` labels in
`main` were placed against the page. `main` is now `relative`, so only `main` scrolls. App-wide.

## Tests

Unit: consensus (no component pairs → dropped, no throw), extract (`unsure`), scan (`not_sure` page
not stored), budget (call entry), run (calls and failures stored), copy (no technical words),
run-steps (order, fold, progress). E2e `e2e/s10f/scan.spec.ts` updated for the new order and fold,
not run.
