# 05 — Execution plan

The build, phase by phase, for an agent to execute.

- **Strategy and reasoning:** `docs/04-build-plan.html`. That document explains *why* this order. This one is *what to do*.
- **Protocol:** `AGENTS.md`. Read it before starting anything.
- **Journal:** `PROGRESS.md`.
- **What needs a person:** `docs/HUMAN-GATES.md`.

Phase ids match `docs/04-build-plan.html`, with one deliberate difference: the frontend is split finer here, into `S10a`–`S10e`, and the order inside it is by **data availability**, not by user journey. Mapping: `S10c` here is doc 04's `S10d` (generation screens), `S10d` here is doc 04's `S10c` (onboarding), and `S10e` (landing) is split out of it.

---

## Ownership

| | Meaning |
|---|---|
| **agent** | Executable unattended. Tests derive from the specification |
| **human** | Requires a person. The agent prepares scaffolding and stops at the gate |
| **both** | Agent builds, a person must supply an observation or an artifact partway |

---

## Phase table

| Phase | Name | Owner | Depends on | Acceptance | Status |
|---|---|---|---|---|---|
| `S00` | Foundation and verify harness | agent | — | `pnpm verify:s00` | `done` |
| `S01` | Domain model, capture tool, fixture corpus | both | S00 | `pnpm verify:s01` | `done` |
| `S02` | Cascade probe | human | S01 | `pnpm verify:s02` | `done` |
| `S03` | Parser and taxonomy | agent | S01, S02 | `pnpm verify:s03` | `done` |
| `S03b` | Parser accuracy: live acceptance run | both | S03 | `pnpm verify:s03b` | `blocked` |
| `S04` | Identity and diff engine | agent | S03 | `pnpm verify:s04` | `done` |
| `S05` | Alert composition, headless | agent | S04 | `pnpm verify:s05` | `done` |
| `S06` | Compliance engine | agent | S03 | `pnpm verify:s06` | `done` |
| `S07` | Extension: reconnaissance and manifest | both | S02, S03 | `pnpm verify:s07` | `done` |
| `S08` | Server-side fetcher and schedule | agent | S02, S04, S07 | `pnpm verify:s08` | `done` |
| `S08a` | Night scheduler | agent | S08 | `pnpm verify:s08a` | `pending` |
| `S08b` | Nightly runs on real sites | both | S08, S08a | `pnpm verify:s08b` | `pending` |
| `S09` | Generation and scoped chat | agent | S03, S06 | `pnpm verify:s09` | `done` |
| `S10a` | Design system and honesty primitives | agent | S00 | `pnpm verify:s10a` | `done` |
| `S10b` | Data screens | agent | S10a, S04, S06 | `pnpm verify:s10b` | `done` |
| `S10c` | Generation screens, chat, export, settings | agent | S10a, S09 | `pnpm verify:s10c` | `done` |
| `S10d` | Onboarding, auth, capture UI | agent | S10a, S07, S08 | `pnpm verify:s10d` | `done` |
| `S10e` | Landing page | agent | S10b, S10c, S10d | `pnpm verify:s10e` | `todo` |
| `S10f` | Manual scan | both | S08, S10d, S11, S06 | `pnpm verify:s10f` | `done` |
| `S10g` | Real AI chat | agent | S10c | `pnpm verify:s10g` | `done` |
| `S10h` | Line page | agent | S10c, S10g | `pnpm verify:s10h` | `todo` |
| `S10i` | Money layer | agent | S10h | `pnpm verify:s10i` | `todo` |
| `S11` | Document parsing | agent | S03 | `pnpm verify:s11` | `done` |
| `S12` | Alerts in production | agent | S05, S08b, S10b | `pnpm verify:s12` | `todo` |
| `S13` | Launch gate | both | everything | `pnpm verify` | `todo` |

`pnpm verify` runs every phase whose **Status** is `done`, in table order, and stops at the first failure. It runs at the end of **every** phase, not only at the end.

Status values: `todo` · `done` · `blocked` · `pending`. `pending` means the owner put the phase
on hold: an agent never starts it, and its UI shows as "soon". S06 was `pending` from 2026-11-16;
the owner restarted it on 2026-11-27 ("Yes, start S06") and it is `done`, so S09 and S10b no
longer wait for it. S08b is `pending` (owner decision,
2026-11-16): the nightly runs on real sites wait for gate G6 and a proven parser (S03b), so S12
waits too; S08 itself builds and tests the fetcher against a local fixture server only. S08a
(split from S08 on 2026-11-27, owner decision; `pending` from 2026-11-30, owner decision) holds the scheduler work left after S08: old
nights' jobs, the `--night` check and the unattended night start, which the owner installs in S08b.

