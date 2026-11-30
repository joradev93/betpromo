# S10b — Data screens

> **Owner decisions, 2026-11-30.**
> - Coverage is by comparison row · reward form (option B). This supersedes "component types".
> - Screen data comes from the tables added in S10b (variant 1; migration `0005_data_screens.sql`).
> - Compliance results are stored, not computed on read.
>
> Spec: `docs/superpowers/specs/2026-11-30-s10b-data-screens-design.md` · Plan: `docs/superpowers/plans/2026-11-30-s10b-data-screens.md`

**Owner:** agent · **Depends on:** S10a, S04, S06 · **Blocks:** S10e, S12

The first screens with real data behind them, and the first place the product's value is visible. Built before onboarding on purpose.

Screens: dashboard (09), competitor detail (10), comparison and gaps (11), compliance review (12).

## Read first
- `docs/design-brief.md` §8 — the per-screen briefs and copy samples
- `docs/01-v1-specification.html` stages 09–12

## Every screen owes four states
`default` · `loading` (skeletons) · `empty` · `first-run` (no history). A screen with only its default state built is not done.

## Tasks
- [ ] **Dashboard** — KPI strip under the em-dash rule, verticals column, three-row competitor table, alerts panel. Same screen for the no-website operator, with empty states, not a second design
- [ ] **Competitor detail** — promotion table, vertical-coloured badges paired with text labels, row expands to show extracted fields beside the original wording, link out to real terms
- [ ] **Comparison and gaps** — coverage matrix per vertical, `<AbsentVertical>` cells, gap summary line that states exclusions. A dual-vertical operator gets two tables, never one blended list
- [ ] **Compliance review** — flag cards with rule id, citation link, severity; `<NotAssessedRow>` for unobservable rules and uncovered jurisdictions
- [ ] Component types count toward coverage — free spins inside a welcome package marks free spins covered

## Tests owed
- **e2e:** all four states, all four screens
- **e2e:** first-run dashboard renders em-dashes with captions and **no digit** in any history-derived slot
- **e2e:** a competitor with no casino renders "no casino", is excluded from the gap count, and the summary line says so
- **e2e:** an uncovered jurisdiction renders a not-assessed row — assert it is present, not merely that no flag appeared
- **e2e:** every flag on screen carries a rule id and a link that resolves
- **unit:** coverage counts component types, proven with the welcome-package fixture
- **e2e:** vertical colour is never the only carrier of meaning — every coloured badge has a text label

## Acceptance
```
pnpm verify:s10b
```

## Stop if
- Data needed by a screen does not exist yet. Do not fabricate it into the app — the empty state is the correct answer
