# S10f — Manual scan ("Run scan" on /scan): design

Status: approved by the owner (2026-11-30). Owner request of 2026-11-30.
Sources: `docs/superpowers/specs/2026-11-30-s10d-onboarding-design.md` (S10d, decisions O3/O4),
`docs/phases/S08-fetcher.md`, `docs/phases/S08b-nightly-runs.md`, `docs/phases/S11-documents.md`,
`docs/HUMAN-GATES.md` (G5, G6), `docs/design-brief.md` §7a.

## 1. Intent

After onboarding nothing runs (O3, O4). The owner has no schedule yet (S08a and S08b are
`pending`) and may never set one up, so the product needs a way to scan **by hand**: one button on
`/scan` that learns any site not learned yet, reads every source (the operator's own website and
documents, and every competitor), checks the operator's own promotions and points to the
comparison. Every step is shown live, in plain words, and nothing looks done before it is.

This is also the first time the product reads real sites and spends model money from the UI, so
it carries hard spending limits and a confirmation before every run.

## 2. Owner decisions (2026-11-30)

| # | Decision |
|---|---|
| M1 | `/scan` shows an empty view with a **"Run scan"** button after onboarding. Nothing runs before the click. After any run the button reads **"Run new scan"** and is always there. |
| M2 | A run reads **real sites** from the owner's Mac (`direct` egress). This is a new phase, **S10f**, for manual runs only. **S08a and S08b stay `pending`** (no schedule, no 7-night measurement). Gate G6 is not resolved by this; geo-blocked sites fail with their reason. |
| M3 | **Spending limits**, set in `.env`, defaults: **$5 per run, $10 per calendar month, 150 model calls per run.** A confirmation dialog before every run shows the sites, the month's spend so far and the limits. A run stops before it would pass a limit and says so. If the Claude API account runs out of credit, the run stops and says that. |
| M4 | **Model:** a new role `SCAN_PARSER_MODEL = MODELS.sonnet` in `packages/domain/src/models.ts`, used for scans. `PARSER_MODEL` (Opus, the S03b accuracy gate) does not change. |
| M5 | **Run model:** the click writes a run row; a separate long-running worker process, `pnpm worker:serve`, takes it and writes every step to the database; the page reads the steps every second. A heartbeat tells the page whether the worker is running. `pnpm dev:all` starts the web app and the worker together. |
| M6 | **One scan per competitor at a time**, also between a manual run and a night run (a lock in the database). |
| M7 | **Own sources are read too** (this replaces O4): the operator's website is learned with the extension and read like a competitor's site; uploaded documents are read with S11's `readDocument`; then own promotions are checked for compliance and the comparison is pointed to. |
| M8 | **One run record, owned by the server** (approach A, §3). Learning in the browser reports each site's outcome to the server; the worker part starts when learning has settled. |
| M10 | **A small change to `packages/parser` is allowed** (answer to the builder check): a successful `ModelReply` carries the `model` that answered (the server-side fallback can answer with another model); a failed one carries the HTTP status and the API error type next to the message; `ParseReport` carries how many promotions the gate dropped as outside the active verticals. Reading logic does not change. `parserVersion` changes, so every page is parsed once more; no real site has been read yet, so this costs nothing in practice. S03's own acceptance must pass again. |
| M11 | **Limits are strict:** a run never spends past a limit; it may stop earlier than the limit because of the reserve (§6.5). |
| M12 | **Bug fix first:** `apps/worker/src/live-parser.ts` ignores `report.failed`, so a failed model call is stored as "0 promotions" with its D11 key, skipped as unchanged afterwards, and a complete scan can then remove real promotions (against decision 39). A failed parse becomes an item failure. This is S10f's first task, with a regression test first; it also changes the night run (S08), whose acceptance runs again. |
| M9 | Products: only the operator's active verticals (casino, live casino in the MVP) are stored. Where a site's list cannot tell a promotion's vertical before reading it (vbet.am's single "all" list), every page is read and paid for, and the parts outside the active verticals are dropped before storage. The log says how many were dropped. |

