# BetPromoAI

Competitor promotion intelligence for sportsbook and casino operators.

**Status: specification only. No code written yet.**

## Start here

If you are an AI agent: read `CLAUDE.md` first — it is loaded automatically and contains the
non-negotiable rules.

If you are a human: open `docs/01-v1-specification.html` in a browser. It is the whole product
in one page — 18 stages, every screen mocked, 40 locked decisions.

## Documents

```
CLAUDE.md                            rules and constraints for AI agents
AGENTS.md                            build protocol — read before writing any code
PROGRESS.md                          build journal, append only
docs/
  01-v1-specification.html           THE spec — 18 stages, all screens, 40 decisions
  02-promotion-taxonomy.html         43 promotion types, 6 verticals, component model
  03-compliance-rules.html           22 cited rules for UKGC and MGA
  decisions.md                       the 40 decisions, in text
  promotion-identity.md              matching promotions across scans
  compliance-rules.md                the ruleset in text, with source links
  design-brief.md                    design system, tokens, all 19 screens
  04-build-plan.html                 build order, dependencies, risk concentration
  05-execution-plan.md               the phase table an agent executes
  HUMAN-GATES.md                     what needs a person, and why
  phases/                            one file per phase: tasks, tests, acceptance
```

The HTML files are the primary specification — self-contained, render offline, no build step.
The markdown files carry the same decisions in grep-friendly form.

## What it does

An operator adds up to three competitor promotion pages. The system reads them (Chrome
extension for the first visit, server-side replay thereafter), parses every promotion into a
structured taxonomy, compares them against the operator's own lineup, checks the operator's own
promotions (never a competitor's) against their licence jurisdictions, and generates
counter-promotions.

Overnight monitoring detects changes and emails an alert with a drafted response. **That
email is the product** — everything else exists to make it arrive.

## Build order

Do **not** build in the order the spec reads. See `CLAUDE.md` → "Recommended build order".
Short version: fixture corpus → extraction accuracy → identity stability → extension reads one
hard site → then the product.

## Important

The compliance ruleset is a **research draft, not legal advice**. It requires review by a
qualified gambling compliance professional before production use.
