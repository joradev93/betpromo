# S07 — Extension: reconnaissance and manifest

**Owner:** both — real sites and a real browser need a human (**G4**)
**Depends on:** S02, S03 · **Blocks:** S08, S10d

The extension is a **reconnaissance tool run once per site**, not a scraper run every night. It works out how the data can be reached; the server reaches it thereafter.

**Changed under G10 (2026-11-14, 2026-11-15):** reaching each promotion's **own page** is
mandatory, not optional. A list page only finds promotions: from a card the system keeps the
name, presence and link; logic, amounts and terms come only from the promotion's own page
(`docs/logic-taxonomy.md` rule 2.4). Owner decisions, 2026-11-14 and 2026-11-15.

## Read first
- `fixtures/probe/verdicts.md` — the cascade tiers this must produce
- `docs/01-v1-specification.html` stage 07 — page patterns and protections
- `docs/decisions.md` — decisions 7, 12, 18

## Tasks
- [ ] Chrome MV3 extension proper
- [ ] **Reconnaissance on first visit:** find the promotions list page, extract the URL of every promotion, observe network calls, classify each level against the cascade. The manifest must reach **every promotion's own page** (or the endpoint that carries its full description and terms), not only the list
- [ ] Page patterns — static grid, tab filter, modal, side drawer, paginated, client-rendered, login-gated — used only to *reach* the list and the items, not to read them every night
- [ ] `packages/manifest`: per resource — `url`, cascade tier, how to fetch it, extraction rule. **One format, consumed by both the extension and the worker.** Versioned
- [ ] **The item list is stored as a rule, not as a list.** A rule for extracting item URLs from the list page. Storing the URLs themselves means monitoring only the promotions that existed on reconnaissance day, forever
- [ ] Vertical-scoped navigation — a casino-only operator's reconnaissance never opens the sports tab
- [ ] Live install detection, non-Chrome detection
- [ ] Install flow covering all three paths from `docs/distribution.md`

## Tests owed
- **unit:** the manifest format round-trips; an unknown tier is rejected
- **unit:** exactly one implementation of the manifest format exists — assert on the import graph that neither `apps/extension` nor `apps/worker` defines its own
- **unit:** the item-URL extraction rule, run against a fixture list page with a promotion appended, finds the new promotion
- **integration:** a manifest produced from a fixture drives a server-side fetch that returns the same promotion count
- **e2e:** the extension loads, detects itself to the app, and reports a manifest for a fixture page served locally
- **unit:** vertical scoping — reconnaissance for a casino-only operator produces no sports resources
- **integration:** for a fixture list page, the manifest yields an item-page resource per listed promotion, and the parser reads logic from those item pages only

## Human tasks · gate G4
- [ ] Install in real Chrome, run reconnaissance against the 4 live sites: vbet.am, totogaming.am, adjarabet.am, daznbet.fr (vbet.com, meccabingo.com and stake.com were removed from the corpus on 2026-11-15)
- [ ] Confirm the manifest is correct and that the server reproduces the same promotions from it
- [ ] Record acquisition completeness against the human counts recorded in S01
- [ ] Capture the own pages of the promotions listed in the S01 list fixtures where they can be reached (on 2026-11-16: 9 list fixtures and 29 item fixtures over the 4 sites; adjarabet and daznbet are fully covered, totogaming partly, vbet.am has 7 item pages for 25 listed promotions), and add them to the corpus with ground truth (owner approval, D8)

## Acceptance
```
pnpm verify:s07
```

## Thresholds — gate G7 (ratified by the owner 2026-11-16)
- acquisition completeness **≥ 95%** against the human count, on every live target (the 4 sites above)
- a recorded manifest re-reads a site to the same promotion count **5 times**
- item-page coverage **= 100%**: every listed promotion that has its own page has that page in the manifest; a promotion with no own page is recorded as such, never skipped
- exactly **one** implementation of the manifest format

## Stop if
- You are about to record a result from a real site without a human having run it
