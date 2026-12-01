# Own rules, generation and chat (S09, S10c) — design

Date: 2026-12-01. Owner decisions in this conversation:

- Order: loose ends (done) → **own rules** (taken out of S10c) → **S09** → **rest of S10c** →
  S03b → S08a → S08b → S12 → S10e → S13.
- The own-rules editor offers **five mechanical rule kinds** (option B).
- **No paid model calls.** Nothing in this work calls the Anthropic API, in tests or in the
  product. Where an AI step can be done deterministically, it is done deterministically.
- The orchestrating agent makes the remaining calls; they are marked *(call)* below so the owner
  can check them.

Read with: `docs/phases/S09-generation.md`, `docs/phases/S10c-generation-screens.md`,
`docs/decisions.md` (24, 25, 28–33, "Compliance scope", "The generation model"),
`docs/compliance-rules.md` ("The operator's own rules"), `packages/compliance/src/rule.ts`.

---

## Why

Compliance today assesses nothing: every UKGC and MGA rule is `pending` until gate G5, and the
operator's own rules (`jurisdiction: internal`) have no storage and no editor. S09's point —
"change the offer in chat and watch compliance change" — only works once the operator has rules.
Internal rules are the compliance product that goes live first (`docs/HUMAN-GATES.md`, G5).

Generation is also on the path to the product's main value: the overnight alert carries a drafted
response (S12), and that draft comes from the generator.

## Goals

1. The operator can add, edit and delete their own compliance rules on `/settings`, in plain
   words, and every own promotion is re-checked at once.
2. Generation: one click produces a set of schema-valid `ParsedPromotion`s from the operator's
   gaps, active verticals and competitor values, with a reason for every value.
3. Chat per generated promotion: every edit is a typed structured patch; compliance re-runs on
   every edit and the result comes back with the reply.
4. Screens: generate, single promotion + chat, export, remove-competitor dialog.

## Non-goals

- Judgement rules (`COPY_JUDGEMENT`, `TERMS_JUDGEMENT`) and `PLATFORM_BEHAVIOUR` in the editor:
  no model judge is wired anywhere, so such a rule would always be *not assessed*.
- A model-backed chat or generator. The interfaces allow one later (owner decision on spending).
- Jira and webhook export (decision 33: rendered disabled with a `soon` badge).
- Changing any UKGC/MGA rule status (gate G5).

## Anti-goals (a failure even if it "works")

- A chat reply stored as promotion content (decision 32).
- A generated value with no stated reason, or a field the generator filled without a source
  (CLAUDE.md rule 2).
- A green tick or "passed" for a rule that was not assessed (CLAUDE.md rule 7).
- A flag without a rule id and citation (CLAUDE.md rule 1).
- Any network call to a model provider.

---

## Part 1 — Own rules (from S10c, built first)

**Storage.** Migration `0010_own_rules.sql`: table `own_rules` — `id text PRIMARY KEY` (the rule
id), `record jsonb NOT NULL` (one rule record, validated by `ruleSchema` on every read and write),
`created_at`, `updated_at`. One workspace per installation, so no workspace column.

**Rule id** *(call)*: assigned by the app, never typed: `OWN-001`, `OWN-002`, … (matches the
rule-id pattern). An id is never reused after a delete.

**The five kinds**, in the UI's words *(call for the wording)*:

| UI name | Template | What the operator enters |
|---|---|---|
| Maximum wagering | `MAX_WAGERING` | the limit (e.g. 35x); optional basis (bonus / deposit and bonus / winnings); optional scope (each part of the offer / the whole offer; empty = both readings, as the engine already does) |
| Terms must state | `REQUIRED_FIELD` | one or more things that must be stated, picked from a list of fields in plain words |
| Words we never use | `PROHIBITED_PHRASE` | a list of words or phrases, matched as whole words, case-insensitive. The app escapes them into patterns; the operator never writes a regular expression |
| If one thing is stated, another must be too | `CONDITIONAL_FIELD` | the "if" field and the "then" fields |
| Terms link must work | `TERMS_REACHABLE` | nothing beyond the common fields |