O3 ("no real scan after create") and O4 ("own promotions wait, no model call") are replaced by
M1–M9 for runs the operator starts by hand. Creating a project still starts nothing.

## 3. Approaches considered

| Topic | Options | Chosen | Why |
|---|---|---|---|
| Who starts the scan | A: job row + long-running worker · B: Next.js spawns a process per click · C: scan inside Next.js | A | A survives a dev-server restart, reuses the queue's claim and stale-recovery pattern, and is the same worker S08a will use later. B dies with the dev server and needs its own lock anyway. C pulls Playwright into the web app and cannot run on a serverless host. |
| Who owns the run | A: one server-side run record, learning reported by the page · B: the page orchestrates learning in memory, only reading is a server job · C: one job per source, no run | A | A gives one honest log that survives a reload and a closed tab, and a run to hang the per-run limit on. B loses the learning log on reload and leaves no record when the tab closes mid-learning. C has nothing to attach "$0.84 of $5 this run" to. |
| Reading phase | ad-hoc runner · reuse `scanCompetitor` and the identity engine | reuse | Same code as the night run: same D11 skip, health, completeness and "only a complete scan removes" (decision 39). |
| Own website storage | a `scan_targets` row · identity state under a reserved id, no target row | reserved id | A target row would show the own site as a competitor on every S10b screen. |

## 4. Goals, non-goals, anti-goals

**Goals**
- Empty `/scan` with "Run scan"; nothing runs before the click (no extension message, no run row).
- One click → confirm → learn every unlearned site (own website and competitors, one at a time,
  in the browser) → read own website, then documents not read yet, then competitors (worker) →
  compliance on own promotions → a comparison line. Every step live, plain words.
- "Run new scan" always present after a run; it retries sites whose learning failed.
- Hard limits per run and per month; a refusal before any limit is passed.
- One run at a time; one scan per competitor at a time (manual and night).
- The run log stays readable after reload, in a new tab, and on another day (last run).

**Non-goals**
- The schedule (S08a), the 7-night measurement (S08b), egress other than `direct` (G6).
- Re-learning a site that is already learned (a "learn again" control). A manifest that no longer
  covers the operator's verticals shows the scan's own reason.
- Settings for sources or competitors after onboarding (S10c), the spreadsheet column-mapping UI,
  alert emails (S12), several runs in parallel, scanning several sites at the same time.
- Accuracy claims: Sonnet's accuracy on the corpus is not measured (S03b runs on Opus).

**Anti-goals** — the work fails even if it runs, when:
- anything calls the model, opens a site or writes a run without a click and a confirmation;
- a run spends past a limit, or the month's spend is shown lower than it was;
- a step shows done, or a count shows a number, before the worker has written it (rule 6, §7a);
- a promotion of an inactive vertical is stored (rule 8);
- the own website appears as a competitor anywhere;
- an incomplete read removes a promotion (decision 39);
- compliance shows a green tick or "passed" while no rule was active (rule 7);
- any copy promises timing ("daily", "overnight", "in minutes", …, S10d §7 list).

## 5. Constraints from the project

- S10d capture screen today starts learning by itself (`capture.tsx`); this changes to "only
  inside a run". `steps.ts`, `copy.ts`, the extension bridge and its e2e test double are reused.
- The web app must not import the worker package (Playwright, parser); it imports single worker
  files by relative path only where they have no such imports (as S10d does with `targets.ts`).
- `runNight` is night-only (slots in 02:00–05:00); `scan_jobs` has `UNIQUE (competitor_id,
  night)`. Manual runs do not use `scan_jobs`.
- `scanCompetitor` has no progress output today.
- `anthropicClient` already accepts `model`; replies carry `usage` but not the answering model,
  errors are flattened to a string (`HTTP <status>: <message>`, `ok: false`, never thrown), and the
  gate drops inactive-vertical promotions without a count. M10 adds those three. `costUsd` and
  `PRICES` are in `models.ts`.
