# S10b — Data screens: design

Date: 2026-11-30 · Phase: S10b (`docs/phases/S10b-data-screens.md`) · Status: draft for owner approval

## Intent

S10b builds the first four screens with real data behind them: dashboard (spec stage 09),
competitor detail (10), comparison and gaps (11) and compliance review (12). It is the first place
the product's value is visible: an operator sees their own promotions, the competitors' promotions
and where the competitors offer something they do not.

The screens are built on the S10a design system and honesty primitives, on the S04 identity data
(`competitor_promotions`, `scan_runs`) and on the S06 compliance engine.

Several things the screens need are not stored anywhere yet (the operator's profile, their own
promotions, a change history, compliance results). Owner decision, 2026-11-30 ("variant 1"): S10b
adds the missing tables. They stay empty until the phases that fill them (S10d onboarding, S11
uploads wired in S10d, S09 generation, S12 alerts) write to them; until then every screen shows its
honest empty state. Only the e2e seed fills them with test data.

## Goals

- Four screens, each with the four states the phase file requires: `default`, `loading`
  (skeletons), `empty`, `first-run` (no history).
- The tables the screens read, added by one new migration.
- `runNight` records every diff of a scan in the change log, in the transaction that saves the
  identity state.
- Coverage and gap logic as pure, unit-tested functions, by comparison row (`rowOf`), so S09 and
  S12 can use the same functions.
- Compliance results stored, never computed on a page load (owner decision, 2026-11-30).
- One function that checks an own promotion and stores the result, so S10d, S11 and S09 have a
  single write path.

## Non-goals

- Auth, sign-up, multiple workspaces, onboarding, capture UI (S10d).
- Writing own promotions from a website scan or an upload (S10d wires S08 and S11 into
  `own_promotions`).
- Sending alerts by email, the significance policy in production (S12).
- Generation and chat (S09, S10c), the landing page (S10e).
- Light mode, mobile, tablet (CLAUDE.md scope).

## Anti-goals

- A number where history does not exist yet. A zero in a history slot is a false claim (CLAUDE.md
  rule 6, design brief §7a).
- A rule that was not checked shown as passed, or left out (CLAUDE.md rule 7).
- Fabricated data in the app. A screen with no data shows its empty state; seed data exists only
  in the e2e setup (phase file "Stop if").
- A page load that costs a model call.
- A competitor promotion with a compliance flag or a "not assessed" row (owner decision,
  2026-11-27, `docs/decisions.md` "Compliance scope").

## Constraints

- CLAUDE.md rules 6, 7, 8 (only the operator's active verticals; MVP: `casino`, `live_casino`,
  and `multi` components count in both), rule 4 (components carry the logic; code computes the row).
- Design brief §7a outranks visual preference; §8 screens 11–14 carry the copy samples.
- The S10a primitives are the only implementation of each honesty convention (the S10a guard test
  fails on a second one).
- Desktop only, min-width 1280, dark only.
- The 3-competitor limit is configuration, not a constant in screen code.
- Naming: `ParsedPromotion` for the parsed object, `PromotionRecord` for a stored row (CLAUDE.md).

## Approaches

**Where screen data comes from** (owner picked option 1, 2026-11-30).

1. *Add the missing tables in S10b* (picked). Tables are empty until later phases fill them; the
   e2e seed fills them for tests. Cost: S10b touches the database and the worker.
2. *Read only what exists.* Less work, but the dashboard and the compliance screen would be empty
   for every user until later phases add storage, and those phases would then rework the screens.
3. *Interface and fixtures only, no database.* Fast now, rebuilt in S10d or S12.

**Compliance results: stored or computed on page load** (owner picked "stored", 2026-11-30).

- *Stored* (picked): a check runs when an own promotion is saved; the screen reads results. One
  model call per promotion at most; S09 needs the same table.
- *Computed on load*: works without a writer, but the 7 judgement rules would call the model on
  every page view, or would have to be skipped.

