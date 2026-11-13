# S09 — Generation and scoped chat

**Owner:** agent · **Depends on:** S03, S06 · **Blocks:** S10c

Build and prove this **headless first**, before any interface. The rule that matters here is testable without a single pixel.

## Read first
- `docs/01-v1-specification.html` stage 13
- `docs/decisions.md` — decisions 31, 32

## The rule that makes it work
**Conversational edits write to the structured promotion, never to prose.** If "make it 50 spins" updates a paragraph instead of the `spins_count` field, compliance cannot re-run, export produces the wrong config, and the whole model breaks.

## Tasks
- [ ] Generation from gaps + licences + product mix + competitor field values. No prompt required from the user
- [ ] Settings: how many, which verticals, aggressive or conservative
- [ ] Output is a set of `ParsedPromotion`s, schema-valid, same shape as everything else
- [ ] Per-promotion chat scoped to one offer: request changes, ask why a value was chosen, explore alternatives, draft copy and terms
- [ ] **Every chat edit is a structured patch.** The chat handler has exactly one write path and it is typed
- [ ] Compliance re-runs on every edit, synchronously enough that the result lands with the reply
- [ ] The no-website operator case: with no gaps, produce a starter lineup for their market

## Tests owed
- **unit:** the chat handler's only write path is a structured patch. Assert there is no code path from a chat response to free text being stored as the promotion
- **unit:** "make it 50 spins" produces a patch touching `spins_count` and nothing else
- **unit:** every generated promotion is schema-valid and carries no field the generator cannot justify
- **integration:** an edit re-runs compliance and the result changes — request 40x wagering against an internal 35x rule and assert `ACME-INT-001` flips to breach
- **integration:** with the UKGC ruleset enabled, the same edit also flips `UKGC-BON-001`
- **unit:** generation with zero gaps still returns a lineup
- **unit:** generation never proposes a promotion outside the operator's active verticals

## Acceptance
```
pnpm verify:s09
```

## Stop if
- Generation would need a compliance judgement. It does not make them — it produces a promotion and the engine judges it