- `extractPromotions` runs its `ITEM_PASSES = 2` passes at the same time (`Promise.allSettled`):
  two calls are in flight per page.
- `checkOwnPromotion` / `recheckStale` exist (`apps/web/src/data/compliance-store.ts`); UKGC and
  MGA rules are `pending` until G5, and no internal rules exist before S10c.
- Light theme, desktop only, skeletons not spinners, `shadow-card` only, S10a primitives.

## 6. The run

### 6.1 States

```
          click + confirm
               │
               ▼
 learning ──(every site to learn settled)──▶ queued ──(worker claims)──▶ running ──▶ done
    │                                          │                           │
    └── Stop ──▶ stopped                        └── Stop ──▶ stopped         ├── Stop ──▶ stopped
                                                                           ├── limit / no credit ──▶ stopped
                                                                           └── worker died ──▶ failed
```

- When nothing needs learning, the run is created `queued`.
- **One active run** (`learning`, `queued` or `running`) at a time, enforced by a partial unique
  index. A second start is refused with "A scan is already running".
- **Stop** (one control, both phases): in `learning` the current site finishes (the extension has
  no cancel), no next site starts, no reading happens, the run ends `stopped`. In `queued` it ends
  at once. In `running` the worker finishes the page in hand, makes no further model call or
  fetch, applies what it has as an **incomplete** scan (nothing removed), marks the rest
  "Not read — stopped by you", and ends `stopped`.
- **Worker died** (`running` and no heartbeat for 60 s): the next worker start, or the page's
  read, marks the run `failed` with "The scan stopped unexpectedly". It is **not** restarted by
  itself: a restart spends money again unasked.

### 6.2 Learning (browser, extension)

- Sites to learn: the own website (when one was given at setup and it has no `site_manifests`
  row) and every listed competitor without one, own website first, then competitors by domain.
  A site whose last learning failed **is** tried again: the click is the operator's request.
- The page drives the extension exactly as S10d does (one site at a time, `recon` then
  `recon_status` every second, lost-run and redirect rules of `settleRun`). Each tick it sends the
  run's new log lines to the server (`reportLearningProgress`), and on the end the outcome
  (`reportLearningOutcome`: learned, or failed with the plain reason). The server stores the lines
  as steps, stores a failure where S10d does (`competitor_learning.last_failure`; for the own
  website the new `own_sources.last_failure`), clears it on success, and moves the run to `queued`
  when the last site to learn has settled.
- A failed or unlearned site is **skipped** in the reading phase with its reason; the others are
  read. Without the extension (or outside Chrome), the dialog says which sites need it, with the
  S10d install block; the operator can still start: those sites are skipped with
  "Needs the extension". (Builder: the exact layout.)
- Only one browser tab drives learning: a tab takes the lease (`driver_tab`) when no tab has
  reported in the last 5 s; other tabs show the same log without starting the extension.
- Leaving the page: learning pauses; the run stays `learning`. Back on `/scan` the page resumes it
  (the S10d `sessionStorage` run id resumes a live recon; otherwise the next unsettled site starts).
  The copy says so: "Learning needs this page open. Reading does not."

### 6.3 Reading (worker)

Order inside a run, one source at a time:

1. **Own website** (if learned): `scanCompetitor` with a target built in code —
   `competitor_id = 'own-website'` (reserved; `saveTarget` refuses ids without the `c-` prefix
   today, keep it so), the website's domain, the workspace's verticals, `direct` egress. The scan
   goes through the identity engine (`applyScan`, `writeState`) so each own promotion keeps one
   id across runs (rule 5). It does **not** call `recordScan` (no `scan_runs`, no
   `promotion_changes`: those are competitor history). Then `own_promotions` rows with
   `source = 'website'` are made to match the identity records of `own-website` whose
   `promotion` is not NULL (id = the identity id; insert, update `promotion` and `updated_at`
   when changed, delete only records the identity engine no longer has).