**How screens read the database** (agent's call). Next.js server components call a read layer in
`apps/web/src/data/`, the pattern already used by `apps/web/src/lib/db.ts` and
`manifest-intake.ts`. A separate HTTP API and client-side fetching were considered and dropped:
they add code and a second loading path with no user for it yet.

## Design

### Data model (one new migration, `0005_data_screens.sql`)

| Table | Holds | Written by |
|---|---|---|
| `workspace` | One row until S10d adds auth: name, own website (nullable), active verticals, licence jurisdictions, competitor limit (default 3) | e2e seed now; S10d onboarding |
| `own_promotions` | The operator's own promotions: id, source (`website` or `document`), source reference (URL or file name), `promotion jsonb` (a `ParsedPromotion`), added and updated timestamps | e2e seed now; S10d (website scan, S11 uploads) |
| `promotion_changes` | One row per `DiffItem`: competitor id, scan run id, night, promotion id, the diff as `jsonb`, recorded timestamp | `runNight` (this phase) |
| `compliance_results` | One row per checked own promotion: promotion id, observed-on date, ruleset version, the `ComplianceReport` as `jsonb`, checked timestamp | the check-and-store function (this phase) |

`scan_targets.domain` is the competitor's display name (the spec shows domains). No name column.

Active verticals (agent's call): `workspace.active_verticals` is the source of truth for the
screens. `scan_targets.active_verticals` stays the worker's copy, which S10d writes from the
workspace. Where a competitor's target does not include a workspace vertical, that competitor's
cells for it read "not scanned yet" (never "no casino", never an empty circle), so a mismatch
shows instead of hiding.

The competitor table reads `scan_targets` for the list; `competitor_promotions` for promotions;
the latest `scan_runs` row per competitor for "last scan" and status.

### Change log

`runNight` already gets `result.diffs` and `result.provisional` from `applyScan` and stores only
the diff count in `scan_runs.report`. It also writes each diff to `promotion_changes`, inside the
same transaction as `saveState`, so a failed night leaves neither the state nor its changes.

- **Baseline is not a change** (agent's call, following owner decision D2 of S05). On a
  competitor's first scan `applyScan` returns one `new` diff per promotion; the alert package
  (`buildChangeSet`, `before.pages.length === 0`) drops that scan. `runNight` applies the same
  test and writes nothing for it.
- **Provisional matches are stored with the change** (agent's call). A diff whose promotion is in
  `result.provisional` is stored with `provisional = { signature, score }` (null when not
  provisional), so the
  activity panel can show it as §7a requires.
- **What counts as one change** (agent's call). Dashboard counts and the activity panel use the
  same significance filter as the overnight alert (`packages/alert`, `isSignificant`,
  `DEFAULT_POLICY`), and count changed promotions, not diff items, so the dashboard and the
  email never disagree. The log keeps every raw diff; the filter is applied on read.

### History rule (em-dash)

A competitor "has history" when it has at least two complete scans (`scan_runs.complete`). Before
that, every value derived from changes (Changes 7d, deltas, the activity panel) renders through
`HistoricValue` with no value, which shows an em-dash and "first scan". Values that do not depend
on history (Your promos, Tracked, Your gaps, Flags) work on day one, as in spec stage 09.

Partial history (agent's call): when some competitors have history and others do not, Changes 7d
counts only the competitors with history and its caption names how many ("2 of 3 competitors").
When none has history, it is an em-dash.

### Provisional matches in the activity panel

Design brief §7a (decision 40) is mandatory: a provisional match shows "same, changed", is marked
provisional, and offers confirm and reject inline. The panel uses the S10a `ProvisionalMatch`
primitive. Confirm and reject are server actions that call the existing `confirmMatch` /
`rejectMatch` from `packages/identity` inside `inTransaction`, then mark the stored change as
decided (agent's call: this is the one write the screens do, and it is required by §7a).

### Absent vertical

A competitor is absent from a vertical when its latest complete scan returned zero promotions with
a component in that vertical (spec stage 11). Before any complete scan, the vertical is unknown,
not absent: the cell shows "not scanned yet" text, not "no casino". `multi` components count as
present in every active vertical.

How it is read (agent's call): the current identity state is not "what the latest complete scan
returned" (it keeps `pending_removal` records and list-only records with no parsed promotion). So
`runNight` adds a per-vertical count to `scan_runs.report` for each scan: promotions with a
component in each active vertical, plus a count of items whose vertical is unknown (no parsed
promotion). A vertical is absent only when the latest complete scan counted zero in it **and**
zero unknown items; with unknown items it stays "unknown", never "no casino".

The spec's "mark absent and stop looking" is not built: a competitor's absent verticals are still
read every night (cheap, and operators launch new verticals). Out of scope, noted for S12.

### Coverage and gaps (`packages/compare`, pure functions)

- Input: the operator's active verticals, own promotions, competitor promotions per competitor,
  and each competitor's absent verticals.
- **A coverage cell is a comparison row plus a reward form** (owner decision, 2026-11-30,
  option B). The matrix line is `rowOf(component.logic)` + `component.logic.reward_form`, shown as
  "Deposit offer · free spins", "Deposit offer · cash", and so on. No new classification:
  `reward_form` is already one of the four ratified logic answers (G10). This is a display and
  gap grouping only; the comparison row itself and `docs/logic-taxonomy.md` do not change.
  Option A (rows only) was rejected: it reports no gap when a competitor pays free spins for a
  deposit and the operator pays only cash, and it makes the phase file's welcome-package test
  prove nothing.
- A line is covered by a party when any component of any of its promotions, in that vertical, has
  that row and that reward form. Components count, not whole promotions: the free-spins part of a
  welcome package covers "Deposit offer · free spins" even though its match part is "Deposit
  offer · bonus" (phase file; spec stage 11). This replaces the phase file's "component types"
  wording, which predates gate G10.
- A component with no stated `reward_form` covers its row line with the form "not stated"; such a
  line never creates a gap for the operator and never fills one (agent's call: an unstated answer
  is absent, CLAUDE.md rule 2). Components in `unclassified` or `no_matching_row` cover no line;
  each table shows how many such components each party has, so they are visible, not dropped.
- `reward_form: mixed` is its own line (agent's call); it is not split into parts.
- A gap is a line in a vertical that at least one present competitor covers and the operator does
  not. Absent competitors are excluded from the count, and the summary line names them
  ("bet365 excluded, no casino product").
- Not covered by either option, noted for later: terms-level gaps such as "wager-free cashback"
  (wagering = 0 is a term value, not a logic answer).
- A dual-vertical operator gets one table per vertical, never a blended list.
- No own promotions at all: the comparison shows "nothing to compare against yet", and "Your gaps"
  on the dashboard is an empty state, not a number (spec stage 09).

### Compliance

`checkOwnPromotion(promotion, workspace)` (in `apps/web/src/data/` or a small server module) calls
`checkPromotion` from `packages/compliance` with the workspace jurisdictions and the bundled
ruleset, and stores the report in `compliance_results`. It takes an optional judge; with all rules
`pending` (gate G5) no judge is reached. The compliance screen reads stored results only:

- one flag card per `breach`: rule id, citation link, severity, detail;
- one `NotAssessedRow` per `not_assessed` result and per jurisdiction whose coverage is
  `not_covered` or `partial`, with its reason (e.g. "rules pending review", "rules not yet
  covered");
- own promotions with no stored result yet show as "not checked yet", never as passed.

Today every UKGC and MGA rule is `pending`, so the screen shows not-assessed rows for every held
jurisdiction and no flags. That is the correct output until G5.

Stale results (agent's call). `Ruleset` has no version today. S10b adds one: a content hash of the
loaded rules and category map (`rulesetVersion(ruleset)` in `packages/compliance`). Each stored
result keeps the hash and the jurisdictions it was checked against. A result whose hash or
jurisdictions differ from the current ones is shown as "not checked yet" (never as its old
flags or as passed), and the dashboard's Flags KPI does not count it. A re-check runs from a CLI
command (`pnpm compliance:recheck`, checks every own promotion whose result is stale or missing);
S10d calls the same function when the workspace jurisdictions change, and G5 adds it to its steps.

### Screens

| Route | Screen | Content |
|---|---|---|
| `/dashboard` | 09 | KPI strip (Your promos, Tracked, Your gaps, Flags, Changes 7d), competitor table (domain, verticals, last scan, status), activity panel from `promotion_changes`. Exactly as many rows as competitors, up to the configured limit; no sorting or paging (spec stage 09) |
| `/competitors/[domain]` | 10 | Promotion table with vertical badges (colour plus text label), comparison row per component, row expands to extracted fields beside `raw_text`, link out to the source page |
| `/compare` | 11 | One coverage matrix per active vertical: lines = comparison row · reward form, columns = You + each competitor; `AbsentVertical` cells; gap summary line |
| `/compliance` | 12 | Flag cards and not-assessed rows for own promotions only |

"Status" in the competitor table: `Active` when the latest scan is complete and recent, `Stale`
when it is older than the configured threshold or incomplete. The threshold is configuration.

Every screen has `loading.tsx` with skeletons only (no spinner), and its `empty` and `first-run`
states drawn from real empty tables, not from flags in the code.

### Tests

- Unit (`packages/compare`): the welcome-package fixture covers both "Deposit offer · bonus" and
  "Deposit offer · free spins"; a competitor's free-spins deposit offer against an operator's
  cash-only one is a gap; absent competitors excluded from gaps; dual-vertical split; `multi`
  counts in both verticals; unstated reward form never makes or fills a gap; unclassified
  components counted, not dropped; no own promotions gives "nothing to compare".
- Unit (read layer): history rule (0, 1, 2 complete scans; partial history), absent vertical (no
  complete scan, complete with zero, complete with zero but unknown items, complete with some),
  stale status, stale compliance result (hash or jurisdictions changed).
- Integration (Postgres): `runNight` writes one `promotion_changes` row per diff, none for a
  competitor's first scan, provisional diffs marked, and none when the transaction fails;
  per-vertical counts in `scan_runs.report`; confirm/reject updates identity state and the stored
  change; migration applies on an empty database.
- e2e, four states × four screens, from an e2e seed per state; first-run dashboard has no digit in
  any history slot; "no casino" competitor excluded and named in the summary; an uncovered
  jurisdiction renders a not-assessed row (asserted present); every flag has a rule id and a link
  that resolves; every coloured badge has a text label.

## Left to the builder

- Exact column types, indexes and constraint names in the migration.
- Where `checkOwnPromotion` lives (web server module or a package), as long as there is one.
- How the e2e seed is loaded (SQL file or script) and how e2e switches between seeds per state.
- The stale-status threshold default.
- Component structure inside each screen, within the design brief.
