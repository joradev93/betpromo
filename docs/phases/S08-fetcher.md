# S08 — Server-side fetcher and schedule

**Owner:** both — the unattended nightly runs need real sites (**G6**)
**Depends on:** S02, S04, S07 · **Blocks:** S12

The manifest says where the data is. This phase goes and gets it, on a schedule, with nobody present.

**Changed under G10 (2026-11-14, 2026-11-15):** fetching each promotion's **own page** is
mandatory. A list page only finds promotions (name, presence, link); logic, amounts and terms come
only from the promotion's own page (`docs/logic-taxonomy.md` rule 2.4). Owner decisions,
2026-11-14 and 2026-11-15.

## Read first
- `packages/manifest` — the format
- `fixtures/probe/verdicts.md` — especially the headline number
- `docs/HUMAN-GATES.md` § G6

## Tasks
- [ ] Fetcher driven by the manifest: `ssr` → plain HTTP; `endpoint` → API call; `browser` → Playwright, **as the last tier and only then**
- [ ] Tier demotion: a resource that fails at its tier drops to the next and is marked. Verdicts are revocable, not set once
- [ ] Queue and nightly schedule per competitor
- [ ] **Requests spread over time**, never fired as one burst. A burst measures the rate limiter
- [ ] Regional egress configuration — see G6. Two of three known targets refuse by IP country, and that is not solvable by fetching better
- [ ] **Re-read the list page every run.** It is the only way a new promotion becomes visible
- [ ] **Fetch every promotion's own page** (or its detail endpoint) every run and parse it in item mode; the list page is read in list mode for names and presence only. A promotion whose own page failed to load counts toward an incomplete scan for that resource, never as a change of logic
- [ ] Scan classification: complete or incomplete. Only a complete scan across all active verticals may generate removals
- [ ] Resource health states: working / stale / needs-browser, and a re-reconnaissance prompt
- [ ] Vertical scoping honoured — inactive verticals are never fetched

## Tests owed
- **integration:** each tier fetches correctly against a local fixture server
- **integration:** a resource failing at `endpoint` demotes to `browser` and is marked, and the scan continues
- **integration:** one failed resource does **not** fail the whole scan, and an incomplete scan produces **0 removals**
- **integration:** a promotion added to the fixture list page appears in the next run
- **integration:** every promotion on the fixture list page is followed to its own page, and its logic comes from that page only — never from the card
- **integration:** an item page that fails to load does not change its promotion's logic in the diff; the scan is marked incomplete for that resource
- **integration:** a deliberately broken manifest marks the resource stale and produces 0 removals
- **unit:** request spacing — assert on the scheduler, not on wall-clock timing
- **unit:** `ssr` and `endpoint` resources are fetched with **no browser launched**. Assert the Playwright client is never constructed

## Human tasks · gate G6
- [ ] Decide and provision egress from an allowed country, or record the decision that geo-gated sites are extension-only
- [ ] Run 7 consecutive unattended nightly runs against the 3 real targets. Record the completeness metric per run and the tier-refusal rate

## Acceptance
```
pnpm verify:s08
```

## Thresholds — gate G7
- **7 consecutive** unattended nightly runs
- `ssr` and `endpoint` resources fetched with **zero** browser launches
- a new promotion on the list page appears in the following run

## Stop if
- G6 is unresolved. Without egress the nightly runs cannot be measured honestly, and a run that fails on geography tells you nothing about the fetcher