2. **Documents** not read yet: `readDocument` with the scan model, the workspace's verticals and
   the upload date. A document is read once: `own_sources.read_at` and `read_sha256` are set after
   success, and a later run says "Already read on <date>" for a file with the same bytes. Each
   `DocumentPromotion` becomes an `own_promotions` row, `source = 'document'`, `source_ref` = the
   source id, id assigned once (`doc-` + random UUID). A failed read stores nothing for that file
   and says why.
3. **Competitors** (enabled, at most the workspace limit, by domain — as the screens list them),
   each with the per-competitor lock (§6.5): `scanCompetitor` → `applyScan` → the same
   transaction as `scanTarget` in `night.ts` (state, health, `recordScan` with `night` = the
   worker's local date and `manual_scan_id` = the run). Factor that body out of `night.ts` so both paths share it.
4. **Compliance**: `recheckStale` (no model call). If no rule is active for the workspace's
   jurisdictions, the step is **skipped** with "Not checked — no active rules yet", never done.
   Otherwise: done, "Checked N of your promotions — open Compliance" (counts from what it wrote).
5. **Comparison**: no computation in the worker (S10b screens compute on read). Done with
   "Comparison updated — open Comparison and gaps" when at least one own promotion and one
   competitor promotion exist after the run; otherwise skipped with the missing side as reason.

A source that is skipped (not learned, failed, stopped, limit) never blocks the next one, except
the limits and Stop, which end the reading.

### 6.4 Steps the page shows

`scanCompetitor` gains an optional `onProgress(event)` callback (no change in behaviour without
it). Events (typed, no prose in the worker):

| Event | Data |
|---|---|
| `list_read` | list id, promotions found (only for a complete list) |
| `list_failed` | list id, plain reason class (blocked, geo-refused, timeout, changed layout, other) |
| `item_started` | index, total, promotion name if known |
| `item_unchanged` | index — same text as last time, no model call (D11) |
| `item_parsed` | index, promotions kept, promotions dropped as other products (`ParseReport`, M10) |
| `item_failed` | index, reason class |
| `limit_reached` | which limit |
| `scan_applied` | complete or not, reasons count |

The worker stores each as a `manual_scan_steps` row (kind + data + state). **All words are in the
web app** (`scan/copy.ts`), so the forbidden-claims and `LOG_FORBIDDEN` tests cover them. The
extension's learning lines are already plain language and are stored as text.

A step's state comes only from what the worker or the extension wrote: `in_progress` while
started and not ended, `done` / `skipped` / `failed` when written. The per-source summary line
after reading, e.g. "Read 28 promotion pages · 19 read this time: 9 with casino or live casino
offers, 10 without · 9 unchanged since the last scan", is computed from the stored events, never
estimated; with no page read this time (all unchanged) the offer counts are left out. A page that
kept no promotion says "none of your products" only when the parser left at least one out as
another product; otherwise "no promotion of your products was read from this page" (final review
ruling, 2026-12-01). A list card whose own page held only other products is not stored
(rule 8).

Header of a run: state, "$0.84 of $5 this run · $3.10 of $10 this month", model calls
"41 of 150". Before a run has spent anything the amounts read "$0.00" (a real zero — the
run exists and spent nothing); with no run ever, the month line shows "—".

### 6.5 Limits and locking

- `BETPROMO_SCAN_RUN_LIMIT_USD` (default 5), `BETPROMO_SCAN_MONTH_LIMIT_USD` (default 10),
  `BETPROMO_SCAN_MAX_MODEL_CALLS` (default 150). Read by the web app (dialog, refusal) and the
  worker (enforcement), both from the repo-root `.env` (the web app loads only its `BETPROMO_*`
  keys, never overriding a variable already set). The run row stores the limits it started with.
- **Budget guard**: a `ModelClient` wrapper in the worker used for every model call of a run
  (website, documents, competitors). After each reply it adds `costUsd(reply.model, usage,
  false)` to the run (a model id outside `PRICES` is priced at the most expensive entry) and
  writes `spent_usd` and `model_calls` to the run row. **Strict (M11).** Before each call it
  computes the call's worst-case cost: input tokens bounded from the request text (system + user
  + schema; at most one token per UTF-8 byte, pinned in a test) plus
  `maxTokens` of output, at the requested model's price or the most expensive price, whichever is
  higher. It holds that amount as a reservation while the call is in flight (two passes run at the
  same time) and refuses the call when spent + all reservations + this call's worst case would pass
  the run limit or the month limit, or when calls started reach the call cap. On the reply the
  reservation is replaced by the real cost (`costUsd(reply.model, usage, false)`, M10; a model
  outside `PRICES` is priced at the most expensive entry). A failed call with no usage: an API
  error answer with an HTTP status (4xx, 429, 529 — refused before any work, not billed) counts
  $0 and releases its reservation; a failure without a status (network error, an error in the
  middle of the stream, a thrown call) keeps its reservation as spent (honest upper bound; final
  review ruling, 2026-12-01). A refusal throws a typed error, and every later call of the run is
  refused with the same reason; the worker ends the reading as in Stop, with "Stopped — the next
  model call could have passed the $5 limit for one run" (or the month / calls wording). A run
  may therefore stop below the limit; the copy never says how close it came unless from stored
  numbers.
