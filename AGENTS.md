# AGENTS.md — how to build BetPromoAI

You are building this project **one phase at a time**. This file is the protocol.
Read it in full before touching anything.

`CLAUDE.md` outranks this file. This file outranks a phase file. A phase file outranks your judgement.

---

## Read order, every single session

1. `CLAUDE.md` — non-negotiable rules.
2. This file.
3. `PROGRESS.md` — what is done, what failed last time, what is blocked.
4. `docs/05-execution-plan.md` — the phase table.
5. The file in `docs/phases/` for the phase you are about to do.

Then pick **the first phase** in the table whose status is not `done` or `pending` (on hold by the owner) and whose dependencies are **all** `done`. Do that phase. Only that phase.

---

## The loop

```
pick phase
  → read its phase file completely
  → read the context documents it lists
  → do its tasks in the listed order
  → write the tests it owes
  → run its acceptance command
      fail → fix → run again  (max 3 attempts, then STOP, see below)
  → run the FULL regression: pnpm verify
      fail → you broke an earlier phase. Fix it. This phase is not done.
  → append an entry to PROGRESS.md
  → commit
  → next phase
```

**A phase is done only when both its own acceptance command and the full regression pass.**

---

## Hard rules

These exist because the failure mode of an autonomous agent is not "gets stuck" — it is "convinces itself it is finished".

1. **Acceptance is a command, not an opinion.** Never write "done" because the code looks right. The phase file names a command. It exits 0 or the phase is not done.

2. **Never lower a threshold to make a test pass.** Accuracy thresholds, coverage gates and timeouts are ratified by a human. If you cannot reach a threshold, STOP and record it. Changing the number is falsifying the result.

3. **Never skip, `.skip`, `.only`, or comment out a test to get a green run.** A phase with skipped tests is not done.

4. **Ground truth is read-only.** `fixtures/**/expected.json` is written by a human and is the truth. If a corpus test fails, **the code is wrong, not the fixture**. If you are convinced a fixture is genuinely wrong, STOP and write a `blocked` entry naming the fixture and the disagreement. Never edit it.

5. **Tests come from the specification, not from the implementation.** Never write a test by running the code and asserting whatever it printed. That tests that the code does what it does. Derive the expectation from the spec document, then make the code satisfy it.

6. **Never invent a compliance rule.** (`CLAUDE.md` rule 1.) Every flag carries a rule id and a citation loaded from the ruleset data files. If it cannot be cited it cannot be flagged. You do not have opinions about gambling regulation.

7. **Never infer promotion data.** (`CLAUDE.md` rule 2.) Populate only what the source explicitly states. Omit unknown fields entirely — no `null`, no `0` as filler.

8. **Never edit the locked specification.** These files are read-only for you:
   `docs/01-v1-specification.html`, `docs/02-promotion-taxonomy.html`, `docs/03-compliance-rules.html`, `docs/decisions.md`, `docs/promotion-identity.md`, `docs/compliance-rules.md`, `docs/design-brief.md`, `docs/04-build-plan.html`.
   If the spec is ambiguous or appears wrong, STOP and record the question. Do not resolve it yourself.

9. **Never fabricate a human-gated result.** Some phases require a person — real competitor sites, a browser, hand-written ground truth, a compliance reviewer. See `docs/HUMAN-GATES.md`. For those you may prepare scaffolding, scripts and empty structures, but you must **stop at the gate**. Never invent fixture content, never fake a probe verdict, never mock a real site's response and record it as a real observation.

10. **One phase per commit.** Message format: `S03: parser — acceptance green`. Commit only when the phase is done.

11. **Three strikes.** If the same acceptance command fails three times, STOP. Write a `blocked` entry naming what you tried and what you believe is wrong. Do not thrash.

12. **Never start the next phase to "make progress" while the current one is blocked.** Blocked means stop and wait for a human.

---

## Test policy

Every phase owes tests. The phase file says which. Layers:

| Layer | Runs against | Tool | Rule |
|---|---|---|---|
| **unit** | pure functions, no network, no DB | Vitest | Fast. Every branch of every rule template, every tier of the matching ladder |
| **integration** | Postgres, queue, HTTP fetcher | Vitest + local Postgres | Real database, no mocks of our own code |
| **corpus** | frozen fixtures in `fixtures/` | Vitest | The accuracy gates. Ground truth is read-only |
| **e2e** | the running app in a browser | Playwright | Every screen, every state listed in the design brief |

Rules that apply to all layers:

- **No network in unit, integration or corpus tests.** Ever. A test that reaches a real competitor site is not a test, it is a probe.
- **Deterministic.** No `Date.now()` or `Math.random()` inside assertions. Inject clocks and seeds.
- **A test asserting a §7a honesty convention is never deleted or weakened.** These are product requirements, not style.
- **Every bug you fix gets a regression test first**, reproducing it, before the fix.

### Frontend e2e specifically

The design brief requires **four states for every screen**: `default`, `loading`, `empty`, and where applicable `first-run` (no history). The e2e suite must cover all four for all 19 screens. A screen with only its default state tested is not done.

---

## PROGRESS.md

Append one entry at the end of every phase — done, failed or blocked. Never rewrite an earlier entry. Never delete history. Format:

```markdown
## S03 — Parser and taxonomy — 2026-08-26 04:12
Status: done
Acceptance: `pnpm verify:s03` → PASS (field 92.4%, type 96.1%, raw_text 100%)
Regression: `pnpm verify` → PASS (S00–S03)
Built: content reduction, active-subset scoping, structured extraction, chunking
Tests: 34 unit, 6 corpus
Notes: chunking triggers above 18 promotions on one page
Open questions: none
```

For a blocked entry, `Status: blocked`, and say exactly what a human must do to unblock it.

---

## Stop and wait for a human when

- A phase is marked **HUMAN** or **HUMAN-ASSISTED** in the plan and you have reached its gate.
- The same acceptance failed three times.
- You would have to edit a locked spec document to proceed.
- You would have to edit a fixture's `expected.json` to make a test pass.
- You would have to lower a ratified threshold.
- The spec is ambiguous on something that changes behaviour — especially anything `CLAUDE.md` marks "ask, do not guess".
- Anything touching gambling regulation is unclear. A confident wrong answer here is worse than a stopped build.

When you stop: write the `blocked` entry, commit what is genuinely complete and green, and end the session cleanly. Do not leave the tree broken.

---

## What you may always do without asking

- Write code, tests and fixtures' **structure** (never their ground-truth content).
- Add dependencies that the phase file names.
- Refactor within a phase's own packages, as long as the full regression stays green.
- Improve error messages, logging and developer scripts.
- Add a note to `PROGRESS.md`.
