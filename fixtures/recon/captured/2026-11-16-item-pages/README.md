# Item pages captured on 2026-11-16 (D14) — not in the corpus yet

28 capture bundles (`pnpm capture import <file>` format: `version`, `url`, `captured_at`,
`viewport`, `html`), taken by the agent in the owner's Chrome at the owner's request, from the
promotions' own pages found by the S07 G4 replays and not yet in the corpus:

- vbet.am: 21 pages (`001`–`013`, `015`–`022`); vbet 995989 ("ԻՎԵՆԹԲՈւՔ", feed only) was skipped:
  its page does not open for a visitor.
- totogaming.am: 7 pages (`023`–`029`).

Not captured: 5 pages on sport.totogaming.am (sport-tournament, sports-super-tools, sport-jackpot,
sport-super-promotions, sport-app) — Chrome had no local-network-access permission for that site.

Next (after S03): import each bundle with `pnpm capture import`, add a provisional `expected.json`,
draft ground truth with `pnpm parse:agent --only <ids>`, owner approves the batch (D8); update the
corpus size pinned in `scripts/eval/fixtures.unit.test.ts`.
