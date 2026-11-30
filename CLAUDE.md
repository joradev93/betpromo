# BetPromoAI

## What this is

Competitor promotion intelligence for **sportsbook and casino operators**. An operator adds
up to three competitor promotion pages. The system reads them, parses every promotion into a
structured taxonomy, compares them, checks the operator's own promotions (never a
competitor's) for compliance against the operator's licence jurisdictions, and generates
counter-promotions. Overnight monitoring detects changes and
emails an alert with a drafted response.

The value lands in the overnight alert. Everything else exists to make that arrive.

**MVP scope (owner decision, 2026-11-27): casino and live casino only.** Sports betting,
virtuals, poker and bingo stay in the data model but are not read, parsed or compared in the
MVP. See `docs/decisions.md`, "MVP product scope".

## Current state

**Nothing is built.** This repo is specification only. No code has been written yet.

## If you are here to build it — start here

1. **`AGENTS.md`** — the working protocol. Read it in full before touching anything.
2. **`docs/05-execution-plan.md`** — the phase table. Pick the first phase that is not `done` and whose dependencies are all `done`.
3. **`docs/phases/<phase>.md`** — that phase's tasks, tests, acceptance command and stop conditions.
4. **`PROGRESS.md`** — the journal. Append an entry at the end of every phase.
5. **`docs/HUMAN-GATES.md`** — what an agent must not do alone. Stop at those gates; never simulate past them.

One phase at a time. Acceptance is a command, not an opinion. The rules below outrank all of it.

---

## Documents — read before implementing

The HTML files are the **primary specification**. Open them in a browser; they are
self-contained and render offline. The markdown files carry the same decisions in
grep-friendly form.

| File | What it is |
|---|---|
| `docs/01-v1-specification.html` | **THE spec.** 18 stages, every screen mocked, 40 locked decisions, remaining open questions |
| `docs/02-promotion-taxonomy.html` | Logic classification (four questions, 20 comparison rows) across 6 verticals, the component model, field definitions. The 43 types are a retired appendix (gate G10) |
| `docs/logic-taxonomy.md` | The binding text of the logic classification (gate G10, ratified 2026-11-14) |
| `docs/03-compliance-rules.html` | 22 cited rules for UKGC and MGA, 9 check templates |
| `docs/decisions.md` | The 40 decisions, in text |
| `docs/promotion-identity.md` | How promotions are matched across scans |
| `docs/compliance-rules.md` | The ruleset in text, with source links |
| `docs/design-brief.md` | Design system, tokens, all 19 screens |
| `docs/04-build-plan.html` | Build order, dependency graph, where risk concentrates, and why |
| `docs/05-execution-plan.md` | The phase table an agent executes, with acceptance commands |

---

## Non-negotiable rules

These come from locked decisions. Breaking them breaks the product, not just style.

1. **Never invent a compliance rule.** Every flag carries a rule id and a citation from the
   ruleset. **If it can't be cited, it can't be flagged.** Do not rely on model knowledge of
   gambling regulation — it is unreliable and changes.
2. **Never infer promotion data.** Populate only what the source explicitly states. Omit
   unknown fields entirely — no `null`, no `0` as filler.
3. **Always store `raw_text`** — the verbatim source snippet — on every parsed promotion, so
   every extracted value is traceable to the sentence it came from.
4. **A promotion is one offer with many components.** Each component carries its own logic
   answers (`attaches_to`, `earned_when`, `effect`, `reward_form`, each with evidence from its own
   text), `vertical` and terms; code computes its comparison row. Names are never evidence. A
   single-mechanic promotion is one component — no special case. (Gate G10 replaced the per-component
   `type`, 2026-11-14.)
5. **Identity is assigned once and carried forward**, never recomputed from field values.
   See `docs/promotion-identity.md`.
6. **Em-dash, never zero**, anywhere a value depends on history that does not exist yet.
   Zero is a claim; a dash is the truth.
7. **Not assessed is not the same as passed.** Never render a green tick, and never omit,
   something that was not checked.
