# e2e

Playwright tests live here. Screens arrive from S10a onwards.

The design brief requires four states per screen — `default`, `loading`, `empty`, and where
applicable `first-run` — for all 19 screens. A screen with only its default state tested is
not done (`AGENTS.md`, "Frontend e2e specifically").

## Database

The web server under test reads a separate e2e database, `betpromo_e2e` (`db/e2e.ts`;
`playwright.config.ts` passes it as `DATABASE_URL`). Create or migrate it with
`pnpm db:up && pnpm db:e2e` before a run.

## Seeded states (S10b)

`s10b/seed.ts` writes one state of the data screens into the e2e database:

| State | What it holds |
|---|---|
| `empty` | A workspace (casino; UKGC and Curacao), no competitors, no own promotions |
| `first-run` | Casino and live casino; three competitors with one complete scan each (one has no casino); own promotions with their compliance results |
| `default` | As `first-run` plus a second scan per competitor: a new promotion, a provisional match, a gap, and one cited breach |

Promotions are corpus ground truth (`fixtures/*/expected.json`, casino and live casino
components). Records, the change log and compliance results are made by the product's own code
(identity engine, worker change log, `checkOwnPromotion`), so the rows are the shape the app
writes. A seed truncates only the tables it owns, never `site_manifests` (S07).

The states share one database, so `s10b-data-screens.spec.ts` runs serially and holds a Postgres
advisory lock for its whole run: parallel workers (`--workers`, `--repeat-each`) wait for each
other instead of reseeding under one another.
