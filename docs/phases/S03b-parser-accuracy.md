# S03b — Parser accuracy: live acceptance run

**Owner:** both · **Depends on:** S03 · **Blocks:** S08b, S13

Split out of S03 on 2026-11-27 (owner decision). S03 is the parser as code; this phase proves it
is accurate enough. The thresholds below are the ones the owner ratified for S03 on 2026-11-14
(G7, G10). They moved here unchanged and stay frozen (`AGENTS.md` rule 2).

**Why `both`:** the acceptance run parses every fixture with the live model API and costs money.
It runs only on the owner's go. Until then the phase is `pending`. Accuracy work between live runs
(agent-proxy runs, rule fixes, ground-truth corrections with the owner's approval) belongs here.

## Read first
- `docs/phases/S03-parser.md` — what the parser does
- `PROGRESS.md` — the S03 entries of 2026-11-27: runs F1/F2 and the two-pass consensus
- `docs/05-execution-plan.md` — "Ground-truth corrections": each one needs the owner's approval

## State on 2026-11-27
- Two-pass consensus, scored offline on the recorded agent-proxy runs F1 and F2: field 91.3%,
  row 98.2%, evidence 100%, raw_text 100%, invented 0, list 142/142. One pair of runs only.
- Not done: a fresh two-pass run, and the live acceptance run.
- Ground-truth question E58 (`olybet.eu-2026-11-27-3`, c1 `eligible_games`) closed 2026-12-03: an independent judge proposed both "OlyBet casino slot games" and "online slots"; the owner kept `expected.json` as is.

## Acceptance
```
pnpm verify:s03b
```
Runs `pnpm parse:corpus` (live API, records every reply) and then `pnpm eval:gate` on those
recordings. `pnpm verify` runs only the offline gate, and only once this phase is `done`.

## Thresholds — gates G7 and G10, do not change them

Confirmed by the owner on 2026-11-14 (G7); the classification rows replaced the same day (G10,
`docs/logic-taxonomy.md` § 5). Ground-truth corrections follow the rule in
`docs/05-execution-plan.md` ("Ground-truth corrections"): each needs the owner's approval.

Measured on item pages (rule 2.4, 2026-11-15); list pages are scored by name — found, missing,
extra — reported, not gated. Truncation stays a list-page check.

- field-level accuracy **≥ 90%**
- row accuracy **≥ 95%** (G10)
- evidence traceability **= 100%** — every evidence phrase is in the promotion's text (G10)
- `raw_text` coverage **= 100%**
- fields populated that `expected.json` does not contain **= 0**
- truncation on the longest fixture **= 0**
- ~~type classification accuracy ≥ 95%~~ — superseded by G10 (row accuracy)
- ~~the active subset must score higher than the full 43 on the same fixtures~~ — superseded by G10 (there is no type list to subset)

Accuracy per logic question is reported, not gated.

## Stop if
- `docs/component-boundaries.md` is still `DRAFT`
- A threshold is missed three times. The count started again at the S03/S03b split (owner decision 2026-12-03); live
  runs 1 and 2 of 2026-12-03 are strikes 1 and 2; live run 3 (2026-12-03) is strike 3 and the phase is blocked (see PROGRESS.md). Record what the row confusion matrix and the per-question accuracy say — which rows and which questions go wrong is the useful output, not the failure itself