- Month spend = sum of `spent_usd` of manual runs started in the current calendar month, worker's
  local time. Night runs are not counted (they are `pending`; S08a must add theirs).
- **No credit**: a failed reply whose status and error type (M10) say the credit balance is too
  low ends the reading with "Stopped — the Claude API account has no credit left". A unit test
  pins the recognised shape. Any other model failure is an item failure (M12), not a stop.
- **Start refusal** (server action): an active run exists; the month limit is already reached;
  the worker is not running (no heartbeat in the last 15 s) — the dialog shows
  "The scan worker is not running. Start it with `pnpm worker:serve`." and the button is disabled.
- **Per-competitor lock**: `pg_try_advisory_lock` on a key derived from `competitor_id`, held for
  one competitor's scan, in both the manual path and `runNight`. A busy lock skips that competitor
  with "A scan of this site is already running" (manual) or fails its job with the same reason
  (night).

### 6.6 Worker process

`pnpm worker:serve` (`apps/worker/src/serve.ts`): loads `.env`, refuses to start without
`ANTHROPIC_API_KEY` (exit 2, as `cli.ts`), then every 2 s: upserts its heartbeat, fails runs of a
dead worker (§6.1), claims the oldest `queued` run with `FOR UPDATE SKIP LOCKED` and runs it.
Ctrl+C after a claim: stop as in Stop, then exit. `pnpm dev:all` runs `pnpm dev` and
`pnpm worker:serve` together and stops both on Ctrl+C (a small node script; no new dependency).
`worker:night` switches to `SCAN_PARSER_MODEL` too, so the two paths store comparable reads
(builder's call, §10).

## 7. Data

Migration `0007_manual_scan.sql`:

```sql
CREATE TABLE manual_scans (
  id bigserial PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('learning','queued','running','done','stopped','failed')),
  created_at timestamptz NOT NULL,
  started_at timestamptz,               -- worker claim
  claimed_by text,                      -- '<worker>:<pid>' of the worker that claimed it (dead-worker check)
  finished_at timestamptz,
  stop_requested boolean NOT NULL DEFAULT false,
  limits jsonb NOT NULL,                -- {run_usd, month_usd, model_calls} at start
  spent_usd numeric(10,4) NOT NULL DEFAULT 0,
  model_calls integer NOT NULL DEFAULT 0,
  end_reason text,                      -- reason code for stopped / failed (words live in the web app)
  driver_tab text,                      -- the browser tab that drives learning (one tab only)
  driver_seen_at timestamptz
);
CREATE UNIQUE INDEX manual_scans_one_active ON manual_scans ((true))
  WHERE status IN ('learning','queued','running');

-- One row per source in the run, in reading order.
CREATE TABLE manual_scan_items (
  run_id bigint NOT NULL REFERENCES manual_scans (id) ON DELETE CASCADE,
  item_key text NOT NULL,               -- 'own-website' | 'doc:<own_sources.id>' | 'competitor:<id>' | 'compliance' | 'comparison'
  position integer NOT NULL,
  learn boolean NOT NULL,               -- the site is learned in this run
  PRIMARY KEY (run_id, item_key)
);

CREATE TABLE manual_scan_steps (
  id bigserial PRIMARY KEY,
  run_id bigint NOT NULL REFERENCES manual_scans (id) ON DELETE CASCADE,
  item_key text NOT NULL,
  phase text NOT NULL CHECK (phase IN ('learn','read','check')),
  kind text NOT NULL,                   -- an event kind of §6.4, or 'recon_line'
  data jsonb NOT NULL,
  state text NOT NULL CHECK (state IN ('in_progress','done','skipped','failed')),
  at timestamptz NOT NULL
);
CREATE INDEX manual_scan_steps_run ON manual_scan_steps (run_id, id);

CREATE TABLE worker_heartbeat (
  worker text PRIMARY KEY,              -- one row per worker process name
  pid integer NOT NULL,
  seen_at timestamptz NOT NULL
);

-- Which manual run wrote a competitor scan; NULL for night runs. S08b measures nights only.
ALTER TABLE scan_runs ADD COLUMN manual_scan_id bigint REFERENCES manual_scans (id);

ALTER TABLE own_sources
  ADD COLUMN last_failure text,         -- website learning, as competitor_learning
  ADD COLUMN last_attempt_at timestamptz,
  ADD COLUMN read_at timestamptz,       -- documents: read successfully
  ADD COLUMN read_sha256 text;
```

"Waiting" is not stored: an item with no step yet is waiting, derived on read.

The page polls `GET /api/scan/run` (session required) every second while a run is active: the
latest run, its items, and steps after a given step id. No polling when no run is active.

## 8. Screens

`/scan` (title "Scan", was "Your first scan"):

| State | What it shows |
|---|---|
| No run ever (default after onboarding) | One card: what a scan does in 3 lines (learn new sites in your browser, read your sources and competitors, check and compare), the limits, **"Run scan"**. Own sources and competitors listed below, each "Not read yet". No learning starts. |
| Confirm dialog | Sites to learn (and which need the extension), sources to read, "This run may spend up to $5. This month: $3.10 of $10.", worker state. Buttons "Start scan", "Cancel". |
| Run active | Header (state, spend, calls, Stop). Sections "Your promotions", "Competitors", "Checks", each source a block with its steps, as in the sketch below. "Learning needs this page open. Reading does not." |
| Run ended | The same log, frozen, with the end line (done / stopped + reason / failed + reason), **"Run new scan"**, and links to Dashboard, Comparison and gaps, Compliance. |
| Worker not running | A notice with the command; "Run scan" disabled. During a `queued` run: "Waiting for the scan worker — it is not running." |
| Loading | Skeletons. |

```
Scan                                                    [Run new scan]
Running · $0.84 of $5 this run · $0.84 of $10 this month · 12 of 150 calls   [Stop]

Your promotions
  Your website · mysite.com/promotions
    ✓ Learned
    ✓ List read — 12 promotions
    ● Reading promotion 4 of 12: "Weekly cashback"
  terms.pdf
    ○ Waiting for its turn

Competitors
  vbet.am
    ✓ Learned
    ○ Waiting for its turn
  adjarabet.am
    ✓ Already learned
    ○ Waiting for its turn

Checks
    ○ Compliance — waits for reading to finish
    ○ Comparison — waits for reading to finish
```

Earlier runs: a short list under the log (date, outcome, spend), last 5. The S10d "Try again"
button goes away (Run new scan retries), and so does the page-level learning without a run.
`/scan/sources` shows own sources' counts from `own_promotions` once read (`—` "not read yet"
before). The dashboard line "Finish setting up your scan" stays.

