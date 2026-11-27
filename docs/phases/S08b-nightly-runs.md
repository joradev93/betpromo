# S08b — Nightly runs on real sites

**Owner:** both — the unattended nightly runs need real sites (**G6**)
**Depends on:** S08, S08a · **Blocks:** S12 · **Status:** `pending` (owner decision, 2026-11-16)

Split from S08 on 2026-11-16. S08 proves the fetcher against a local fixture server; this phase
proves it against the real competitor sites, unattended, night after night.

**Why it is on hold:** egress (G6) is not decided, and the parser's accuracy gate (S03b) is not
passed. A nightly run passes item pages to the parser, which calls the AI; until S03b passes, a
night's result says little about the product and still costs AI calls. During development the owner is the only user
and the worker runs on the owner's own machine and network; no paid egress is planned.

## Read first
- `docs/phases/S08-fetcher.md`
- `fixtures/probe/verdicts.md` — "Network observations"
- `docs/HUMAN-GATES.md` § G6

## Human tasks · gate G6
- [ ] Decide and provision egress from an allowed country, or record the decision that geo-gated sites are extension-only
- [ ] Install the unattended night start that S08a prints (launchd on the owner's Mac)
- [ ] Run 7 consecutive unattended nightly runs against the 4 corpus sites (adjarabet.am, totogaming.am, vbet.am, daznbet.fr). Record the completeness metric per run and the tier-refusal rate

## Agent tasks
- [ ] Tests for `pnpm worker:night` and `liveParser` against the live model (they need S03b `done`)

## Acceptance
```
pnpm verify:s08b
```

## Thresholds — gate G7 (confirmed 2026-11-16)
- **7 consecutive** unattended nightly runs against the 4 corpus sites

## Stop if
- G6 is unresolved. Without egress the nightly runs cannot be measured honestly, and a run that fails on geography tells you nothing about the fetcher
- A result from a real site would be recorded that a human did not run
