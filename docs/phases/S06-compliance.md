# S06 — Compliance engine

**Owner:** agent · **Depends on:** S03 · **Blocks:** S09, S10b

The engine ships. The regulatory ruleset does not, until a professional signs it off (**G5**). Both facts are designed in — a lawyer can never block the build.

**Scope (owner decision, 2026-11-27):** only the operator's own promotions are checked — their
promotions page, their uploaded documents, and the counter-promotions generated for them.
Competitor promotions are never checked and never carry flags or "not assessed" rows
(`docs/decisions.md`, "Compliance scope"). The engine does not know whose promotion it is given;
the callers decide.

## Read first
- `docs/compliance-rules.md` — the whole ruleset and the template table
- `docs/03-compliance-rules.html`
- `CLAUDE.md` rule 1 and rule 7

## Governing constraint
**If it cannot be cited, it cannot be flagged.** You have no knowledge of gambling regulation. Rules are data loaded from files. The model, where used, is handed *one* rule and asked whether this promotion breaches it. It never supplies a rule and it always returns the rule id.

## Tasks
- [x] The 9 templates as code: `MAX_WAGERING`, `SINGLE_PRODUCT`, `REQUIRED_FIELD`, `PROHIBITED_PHRASE`, `CONDITIONAL_FIELD`, `TERMS_REACHABLE`, `COPY_JUDGEMENT`, `TERMS_JUDGEMENT`, `PLATFORM_BEHAVIOUR`
- [x] Rule record format: `id`, `jurisdiction`, `template`, `value`, `applies_to`, `verticals`, `severity`, `text`, `document`, `url`, `effective_from`, `verified_on`, `verified_by`, `status`
- [x] Rule loader — rules are data files. Adding a jurisdiction is values and citations, never code
- [x] **Internal ruleset** (`jurisdiction: internal`) — the operator supplies values, the policy document and the link. This is what goes live
- [x] The 22 UKGC/MGA rules loaded as data with `status: pending`, **dark** until sign-off
- [x] Jurisdiction category-mapping table as data. Poker and live casino start unmapped
- [x] `MAX_WAGERING` takes `scope: component | offer`. While unresolved, evaluate both; on disagreement return `not_assessed` — **never the stricter reading**
- [x] Coverage model: `not_assessed` with a reason, and uncovered jurisdictions listed explicitly
- [x] Compliance is separate from extraction. Changing a rule must never require re-reading a page
- [x] Only the operator's own promotions reach the engine: the operator's source, uploaded documents and generated promotions. A competitor's promotion is never passed in, and no compliance result is stored for it

## Tests owed
- **unit:** every template, every branch, both outcomes
- **unit:** **the build fails if any flag is emitted without a rule id and a resolvable citation.** Assert it structurally, not by inspection
- **unit:** a promotion dated before a rule's `effective_from` is never flagged by that rule. Use the UKGC 10x cap and 2026-01-19 as the case
- **unit:** a poker-spanning promotion returns `not_assessed` for `UKGC-BON-002` while the category mapping is unresolved — not a flag, not a pass
- **unit:** `MAX_WAGERING` scope disagreement returns `not_assessed`
- **unit:** MGA rules never inherit the UK 10x value. Assert that no MGA rule carries a wagering cap at all
- **unit:** an operator holding a jurisdiction outside the ruleset gets an explicit "not covered" entry, never silence
- **unit:** a rule with `status: pending` never produces a visible flag
- **unit:** internal rules work end to end with zero regulatory rules loaded
- **unit:** the 11 mechanical rules run with no model call. Assert the model client is never constructed
- **unit:** a scan of a competitor source produces no compliance result at all — no flag, no pass, no `not_assessed`

## Acceptance
```
pnpm verify:s06
```

## Stop if
- Any rule would need interpreting. Record the question. `CLAUDE.md` marks several of these "ask, do not guess" and it means it