## 9. Tests

- **regression first (M12)**: a model failure on an item page makes that item failed, stores no
  D11 key for it, and a complete-looking scan with that failure removes nothing.
- **unit**: budget guard (never passes a limit with two calls in flight, worst-case bound,
  failed call keeps its reservation, unknown model price, month sum); parser reply carries the
  answering model, the error status and type, and the dropped-vertical count (M10), no-credit recognition, event → words for every event kind, step state from stored
  events (nothing done without its event), forbidden claims and `LOG_FORBIDDEN` over the new copy,
  run state transitions.
- **integration** (local Postgres, local fixture site, recorded or fake `ModelClient`, never a real
  site or the real API): start refuses with an active run, at the month limit and without a
  heartbeat; learning outcomes move the run to `queued` after the last site; the worker claims one
  run; own website scan writes `own_promotions` and no `scan_runs`; ids stay the same over two
  runs; a document is read once; Stop and limit both end with an incomplete scan that removes
  nothing; a busy advisory lock skips a competitor (manual and night); a dead worker's run ends
  `failed` and is not restarted; promotions of inactive verticals are not stored.
- **e2e**: empty view, no extension message and no run row before the click; confirm → learning
  via the extension test double → steps appear live; worker (fake model, local fixture site)
  → reading steps appear, none done early; worker not running → disabled button with the command;
  run ended → "Run new scan"; limit reached view; reload mid-run shows the same log. Four states
  (default, loading, empty, first-run) per S10d §5.5.
