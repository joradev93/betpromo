# S03 Parser — design

**Status:** approved by the owner · 2026-11-14
**Phase:** `docs/phases/S03-parser.md` (tasks, tests owed, thresholds — this design does not repeat them)
**Gates already met:** G2 (`docs/component-boundaries.md` ratified), S02 done, G7 thresholds for S03 confirmed.

## 1. Intent

Turn a competitor promotions page into `ParsedPromotion[]` — promotions, components, types,
verticals and fields — stating only what the page states. Everything downstream (identity,
comparison, compliance, the overnight alert) reads this output, so accuracy and honesty matter more
than coverage: a missing field is acceptable, an invented one is not (CLAUDE.md rule 2).

**Success:** `pnpm verify:s03` passes against the frozen thresholds — field ≥ 90 %, type ≥ 95 %,
`raw_text` 100 %, invented fields 0, no truncation on the longest fixture, and the active subset
beating the full 43. The corpus is AI-drafted, so these numbers measure agreement with the drafter
(`fixtures/PROVENANCE.md`).

**Non-goals:** no UI; no fetching (the parser receives page content; S08 fetches); no identity or
diffing (S04); no PDF/CSV (S11).

**Anti-goals (a failure even if the scorecard looks good):** values filled from model knowledge
instead of the page; a threshold, the scorer or `expected.json` changed to pass (AGENTS.md rule 2;
ground-truth corrections only with the owner's approval per correction); an endpoint source routed
through the model when a deterministic mapping exists; a live model call inside the offline
regression.

## 2. Decisions already made (owner, 2026-11-14)

| # | Decision |
|---|---|
| D1 | Model calls authenticate with `ANTHROPIC_API_KEY` from the git-ignored `.env`. |
| D2 | Start with **Claude Sonnet 5.5** (`claude-sonnet-5-5`); compare with Opus 5.5 only if a threshold is missed. The model id lives only in `packages/domain/src/models.ts` (CLAUDE.md rule 9). |
| D3 | `pnpm verify:s03` runs the model live and **records** the outputs; the full `pnpm verify` scores the recordings offline (`liveOnly` steps, as S02). |
| D4 | Add endpoint fixtures for the three `endpoint` list verdicts from S02 (vbet.am, totogaming.am, adjarabet.am) so the mapping path is tested. |
| D5 | **Approach A:** one model call per page (chunked only when needed), with validation in code. |
| D6 | **Budget:** S03 may spend up to **$10** of API credit (the whole balance is about $12 and will not be topped up). The builder reports the cost after every live run and stops to ask before going over. |
| D7 | **Subset comparison is a finding, not a gate:** if the active subset does not score higher than the full 43, the result and the confusion matrix are recorded and S03 is not blocked (phase file wording). |
| D8 | **Ground-truth corrections are approved in one batch per run** (each item listed with its quoted sentence; the owner approves each or all). A run that fails only on such drafting misses, later approved, does **not** count as one of the three attempts; only failures caused by the parser count. |
| D9 | **Endpoint fixtures are scored in a separate scorecard section, without a threshold.** The frozen thresholds apply to the 28 HTML fixtures they were confirmed on. The endpoint path is gated by the deterministic-mapping test. |
| D10 | **Save money:** develop on a small sample, run the full corpus once for acceptance through the **Message Batches API** (half price, asynchronous), run the subset comparison on the sample only, use prompt caching and the lowest effort that holds quality. |
| D11 | **One-promotion pages match by position** (owner, 2026-11-14): when a fixture has exactly one expected promotion and the parser returns exactly one, they are matched regardless of name, and the name is scored as one ordinary field. List pages still match by name. Reason: an item page's name is often ambiguous (banner, block headline, title) and a name miss turned every field into an error. |

## 3. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | One call per page: reduced text + active-subset instructions → all promotions as JSON; code validates, checks `raw_text`, repairs once; long pages split at headings | Simple, ~28 calls per corpus run (~$2–3 on Sonnet 5.5); the risk is long pages | **Chosen** |
| B | Two stages: find promotion boundaries, then one call per promotion | Better on long pages; ~130 calls, ~3× cost and latency | Kept in reserve for page types where A misses a threshold |
| C | Agent loop emitting one promotion per tool call | No long-output risk; most complex | Rejected — more machinery than the task needs |

## 4. Design

### 4.1 Sources and paths

```
page.html ──► reduce ──► model extract ──► validate ──► ParsedPromotion[]
response.json (endpoint, named fields) ──► domain map ──► model classify (components only) ──► validate
```

- **HTML** (`ssr` pages, and HTML found inside endpoint JSON): content reduction, then model
  extraction of whole promotions.
- **Endpoint with named fields:** a declarative per-domain map gives the promotion-level fields
  deterministically — `name`, `starts_on`, `ends_on`, `terms_url` (and nothing the response does
  not hold). The endpoints carry no promotion type, so components still need the model: each item's
  title plus its description text (HTML in the JSON is reduced first) is sent for **component
  classification only**; the model never rewrites a mapped field. `raw_text` is the item's title and
  description as text, verbatim. The mapping step alone is deterministic and is the subject of the
  "100 identical runs" test.

### 4.2 Content reduction

The parser owns it (`packages/parser`). Today `tools/capture/src/read.ts` (`readingText`) already
turns a page into readable text with headings, list items, table rows and image markers, cutting
the corpus by ~97 % (largest fixture: 57 KB of text). That logic moves into the parser package; the
capture tool imports it from there (the reverse would bundle a dev tool into the product). Logged
per page: input bytes, output bytes, ratio. Owed test: every fixture's reduced text still contains
the name and the `raw_text` of every expected promotion (`expected.json` is the oracle for
"promotion-bearing node").

### 4.3 Extraction call

- One request per page or chunk, streamed (`finalMessage()`), `max_tokens` 64 000, adaptive
  thinking, structured output (`output_config.format`) for a JSON envelope
  `{ promotions: [...] }`. Server-side refusal fallback enabled (`fallbacks: "default"`), as the
  SDK guidance recommends for Sonnet 5.5.
- **Instructions** are built from code, not hand-copied: the active types with their field names
  and kinds from `packages/domain` (`fields.ts`, `catalogue.ts`), plus the ratified rules of
  `docs/component-boundaries.md` (boundaries, `levels`, `choice_group`, duration vs expiry,
  vertical signals, promotion periods, missing-year rule) and rules 2–4 of CLAUDE.md. The
  instruction block is stable and cached (prompt caching); the page text comes last.
- The model also receives the page URL (vertical signals from the path, rule 3.3) and the capture
  date (missing-year rule A2).
- Effort: start at `medium`; the builder measures `low`/`medium`/`high` on the corpus once and
  keeps the cheapest level that meets the thresholds (record the result).

### 4.4 Validation gate (nothing invalid leaves the parser)

For every returned promotion, in order:

1. `parsePromotion` (the domain Zod schema) — rejects unknown fields, wrong kinds, bad `levels`,
   bad `choice_group`, `ends_on` before `starts_on`.
2. Active subset — every component type is in the active subset or is `other` (CLAUDE.md rule 8;
   `other` is valid in every subset and is never forced into a near neighbour).
3. `raw_text` is verbatim — after whitespace normalisation it occurs in the reduced text the model
   was given. This is the cheap, mechanical guard against invented promotions.

On any failure the parser makes **one** repair request with the error list; whatever still fails is
dropped and reported (never returned, never thrown to the caller). The result carries a report:
dropped items with reasons, repair count, token usage, reduction ratio.

### 4.5 Chunking (long pages)

Split the reduced text only when it exceeds a size limit, or when a response stops on
`max_tokens`. Split at heading boundaries into overlapping chunks, extract each, merge, and
de-duplicate by normalised promotion name (keep the version with more stated fields). Owed test:
the longest fixture (`vbet.com-2026-11-13`, 35 promotions) returns all 35.

### 4.6 Active subset

`activeTypes(products)` from `packages/domain` decides which types the model is told about and
which the gate accepts. The **main accuracy run uses the full 43** (the corpus has no operator
profile). The **subset comparison** simulates the two single-product operators from the taxonomy:
a sportsbook-only operator (26 types) and a casino-only operator (27 types). For each profile, the
subset run and the full run are compared on the same fixtures, scoring only the expected components
whose vertical is inside the profile. The gate: the subset run scores higher on type accuracy for
both profiles; a miss is recorded as a finding, as the phase file says. Only fixtures with at least
one in-scope component are run, to limit cost.

Scoring for the subset comparison is a **new, additive mode**; the existing scorer is not changed.
For a profile, the expected promotions are filtered to the components whose vertical is in the
profile — `multi` is in scope for every profile — and a promotion left with no component is dropped;
the remaining components are matched by position as usual. Under D7 this comparison runs on the
development sample only (D10).

### 4.7 Recording and the verify split

- A live run writes one recording per fixture and run kind (full / sports-only / casino-only):
  model id, effort, prompt hash, reduced-text hash, raw response, usage, timestamp. Location:
  `fixtures/parser-runs/<run-kind>/<fixture-id>.json`, committed.
- The offline scorer reads recordings only. A recording whose prompt hash or reduced-text hash no
  longer matches the current code and page is **stale** and fails the check (forces a fresh live
  run instead of scoring old behaviour).
- `pnpm verify:s03`: live step (submits the full corpus as one Message Batch, waits, records; costs
  money, needs the key), then offline steps: score the recordings against the frozen thresholds,
  unit tests. `pnpm verify`: offline steps only.
- **Development sample** (D10): three item-page fixtures per site (one promotion each, 18 in all)
  plus `vbet.com-2026-11-13` (35 promotions, the truncation case) when chunking is being tested.
  Sample runs use the normal Messages API (immediate answers) and write to a separate recording
  folder that the acceptance check never reads.
- The thresholds live in one module whose test asserts they equal the ratified table in
  `docs/05-execution-plan.md`.
- The scorecard prints the cost of the run (from usage) so the owner sees what each live run spent.

### 4.8 Endpoint fixtures (D4, D9)

Three fixtures, one per `endpoint` list verdict: `fixtures/<site>-2026-11-14/` with `response.json`
(the recorded JSON body, captured by the builder with `curl` from the owner's Mac in Armenia, VPN
off, using the S02 request from `fixtures/probe/requests.json` — for vbet.am with `limit=30`, the
page size the site itself uses), a
`meta.json` that says the source is an endpoint, and an AI-drafted `expected.json` logged in
`fixtures/PROVENANCE.md` and checked by the owner like the other 28. The fixture loader accepts
`page.html` **or** `response.json`. Before committing, the response is checked for personal data and
tokens with the existing `sensitiveDataWarnings`.

### 4.9 Ground-truth corrections (D8)

When the scorecard lists an invented field, the builder checks the page. If the page states the
value, the builder adds it to one batch of proposed corrections (fixture, field, quoted sentence)
and waits for the owner's approval before editing `expected.json` (`docs/05-execution-plan.md`,
"Ground-truth corrections"). Otherwise it is a parser error.

## 5. Constraints

- TypeScript strict, Zod 4, Vitest projects; the official `@anthropic-ai/sdk` (no raw HTTP).
- Model ids only in `models.ts`; the guard test enforces it.
- Corpus tests stay offline (`tests/corpus/no-network.setup.ts`); live calls happen only in the
  `liveOnly` step.
- Cost (D6, D10): at most $10 for the whole phase. Rough estimates, to be replaced by measured
  numbers after the first sample run: a sample run ~$0.5, the full corpus through Batches ~$1. The
  scorecard prints the cost of every run.
- AGENTS.md stop rule: a threshold missed three times → stop and report the confusion matrix.

## 6. Left to the builder

File and module names inside `packages/parser`; the exact JSON schema used for structured output
(if the full 43-type union is too large for structured outputs, use a smaller envelope and rely on
the Zod gate); the chunk size limit; the heading-split algorithm; the recording file format details;
the shape of the per-domain endpoint maps; prompt wording (generated from the domain tables and the
ratified rules, never contradicting them).