Common fields on every rule: the rule in plain language (`text`), which products it applies to
(`verticals`: all, or a subset of the operator's products), "Must not break" / "Warning"
(`severity` hard / soft), the policy document name (`document`) and its link (`url`, required —
`docs/compliance-rules.md`: "Every flag shows its rule id and a working link"; the S06 phase file:
the operator supplies "the policy document and the link"). `applies_to` is filled by the app from
the kind. `jurisdiction: internal`, `status: active`, `verified_on` = the save date,
`verified_by` = the signed-in account's email.

**Field labels.** One plain-words label per field, shared by the editor and anything else that
shows field names. `packages/alert/src/format.ts` already has labels; reuse them rather than
writing a second list.

**Loading.** `currentRuleset()` (`apps/web/src/data/ruleset.ts`) becomes an async loader that reads
`own_rules` and passes them to `loadRuleset({ internal })` beside the bundled regulatory rules.
Every caller moves to it: the web data layer, `apps/worker/src/serve.ts`,
`apps/worker/src/test/serve-fake.ts`, `scripts/compliance/recheck.ts`. The ruleset version changes
with the rules, so older results are stale, as designed.

**Re-check on save.** After an add, edit or delete, every own promotion is re-checked in the same
server action. Mechanical rules need no model, so this costs nothing. No judge is passed.

**Editor UI.** `/settings`, a section "Your compliance rules": a table (rule, kind, products,
severity, document), "Add rule", edit, and delete with a confirmation. One form, its fields change
with the kind. Plain user words only — no template names, no field keys, no regular expressions
(see `ui-no-tech-instructions` memory: never show technical words in the UI). Empty state explains
what a rule does and that it is checked against the operator's own promotions only. `/compliance`
links to the editor when no rule is active.

**Remove competitor (decision 25, also S10c).** `/settings` competitors list gets "Remove", which
opens `<DestructiveConfirm>` naming the exact number of promotions, changes and the history start
date that will be destroyed; the destructive button is not the default focus; removal is a hard
delete (decision 22).

## Part 2 — S09 generation and chat (headless, built in parallel with Part 1)

**Package** `packages/generation` (pure functions, no DB, no network), plus a store module in
`apps/web/src/data/` for persistence.

**Generator — deterministic** *(call, from the owner's "no paid AI" rule)*. Inputs: the
operator's coverage gaps (from `@betpromo/compare`), active verticals, competitor
`ParsedPromotion`s, the operator's own promotions, and settings
`{ count, verticals ⊆ active, stance: 'aggressive' | 'conservative' }`.

- One proposal per gap, most-covered gaps first, up to `count`.
- Each component takes the logic answers of its gap row and `vertical`.
- A numeric field is set only from competitor values of the same row: **conservative** = the
  median competitor value; **aggressive** = better for the player than the best competitor value
  (higher amount, percent or count; lower wagering, minimum deposit or minimum odds), by a fixed,
  documented step. A field no competitor states is omitted, never filled.
- Every set field carries a reason: which competitor promotion(s) and value(s) it came from and
  which stance rule produced it. Stored beside the promotion, not inside it.
- No gaps, or no website: a **starter lineup** for the active verticals — the rows most common
  among competitors; with no competitors, a fixed small starter list per vertical with logic
  answers only (values omitted, for the operator to set in chat).
- Never a promotion outside the operator's active verticals.
- Generation makes no compliance judgement (S09 "Stop if"); the engine judges afterwards.

**`raw_text` and evidence** *(call)*: a generated promotion has no source page. Its `raw_text` is
its drafted terms text, rendered deterministically from its fields; its logic evidence quotes that
text. The record is marked as generated. After a chat edit, the terms text is re-rendered from
the patched fields — the text follows the fields, never the other way.

**Chat — one typed write path.** `applyPatch(promotion, patch)` is the only function that changes
a generated promotion. A patch sets or removes named fields on a named component (or promotion
fields); it is validated against the domain schema. The chat handler returns
`{ reply, patch? }`; the reply is stored as a chat message only.

The interpreter is an interface (`ChatInterpreter`). The shipped implementation is
**deterministic** *(call)*: it recognises edit requests by field synonyms and numbers ("make it 50
spins", "wagering 40x", "max bonus 500", "min deposit 20", "cashback 15%", …), "why" questions
(answered from the stored reasons), "alternatives" (the other stance's values), and "draft
copy/terms" (template text). Anything else gets a reply that lists what it can do. A
model-backed interpreter can be added later behind the same interface; it is not built now.

**Compliance on every edit**: after a patch, the promotion is checked with the workspace ruleset
(Part 1's loader, passed in) and the report is returned with the reply and stored.

**Storage** *(call)*: migration `0011_generation.sql` — generated batches (settings, created_at),
generated promotions (promotion jsonb, reasons jsonb, batch, updated_at), their compliance results
(a table of their own, so own-promotion queries do not change), and chat messages (role, text,
the patch if any, created_at).

**Tests owed:** every test in `docs/phases/S09-generation.md`. The UKGC test enables a test-only
copy of `UKGC-BON-001` as `active`; the bundled data stays `pending`.

## Part 3 — S10c screens (after Parts 1 and 2)

- **Generate** (`/generate`): settings row (how many, which products, aggressive / conservative),
  one button, result as a table like the rest of the product.
- **Single promotion** (`/generate/[id]`): left, the structured promotion with live compliance;
  right, chat scoped to this offer. The compliance panel updates on every edit.
- **Export**: "Copy config" and "Download" (the `ParsedPromotion` as JSON) work; Jira and Webhook
  render at 40% with `<SoonBadge>`, and a click is recorded as a demand signal (migration
  `0012_demand_signals.sql`).
- Four states per screen in e2e; every test listed in `docs/phases/S10c-generation-screens.md`.

## Cost and safety rules for the build

- No live-network or paid steps: never run `pnpm verify:s02`, `verify:s03b`, `verify:s07`
  (single-phase runs include live steps), `documents:live`, or anything that reads
  `ANTHROPIC_API_KEY`. The full `pnpm verify` is offline and allowed.
- Nothing is committed. The owner reviews the working tree.
