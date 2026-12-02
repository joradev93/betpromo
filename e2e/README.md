# e2e

Playwright tests live here. Screens arrive from S10a onwards.

The design brief requires four states per screen — `default`, `loading`, `empty`, and where
applicable `first-run` — for all 19 screens. A screen with only its default state tested is
not done (`AGENTS.md`, "Frontend e2e specifically").

## Databases and servers

| Server | Database | Projects |
|---|---|---|
| `localhost:3100` | `betpromo_e2e` | `setup`, `chromium`, `extension` |
| `localhost:3101` | `betpromo_e2e_onboarding` | `onboarding` (S10d) |
| `localhost:3103` | `betpromo_e2e_scan` | `scan` (S10f), with the test-only scan worker |

The servers run the same production build (`playwright.config.ts` builds once, then starts it
three times) and read separate e2e databases (`db/e2e.ts`). Create or migrate them with
`pnpm db:up && pnpm db:e2e` before a run.

## Logged in (S10d)

Every app screen needs a session. The `setup` project (`auth.setup.ts`) logs in once on port 3100
as `e2e@betpromo.test` and saves the browser state to `e2e/.auth/user.json` (git-ignored);
`chromium` and `extension` depend on it and start from that state. On a database with no account
it signs the account up first; afterwards it logs in. The extension's persistent context does not
apply `storageState`, so `extension/extension.spec.ts` adds the saved cookie itself.

`betpromo_e2e` allows one account. If it holds another one (for example from a manual sign-up),
the setup stays on `/sign-in`: empty `users` in `betpromo_e2e` and run again.

The S10d suite (`s10d/`, project `onboarding`) needs sign-up open and no workspace, so it runs
logged out against its own server and database. `s10d/db.ts` resets that database; it belongs to
S10d only. Run it alone with `pnpm exec playwright test e2e/s10d --project onboarding` (file
filters before `--project`: the flag takes several values).

## Onboarding and capture (S10d)

| File | What it covers |
|---|---|
| `s10d/auth.spec.ts` | Sign-up, log-in, log-out, sign-up closed, the access gate |
| `s10d/onboarding.spec.ts` | The wizard: empty and restored draft, draft expiry and contents, live products line, domain chips, live extension detection, uploads (UI and endpoint), nothing written before create, one create |
| `s10d/capture.spec.ts` | `/scan/sources` in four states, and the links between `/scan`, `/scan/sources` and the dashboard. `/scan` itself is tested in `s10f/` (S10f replaced S10d's learning without a run) |

Each file resets `betpromo_e2e_onboarding` and signs the owner up again (`s10d/session.ts`), so
the `onboarding` project runs one file at a time (`workers: 1` in `playwright.config.ts`), also
under `--repeat-each`. `s10d/seed.ts` writes the capture states with the product's own writers:
onboarding's `createProject`, S07's `saveManifest` with a recorded manifest from
`fixtures/recon`, the capture screen's `storeLearningFailure`, and the identity engine with the
worker's `recordScan` for a server scan. Users and sessions are kept.

The extension is replaced by a double (`support/extension-double.ts`): the test scripts its
answers to `ping`, `recon` and `recon_status`, can switch it on in an open page, and reads how
often it was pinged and which pages it was asked to learn. The page reads as Google Chrome while
the double is installed. Its state resets on every navigation, like an extension that restarted.

## Manual scan (S10f)

`s10f/scan.spec.ts` (project `scan`) tests `/scan`: no extension message and no run before the
click; confirm, learning lines live, reading steps live with a page in progress before the next
event; reload mid-run; worker not running; run ended and "Run new scan"; the month limit; a failed
learning, a missing extension and Stop while learning; the four states.

The reading is done by a test-only worker, `apps/worker/src/test/serve-fake.ts`, started by
`playwright.config.ts` on the same database: the real worker loop and run executor with a scripted
model (it answers each promotion page with one casino promotion, with usage) and the worker's
local test site on 127.0.0.1. It never loads `.env`, refuses any database but `betpromo_e2e_scan`,
reaches no host name, and no product file imports it. Its control port (127.0.0.1:4103) lets a
test hold the model at a gate, read the number of calls, pause and resume the worker, and fetch
the local site's manifest; `s10f/seed.ts` stores that manifest under each learned competitor's
domain. Run it alone with `pnpm exec playwright test e2e/s10f --project scan`.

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
writes. A seed truncates only the tables it owns, never `site_manifests` (S07) or `users`.

The states share one database, so `s10b-data-screens.spec.ts` runs serially and holds a Postgres
advisory lock for its whole run: parallel workers (`--workers`, `--repeat-each`) wait for each
other instead of reseeding under one another.

## Settings (S10c)

`s10c/settings.spec.ts` (project `chromium`) tests `/settings` in the S10b seeded states
(`empty`, `first-run`, `default`) and its loading state: the operator's own compliance rules
editor (add, edit, delete, plain words only), removing a competitor (exact counts, the history
start date or an em-dash, Cancel focused) and the product-mix banner. It takes the same advisory
lock as `s10b-data-screens.spec.ts`, so the two files never reseed under each other. The seed
empties `own_rules` too, because an own rule changes the ruleset version every seeded compliance
result carries.

## The line page: draft, chat and export (S10h)

`/generate` and `/generate/[id]` are gone (owner decision, 2026-12-02). `s10h/line-page.spec.ts`
covers /compare's order and tints, the line chat on a line with no draft, a draft the chat creates
after a discussed change, and the stance and generation limits on Settings. `s10h/draft-tab.spec.ts`
carries the S10c draft tests onto the line page's draft tab: values with their sources, a chat edit
and a 40x wagering against a 35x own rule, export with the disabled options at 40%, a word your rule
forbids, the terms-link rule, and the loading skeleton. `s10h/line-chat.spec.ts` is the S10g AI chat
suite on the line page. Every chat turn is the scripted model; no test calls the Claude API.

## AI chat (S10g)

`s10h/line-chat.spec.ts` (moved from `s10g/ai-chat.spec.ts` with the line page; project `chromium`)
tests the AI chat on a draft's line page: the steps and
the reply of a turn on its way, the change on the card and in the compliance panel, the stored
answer after a reload ("Worked for N s", steps closed), Stop while a turn runs, and the limit
notices. The main server (port 3100) answers the chat with a scripted model
(`BETPROMO_E2E_FAKE_CHAT=1` in `playwright.config.ts`; `e2eChatModel` in
`packages/generation/src/agent/fake-model.ts`): a turn thinks, sets the first component's
wagering requirement to 40x and answers "Done."; a message asking to create the draft creates it
from the operator's promotion on the line with wagering at 20x. Every e2e web server runs with
`ANTHROPIC_API_KEY` empty, so no test reaches the Claude API. The seed empties `ai_calls` with the
generation tables; the suite takes the same advisory lock.
