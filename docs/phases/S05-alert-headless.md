# S05 — Alert composition, headless

**Owner:** agent · **Depends on:** S04 · **Blocks:** S12

Deliberately early. This is the same renderer S12 needs, built where it answers a question instead of where it is convenient. Alert fatigue is named in the specification as the real risk, and it can only be judged by reading actual alerts.

No app. No auth. No scheduler. No database required beyond fixtures.

## Read first
- `docs/01-v1-specification.html` stage 16 — the email's shape
- `docs/design-brief.md` screen 19

## Tasks
- [ ] `packages/alert` — render a change set to an email: new / changed / expired, type pills carrying vertical colour, a suggested-response block
- [ ] A minimal counter-promotion draft per meaningful change. Minimal — full generation is S09
- [ ] **Significance policy**, as data not code: which field changes earn an alert. A wagering change does. A reworded headline does not
- [ ] A CLI: given fixture A and mutated A′, write the rendered email to a file
- [ ] Ten scenarios rendered to `fixtures/alerts/*.html` for a human to read

## Tests owed
- **unit:** the significance policy — a headline reword produces no alert; a `wagering_requirement` change produces exactly one; a component addition produces one naming the component
- **unit:** an email with zero significant changes is not produced at all
- **unit:** rendering is deterministic for the same change set
- **unit:** vertical colours in the email come from the design tokens, never hardcoded
- **snapshot:** the ten scenarios, so later changes to wording are visible in review

## Acceptance
```
pnpm verify:s05
```
Passes when: tests pass and ten rendered emails exist in `fixtures/alerts/`.

## Human check — worth doing, not a hard gate
Read the ten emails. If any of them would annoy you at 09:00, the significance policy is wrong, and that is exactly what this phase exists to surface.

## Stop if
- The significance policy would need a judgement not derivable from the specification. Record the question rather than inventing a rule
