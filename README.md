# BetPromoAI

Competitor promotion intelligence for online casino operators.

An operator adds up to three competitor websites. BetPromoAI reads their promotion pages, turns
every promotion into structured data, lines the competitors' offers up against the operator's own,
shows where the operator has a gap, and drafts a counter-promotion — with a cost estimate and a
compliance check against the operator's licence jurisdictions.

![Comparison and gaps](apps/web/public/landing/compare.png)

> **Status: working prototype.** The parser, comparison, generation, calculator, AI chat, manual
> scans and the web app are built and tested. Nightly monitoring and production alerts are not
> switched on yet, and parser accuracy is just below its own release threshold (see
> [Honest status](#honest-status)). MVP scope is casino and live casino only.

## What it does

| Step | What happens |
|---|---|
| **Read** | A Chrome extension learns how each competitor site serves its promotions (HTML, embedded JSON or an API). A Playwright worker then re-reads the site server-side with what was learned. |
| **Parse** | Each promotion becomes a `ParsedPromotion`: one offer made of components, each with its own terms. Every value keeps the verbatim source sentence (`raw_text`) it came from. Unknown fields are omitted, never guessed. |
| **Classify** | Each component answers four questions — what it attaches to, when it is earned, what it does, what form the reward takes — with evidence from its own text. Code, not the model, maps the answers to a comparison line. Promotion names are never used as evidence. |
| **Compare** | A grid of comparison lines × competitors: who offers what, where the operator has a gap, and where only the operator has an offer. |
| **Track** | Promotion identity is assigned once and carried across scans, so an unchanged page produces zero diffs and a real change produces exactly one. |
| **Generate** | A deterministic generator drafts a counter-promotion for a gap. A scoped AI chat (Claude) discusses the line and can change the draft through typed patches. Compliance is re-checked on every edit. |
| **Price** | A calculator puts every promotion on a line under the same assumptions (RTP, wagering, player counts) and shows cost per player, break-even and totals. |
| **Check** | A compliance engine checks the operator's own promotions against a cited ruleset (UKGC, MGA). Every flag carries a rule id and a source link. Something that was not checked is shown as *not assessed*, never as passed. |

| Line page with AI chat | Promotion calculator |
|---|---|
| ![Line page](apps/web/public/landing/chat.png) | ![Calculator](apps/web/public/landing/calculator.png) |

## Tech stack

- **TypeScript** monorepo, **pnpm** workspaces, Node 22
- **Next.js 16** (App Router, server actions), **React 19**, Tailwind, shadcn/ui
- **PostgreSQL 17** with plain SQL migrations
- **Playwright** for the server-side fetcher and for end-to-end tests
- **Chrome MV3** extension for first-visit site reconnaissance
- **Claude API** (Anthropic SDK) for extraction and the chat; model ids live in one module
- **Vitest** for unit, integration and corpus tests; ESLint with custom project rules; Prettier

## Repository layout

```
apps/
  web/            Next.js app: dashboard, competitors, scan, compare, line pages, settings
  worker/         fetcher, safe egress (DNS guard, proxy), pacing, scan runner
  extension/      Chrome MV3 extension: site reconnaissance and resource manifest
packages/
  domain/         schemas, logic taxonomy, comparison rows, the single models module
  parser/         content reduction, extraction, classification
  identity/       promotion matching ladder and diff engine
  compare/        coverage and gaps between operator and competitors
  compliance/     check templates, rule loader, cited rule data
  generation/     deterministic counter-promotions and the scoped chat's typed patches
  economics/      promotion value per player, break-even wagering, totals
  documents/      PDF, DOCX, TXT, CSV and XLSX into promotions
  alert/          change-to-email rendering
  manifest/       resource manifest shared by the extension and the worker
db/               migrations and the migration runner
eslint-rules/     project lint rules (for example: no zero as a fallback value)
tests/guards/     architecture and UI guards (single model-id module, no spinners, honesty rules)
e2e/              Playwright end-to-end suites, one folder per phase
scripts/          verify harness, corpus evaluation, capture and admin tools
docs/             specification, taxonomy, compliance rules, build and execution plans
```

## Engineering approach

**Risk first, not journey order.** The product was not built screen by screen. It was built in
the order that removes the biggest unknowns first:

1. a fixture corpus of real competitor pages with the correct answers written down;
2. extraction and classification accuracy measured against that corpus, with no UI;
3. identity stability — scan an unchanged page twice and get zero diffs;
4. one hard site read end to end by the extension;
5. only then the product around those three proven capabilities.

**Acceptance is a command.** Every phase has an acceptance command (`pnpm verify:<phase>`), and
`pnpm verify` runs every completed phase in order. Thresholds are frozen once agreed; lowering one
counts as a failure, not a pass. The phase table is in
[`docs/05-execution-plan.md`](docs/05-execution-plan.md) and the build journal in
[`PROGRESS.md`](PROGRESS.md).

**Honesty rules in the data and the UI.**

- If a compliance flag cannot be cited, it is not raised.
- Promotion data is never inferred; missing values are omitted, not filled with `null` or `0`.
- A value that needs history that does not exist yet shows an em-dash, not zero.
- "Not assessed" is never shown as "passed".

These are enforced by tests and lint rules, not only by convention.

**AI-assisted development.** Most of the code was written with AI coding agents (Claude Code)
working under a written protocol — [`AGENTS.md`](AGENTS.md), [`CLAUDE.md`](CLAUDE.md) and
[`docs/HUMAN-GATES.md`](docs/HUMAN-GATES.md) — one phase at a time, each closed by its acceptance
command, with product decisions and gates kept by a person.

## Honest status

| Area | State |
|---|---|
| Parser as code, identity and diff engine, compliance engine, document parsing | done, tested offline |
| Web app: data screens, line pages, generation, AI chat, calculator, onboarding, auth | done |
| Manual scans (operator starts a run by hand, with spending limits) | done |
| Parser accuracy on live runs | **blocked**: best run 89.3% field accuracy and 94.7% row accuracy, against thresholds of 90% and 95% |
| Nightly scheduler and nightly runs on real sites | on hold until parser accuracy passes |
| Production alert emails | not started |
| Compliance review screen, schedule screen | shown as "soon" in the UI |

The compliance ruleset is a **research draft assembled from published regulator material, not
legal advice**. It needs review by a qualified gambling compliance professional before any
production use.

## Running locally

Requirements: Node 22+, pnpm 10, Docker.

```bash
pnpm install
cp .env.example .env          # set BETPROMO_SIGNUP_CODE; ANTHROPIC_API_KEY is optional
pnpm db:up                    # Postgres 17 on port 5433
pnpm db:migrate
pnpm dev:all                  # web app on http://localhost:3100 and the scan worker
```

Without an API key the app still runs: the chat falls back to simple rule-based answers and live
parsing is off. The automated tests never call the paid API.

```bash
pnpm test:unit                # unit tests
pnpm test:integration         # integration tests (needs the database)
pnpm test:e2e                 # Playwright end-to-end suites
pnpm eval:corpus              # accuracy scorecard against the fixture corpus
pnpm verify                   # acceptance of every completed phase, in order
```

The corpus evaluation and some tests need the local fixture corpus, which is not published
(see [About the fixture corpus](#about-the-fixture-corpus)).

## Documentation

The HTML files are the primary specification. They are self-contained and open offline in a
browser.

| File | Contents |
|---|---|
| [`docs/01-v1-specification.html`](docs/01-v1-specification.html) | The product specification: stages, mocked screens, locked decisions |
| [`docs/02-promotion-taxonomy.html`](docs/02-promotion-taxonomy.html) | The logic classification and the component model, with examples |
| [`docs/logic-taxonomy.md`](docs/logic-taxonomy.md) | The binding text of the classification: four questions, comparison rows |
| [`docs/03-compliance-rules.html`](docs/03-compliance-rules.html) | Cited UKGC and MGA rules and check templates |
| [`docs/promotion-identity.md`](docs/promotion-identity.md) | How promotions are matched across scans |
| [`docs/04-build-plan.html`](docs/04-build-plan.html) | Build order, dependency graph, where the risk is |
| [`docs/05-execution-plan.md`](docs/05-execution-plan.md) | The phase table with acceptance commands |
| [`docs/decisions.md`](docs/decisions.md) | Product and engineering decisions, with dates |
| [`docs/design-brief.md`](docs/design-brief.md) | Design system, tokens and screen briefs |

## About the fixture corpus

Parser accuracy, identity stability and several tests are measured against a corpus of captured
real promotion pages with hand-checked answers. Those captures are third-party content, so the
corpus is kept local and is not part of this repository. Without it, the corpus evaluation and the
tests that read `fixtures/` cannot run. The screenshots in this README use placeholder competitor
domains.

## License

Copyright (c) 2026 Zhora Shahbazyan. All rights reserved. The code is published for viewing and
evaluation only; see [`LICENSE`](LICENSE).
