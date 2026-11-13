# S13 — Launch gate

**Owner:** both · **Depends on:** everything · **Blocks:** —

Nothing new is built. This phase is a checklist, run once, in one session.

## Read first
- `PROGRESS.md` — all of it
- `docs/HUMAN-GATES.md`
- `docs/design-brief.md` §7a and §12

## Automated
- [ ] `pnpm verify` — every phase, in order, green
- [ ] Corpus suite green at the ratified thresholds
- [ ] e2e covers **four states × 19 screens**. Count them and assert the count
- [ ] No flag can be emitted without a rule id and a resolvable citation
- [ ] No zero rendered where an em-dash belongs
- [ ] No green tick on anything that was not checked
- [ ] No spinner hiding work the chain-of-thought should show
- [ ] No skipped tests, no `.only`, no lowered threshold anywhere in the history — diff the thresholds against `docs/05-execution-plan.md`
- [ ] `tools/capture` is not present in any production bundle
- [ ] Model ids appear in exactly one module

## Human
- [ ] Honesty audit across all 19 screens against §7a, by eye. The automated checks catch the mechanical cases, not the judgement ones
- [ ] Compliance posture confirmed: internal rules live, UKGC/MGA loaded with `status: pending` and dark
- [ ] Extension distribution documented for a corporate IT team
- [ ] 7 unattended nightly runs completed and logged
- [ ] Read the last ten alert emails. If any would annoy you, the significance policy is still wrong
- [ ] Every landing-page claim maps to a shipped behaviour

## Acceptance
```
pnpm verify
```
Plus every human box above, ticked by a human.

## Stop if
- Any box is unticked. This phase has no partial credit
