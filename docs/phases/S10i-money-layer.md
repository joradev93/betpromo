# S10i — Money layer

> **Owner decisions, 2026-12-03** (`docs/superpowers/specs/2026-12-03-money-layer-design.md`).
> - Go beyond "they have it, you don't": price every casino promotion component whose stated terms
>   allow it — value per player (the operator's cost), break-even wagering, headline against value,
>   totals for prize pools — inside the platform, never a separate product.
> - **Level 1 only**: plain formulas on the parsed terms; no simulation, no operator-data KPIs.
> - **Approach A, in steps.** This phase holds steps 1 (formulas) and 2 (Money block on every
>   promotion card, money rows in "Compare all"). Step 3 ("what if" on the draft) and step 4 (RTP of
>   named games, chat tool) get their own plan after the owner checks step 2 on real data.
> - O0: no wagering stated → "up to X (wagering not stated)". O1: live casino RTP 94–99.5% (slots
>   94–97%). O2: no expert review gate; every figure says "estimate".
>
> Spec: `docs/superpowers/specs/2026-12-03-money-layer-design.md` · Plan: `docs/superpowers/plans/2026-12-03-money-layer.md`

**Owner:** agent · **Depends on:** S10h · **Blocks:** nothing

## Read first
- The spec and the plan above
- `docs/design-brief.md` §7a (honesty conventions)
- `docs/decisions.md`, "Money layer (S10i)"

## Tasks
- [x] Phase scaffolding: this file, the plan row, `pnpm verify:s10i`, package `@betpromo/economics`
- [x] The maths (`packages/economics/src/maths.ts`)
- [x] One component (`packages/economics/src/estimate.ts`)
- [x] The whole promotion: levels, tiers, totals (`packages/economics/src/promotion.ts`)
- [x] "Money (estimate)" on every promotion card (`apps/web/src/components/promotion/money-section.tsx`)
- [x] Money rows in "Compare all"
- [x] End-to-end test (`e2e/s10i/money.spec.ts`)
- [x] Step 3: "What if" on the draft tab (`what-if-panel.tsx`, `packages/economics/src/what-if.ts`; plan `docs/superpowers/plans/2026-12-03-money-layer-what-if.md`)

## Acceptance
`pnpm verify:s10i` (needs port 3100 free for e2e). The phase stays `todo` until the owner checks
step 2 on real data.