8. **Product type scopes everything.** Only the operator's active verticals are read, parsed
   and compared.
9. **Do not hardcode model ids** in more than one place.

## Naming

| Concept | Name |
|---|---|
| Parsed taxonomy object (no id, no timestamps) | `ParsedPromotion` |
| Stored database row wrapping one | `PromotionRecord` |

Never name both `Promotion` — that collision caused real bugs in the previous design.

---

## Scope

**Everything in `docs/01-v1-specification.html` is V1.** There is no phased rollout; the old
v1 / v1.5 / v2 / v2.5 / v3 plan is retired. One exception: the MVP enables only the casino and
live casino products (owner decision, 2026-11-27).

**Explicitly out of scope:** subscriptions and billing · promo calendar assistant · template
library · Jira and webhook integrations (buttons render, disabled, with a `soon` badge) ·
a dark mode · mobile and tablet · publishing promotions to a live betting platform.

**Configurable, not hardcoded:** the 3-competitor limit. It becomes dynamic later.

---

## Recommended build order — risk first, NOT journey order

The spec reads in user-journey order (landing → auth → onboarding → capture → dashboard).
**Do not build in that order.** It front-loads work that will certainly succeed and
back-loads every unknown.

1. **Fixture corpus first** — real competitor pages with the correct answers written down.
   This one artifact later proves three separate things: extraction accuracy, classification
   accuracy (row accuracy, gate G10), and identity stability.
2. **Extraction accuracy** — parser + taxonomy against the corpus. No UI at all. If promotions
   cannot be reliably extracted from real betting pages, nothing downstream matters.
3. **Identity stability** — scan an unchanged page twice and get **zero** diffs. Fails
   surprisingly easily: reordered lists, rotating banners, session-dependent headlines.
4. **Extension reads one hard site** — end to end, no product around it. This is the critical
   path; nothing works until a site can be read.
5. **Then build the product** around three proven capabilities.

---

## Design constraints

Light theme only (owner decision, 2026-11-30: the Purity UI look — light grey page, white cards,
teal accent; the dark theme is removed). Desktop only, min-width 1280. shadcn/ui + Tailwind.
Radii 8 / 12 / 15 / 20px from the tokens. One soft shadow, `shadow-card`, for cards and panels —
no other shadow, **never backdrop-blur**. All body text passes WCAG AA. No emoji in UI copy. No
pill-shaped buttons. Skeletons, never spinners, on page load.

Full system, tokens and per-screen briefs in `docs/design-brief.md`. Section 7a
("honesty conventions") is mandatory and outranks visual preference.

---

## Open questions — ask, do not guess

- Where **poker** sits among UKGC's four product categories (betting / casino / bingo / lottery)
- Whether the **10x wagering cap** applies per component or per whole offer
- **Component boundary rules** — when one component ends and the next begins
- **Document parsing** — PDF and CSV need different extraction from HTML

The compliance ruleset is a research draft assembled from published regulator material. It
**requires review by a qualified gambling compliance professional** before production use.

---

## Verify before claiming done

| Command | What it proves |
|---|---|
| `pnpm verify` | **Every completed phase, in order.** Run at the end of every phase, not only at the end of the project |
| `pnpm verify:s03` | The parser as code: unit and corpus tests, offline |
| `pnpm verify:s03b` | Extraction and classification accuracy against the fixture corpus (live run) |
| `pnpm verify:s04` | Identity stability — zero diffs on an unchanged page, exactly one on a known change |
| `pnpm eval:corpus` | The accuracy scorecard: field accuracy, row accuracy, evidence traceability, per-question accuracy, row confusion |
| `pnpm test:e2e` | Four states × 19 screens |

Per-phase commands are listed in `docs/05-execution-plan.md`. Thresholds are frozen once ratified —
see `AGENTS.md` rule 2. Lowering one is falsifying the result, not passing the test.

Without a "done when" check, an agent's stopping condition is "the code looks plausible."