S10d is `done` by owner decision (2026-11-30) after `pnpm verify:s10d` and each done phase's
acceptance passed one by one (S02 and S07's live steps not run, as for S10b).

S10f (manual scan, owner decision 2026-11-30) adds "Run scan" on `/scan`: one run learns the
sites not learned yet in the browser, reads the operator's own sources and every competitor with
a separate worker process (`pnpm worker:serve`), within strict spending limits, and checks and
compares. It is for runs the operator starts by hand only: S08a and S08b stay `pending` and gate
G6 stays open. Its acceptance is offline (a test-only worker with a scripted model and a local
site); the first run on real sites is the owner's own click. See `docs/phases/S10f-manual-scan.md`.
S10f is `done` by owner decision (2026-12-01) after `pnpm verify:s10f` and the full `pnpm verify`
(offline, every done phase) both passed on 2026-12-01.

S10h (line page, owner decisions 2026-12-02) replaces the `/compare` drawers and the `/generate`
screens with one page per comparison line: tabs for the operator's and each competitor's promotions
on the line (with why each sits there), the line's draft, and an AI chat about the whole line that
can edit the draft or, after a discussed change, create it. `/compare` lists gap lines first, tinted.
It supersedes decision 31 for the screens; decision 32 holds. See `docs/phases/S10h-line-page.md`
and `docs/superpowers/specs/2026-12-02-line-page-design.md`.

S10i (money layer, owner decisions 2026-12-03) prices each casino promotion component whose stated
terms allow it: value per player (the operator's cost), break-even wagering, headline against
value, as ranges over an RTP assumption. Every promotion card has one money line; the line page's
calculator prices every promotion on the line under one set of assumptions (RTP range, average
deposit, players, take-up), compares each value with the draft in neutral arrows, exports CSV, and
applies tried values to the draft the chat's way (decision 32 amended). Plain code, no AI; a term
the promotion does not state is never filled in. Stored RTP of named games and a chat money tool
come later. See `docs/phases/S10i-money-layer.md` and
`docs/superpowers/specs/2026-12-03-money-layer-design.md`.

S10g (real AI chat, owner decisions C1–C10, 2026-12-01) replaces the rule-based answers of the
chat on `/generate/[id]` with Claude Sonnet 5.5: the reply streams, the steps of the turn show while
it runs, and a change still goes into the promotion only as a typed patch through `applyPatch`,
checked again at once. Chat spend has its own day and month limits, apart from the scan limit; past
a limit, or with no key on the server, the rule-based chat answers and the screen says so. Its
acceptance is offline (the e2e web server plays a scripted model); the first live turn is the
owner's own click. See `docs/phases/S10g-ai-chat.md` and
`docs/superpowers/specs/2026-12-01-ai-chat-design.md`.

S09 and S10c are `done` (2026-12-01) after `pnpm verify:s09`, `pnpm verify:s10c` and the full
`pnpm verify` passed. Owner decisions for both: the own-rules editor (five mechanical rule kinds)
was built first, out of S10c; the generator and the chat interpreter are deterministic, with no
model call (design `docs/superpowers/specs/2026-12-01-own-rules-and-generation-design.md`).

S10b is `done` by owner decision (2026-11-30) after `pnpm verify:s10b` and each done phase's
acceptance passed one by one; the full `pnpm verify` was not run because S07's live G4 step
(`manifest check`) reads the real sites and fails until the owner refreshes the same-day lists.

S03 is split in two (owner decision, 2026-11-27). `S03` is the parser as code: every task and
owed test in `docs/phases/S03-parser.md`, and the `ParsedPromotion` contract that S04, S06, S09
and S11 build on. `S03b` is the accuracy gate: the live acceptance run and the ratified S03
thresholds, unchanged. Accuracy work goes on in S03b without holding back the phases that need
only the contract. S03b is `pending` because the live run costs money and runs only on the owner's
go; it must be `done` before S13 (launch gate), and S08b waits for it.

A phase is set to `done` only after its acceptance command and the full `pnpm verify` both pass (`AGENTS.md`, "The loop").

---

## Ratified thresholds

Gate **G7**. These are a proposal until a human confirms them. Once confirmed they are frozen and the agent may never change them — see `AGENTS.md` rule 2.

| Phase | Threshold | Confirmed |
|---|---|---|
| S03b | field-level accuracy ≥ 90% | ☑ 2026-11-14 |
| S03b | type classification accuracy ≥ 95% — superseded by G10 | ☑ 2026-11-14 |
| S03b | `raw_text` coverage = 100% | ☑ 2026-11-14 |
| S03b | fields populated that the source does not state = 0 | ☑ 2026-11-14 |
| S03b | truncation on the longest fixture = 0 | ☑ 2026-11-14 |
| S03b | the active subset scores higher than the full 43 on the same fixtures (a miss is recorded as a finding) — superseded by G10 | ☑ 2026-11-14 |
| S03b | row accuracy ≥ 95% | ☑ 2026-11-14 (G10) |
| S03b | evidence traceability = 100% | ☑ 2026-11-14 (G10) |
| S04 | diffs on an unchanged page = 0 | ☑ 2026-11-14 |
| S04 | diffs on one known change = exactly 1 | ☑ 2026-11-14 |
| S04 | byte-identical output across 10 repeat runs | ☑ 2026-11-14 |
| S07 | acquisition completeness ≥ 95% vs human count, on each of the 4 live sites | ☑ 2026-11-16 |
| S07 | a recorded manifest re-reads a site to the same promotion count 5 times in a row | ☑ 2026-11-16 |
| S07 | item-page coverage = 100%: every listed promotion that has its own page has that page in the manifest; a promotion with no own page is recorded as such, never skipped | ☑ 2026-11-16 |
| S07 | exactly one implementation of the manifest format | ☑ 2026-11-16 |
| S08 | `ssr` and `endpoint` resources fetched with zero browser launches | ☑ 2026-11-16 |
| S08 | a new promotion on the list page appears in the following run | ☑ 2026-11-16 |
| S08b | 7 consecutive unattended nightly runs against the 4 corpus sites (adjarabet.am, totogaming.am, vbet.am, daznbet.fr) | ☑ 2026-11-16 |
| S11 | spreadsheet fixture read exactly as its expected.json (every promotion, component and field value; raw_text excluded) | ☑ 2026-11-27 |
| S11 | live PDF run: information only, no threshold | ☑ 2026-11-27 |
| all | e2e covers 4 states × 19 screens | ☐ |

S03 and S04 confirmed by the project owner on 2026-11-14 (the S03 rows gate `S03b` since the split
of 2026-11-27); S07, S08 and S08b on 2026-11-16. The
e2e row is still a proposal.

S11 rows confirmed by the project owner on 2026-11-27 (design docs/superpowers/specs/2026-11-27-s11-document-parsing-design.md).

**Ground-truth corrections (S03).** The corpus is AI-drafted (`fixtures/PROVENANCE.md`), so a
field the parser fills that `expected.json` lacks may be a drafting miss, not an invention. Such a
field may be added to `expected.json` only when the page states it, with the sentence quoted in
the drafting log, and only after the owner approves that specific correction. Corrections never
touch a threshold; changing ground truth to pass a test without that approval is falsifying the
result (`AGENTS.md` rule 2).

**Added 2026-11-16 by the project owner:** a correction may also remove a field the owner decided
the parser never writes, or reshape components to an owner-ratified boundary rule. Each such
change is listed one by one in `fixtures/PROVENANCE.md` with the decision date and the page
sentence of what was removed or reshaped, so a reader can see what the corpus stopped measuring.
The scorecard reports how many never-written fields the gate dropped ("not written by rule");
that count is reported, not gated: "invented 0" does not mean the model wrote nothing extra.

**MVP scope for S03 (owner decision, 2026-11-27).** The MVP enables only the casino and live
casino products (`docs/decisions.md`, "MVP product scope"). S03 corpus runs parse with the
active verticals `casino`, `live_casino` and `multi`, and the scorecard measures only components
in those verticals. The thresholds above do not change. Fixtures whose components are all in other
verticals stay in the corpus with their ground truth, outside the MVP measurement. The prompt is
the same for every operator, but the gate drops components outside the active verticals before
validation and repair, so a run with other verticals is not an MVP run: earlier recordings are
stale for this scope, and it needs new runs. On the corpus of 2026-11-27 the MVP measures 23 of 51 components, on 9 of 24 promotion
pages; adding ground truth for more casino pages (the item pages captured in S07, D14) is advised
before the S03 acceptance run.

---

## Stack

Decided. Do not re-litigate.

- **TypeScript everywhere**, pnpm workspaces monorepo
- **Postgres** — `jsonb` carries components, `game_contribution`, `known_fingerprints`
- **Next.js + React + Tailwind + shadcn/ui**, dark only, desktop only, min-width 1280
- **Vitest** unit/integration/corpus · **Playwright** e2e
- **Chrome MV3** extension
- Model ids live in exactly one module (`CLAUDE.md` rule 9)

### Workspace layout

```
apps/web            Next.js app
apps/worker         fetcher, queue, schedule; Playwright as the last cascade tier
apps/extension      Chrome MV3
packages/domain     schemas, 43 types, the single models module
packages/manifest    resource manifest format — shared by extension and worker
packages/parser     extraction, no UI
packages/identity    matching ladder, diff engine
packages/compliance  templates, rule loader
packages/alert       change → email rendering
tools/capture       dev-only page snapshot tool. Never bundled into the product
fixtures/           frozen corpus. expected.json is read-only for agents
```

---

## Order in one line

```
S00 → S01 → [S02 human] → S03 → S04 → S05 → S06 → [S07 both] → S08 → [S08b both]
    → S09 → S10a → S10b → S10c → S10d → S10e → S11 → S12 → S13
```

`S10a` has no dependency beyond `S00` and may be pulled earlier if a human-gated phase is blocking. It is the only phase permitted to jump the queue, and only for that reason.