- No test hook may be reachable in a production build (the S10d hardening list already names one).

Acceptance: `pnpm verify:s10f` (typecheck, lint, format, unit, integration, db, e2e), offline.
The first run on real sites is the owner's own click, not part of `verify`.

## 10. Builder's calls already made (flagged for the owner)

- `scan_runs.manual_scan_id` marks manual scans, so S08b's 7-night measurement and the alert can
  leave them out.
- Phase id `S10f`, depends on S08, S10d, S11, S06; owner `both` (the real-site run is the owner's).
- Own website uses the reserved identity id `own-website`, no `scan_targets` row, no `scan_runs`.
- `own_promotions` mirrors the identity records of `own-website` that have a parsed promotion.
- A document is read once per file (same bytes = not read again).
- A site whose learning failed is retried on the next run; already learned sites are not re-learned.
- Stop is one control for both phases and ends the run.
- A dead worker's run is failed, not restarted.
- The month limit counts manual runs only.
- `worker:night` uses `SCAN_PARSER_MODEL` too.
- Starting is refused when the worker is not running.
- Last 5 runs listed; older ones stay in the database.

## 11. Left to the builder

Component structure and file names; the exact wording of lines not quoted here (under S10d §7);
where Stop and the links sit; how `pnpm dev:all` is written; how the e2e worker gets its fake model
and fixture site without a production hook; how the `night.ts` body is factored.

## 12. Risks

- **Accuracy is unmeasured.** Sonnet has not been run against the S03b gate, and S03b itself has
  not passed on Opus. Screens will show real data from an unproven parser.
- **Real sites.** Geo-refusal (G6) and anti-bot blocks fail a list with its reason; nothing works
  around them.
- **Cost estimate** (not measured): first run of vbet.am + adjarabet.am ≈ $1.5–2 on Sonnet, worst
  case ≈ $3–4; later runs read only changed pages.
- The open S10b race (confirm/reject during a scan) is not fixed here; the lock in §6.5 only stops
  two scans of one competitor.
- `/api/extension/manifest` is still open without a session (S10d hardening list).
