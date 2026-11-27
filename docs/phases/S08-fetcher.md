# S08 — Server-side fetcher and schedule

**Owner:** agent · **Depends on:** S02, S04, S07 · **Blocks:** S08a, S08b, S10d

**Split again on 2026-11-27 (owner decision).** The scheduler work left after this phase (a job
from an earlier night, the `--night` check, the unattended night start) is `S08a-scheduler.md`.
This phase keeps the night plan, the queue and the night run it built.

**Split on 2026-11-16 (owner decision).** This phase builds the fetcher, queue and schedule, and
proves them against a local fixture server only. The unattended nightly runs on real sites, and
the egress decision they need (**G6**), moved to `S08b-nightly-runs.md`, which is `pending`.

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
- [ ] Egress configuration per competitor — see G6. Two of three known targets refuse by IP country, and that is not solvable by fetching better. Only `direct` (the machine the worker runs on) is implemented here; regional routes wait for the G6 decision in S08b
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

## Acceptance
```
pnpm verify:s08
```

## Thresholds — gate G7 (confirmed 2026-11-16)
- `ssr` and `endpoint` resources fetched with **zero** browser launches
- a new promotion on the list page appears in the following run

## Stop if
- A test would need a real site. Every test here runs against the local fixture server; real
  sites are S08b
