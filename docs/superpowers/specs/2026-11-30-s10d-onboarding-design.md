# S10d — Onboarding, auth, capture UI: design

Status: draft for owner review (2026-11-30). Phase file: `docs/phases/S10d-onboarding.md`.
Sources: `docs/01-v1-specification.html` stages 01–08, `docs/decisions.md` (1–10, 12–14, 21,
23, "MVP product scope", "Accounts and email verification"), `docs/design-brief.md` §7a and §8
screens 2–10.

## 1. Intent

S10d is the path a new operator takes from an empty installation to a project: create an
account, describe the business, name the competitors, install the extension, review, create.
After the create click the operator sees, per competitor and per own source, what happens next
and why — honestly, including what is not running yet.

It is built late on purpose (phase file): the extension step, the capture log and what "ready to
scan" promises are now known from S07 and S08.

## 2. Owner decisions (2026-11-30)

| # | Decision |
|---|---|
| O1 | **One operator per installation (MVP).** Accounts guard the single `workspace` row. No `workspace_id` on any table. Multi-tenant is later work, not MVP. |
| O2 | **No email verification.** No email is sent, nothing asks for it, no reminder. |
| O3 | **No real scan after "Create project".** S08a (scheduler) and S08b (real sites) are `pending`. The create click queues nothing that runs by itself; the screens show each item as waiting, with the reason. |
| O4 | Own promotions (website URL, uploaded documents) are stored at create and wait too: no model call in S10d. |
| O5 | The proposals in §5 were approved as a whole ("всё правильно"). |

Approaches considered:

| Topic | Options | Chosen | Why |
|---|---|---|---|
| Accounts | A: one operator per installation · B: multi-tenant (`workspace_id` everywhere) | A | B rewrites S08, S10b and the worker for customers who do not exist yet |
| First scan | A: honest wait · B: on-demand runner, real sites switched off by a setting · C: real scan now | A | C breaks the S08b hold and costs model money; B is more work the owner did not want now |
| Auth code | own code on `node:crypto` · an auth library | own code | One account, email + password only; no new dependency |

## 3. Goals, non-goals, anti-goals

**Goals**
- Sign up, log in, log out. Only the first person can sign up.
- Onboarding steps 1–5 with a 3-day local draft. Only the create click writes to the database,
  in one transaction.
- A capture screen and a sources screen that show real state: what is learned, what needs the
  extension, what waits, what was skipped and why.
- Learning a new competitor site with the extension, from the capture screen, with the blocked
  state and auto-resume on install.
- Every existing e2e suite (S07, S10a, S10b) keeps passing behind the new login.

**Non-goals (MVP)**
- Email of any kind: verification, password reset email, invitations.
- Password reset in the UI. Reset is a terminal command (§6.6).
- Several users or several operators per installation.
- Running a server scan or parsing own sources (S08a/S08b, model cost).
- Settings (product mix, competitors, own rules) — S10c.
- Landing page and "resume setup" from it — S10e.
- Login rate limiting (one installation; recorded as a risk, §11).

**Anti-goals** — the work fails even if it runs, when:
- any copy promises timing the product does not keep ("daily", "overnight", "tonight",
  "within an hour", "in a few minutes");
- a waiting or skipped item looks done, or a count shows `0` where nothing was read (rule 6);
- anything reaches the database before the create click;
- the draft holds a password, a session token or file contents;
- the log shows machinery (a CSS selector, a path, a regex).

## 4. Constraints from the project

- Next.js 16 app in `apps/web`, server components and server actions, Tailwind + shadcn/ui, the
  S10a primitives (`<HistoricValue>`, `<NotAssessedRow>`, `<SoonBadge>`, `<DestructiveConfirm>`,
  skeletons). The honesty guard `tests/guards/ui-honesty.unit.test.ts` applies to new screens.
- Desktop only, min-width 1280; dark only; no spinners on page load.
- MVP products: only `casino` and `live_casino` can be chosen; `sports_betting`, `poker`,
  `bingo` render disabled with `soon` (`docs/decisions.md`, "MVP product scope").
- The competitor limit is configuration, never a literal (decision 21).
- The extension talks to the app through `externally_connectable` messages
  (`apps/extension/src/messages.ts`: `ping`, `reload`, `recon`, `recon_status`; S10d uses all
  but `reload`). The recon log is already
  plain language with skipped lines (`apps/extension/src/recon/log.ts`, `LOG_FORBIDDEN`).
- A learned site is a `site_manifests` row keyed by domain; the extension posts it to
  `/api/extension/manifest` (S07).

## 5. User journey and screens

```
/sign-up ─┐
/sign-in ─┴→ (no workspace) /onboarding?step=1 … step=5 → [Create project] → /scan
                                                                        └→ /scan/sources
          → (workspace exists) /dashboard
```

### 5.1 Sign up / log in (screen 2)

- `/sign-up`: email, password, confirm password, "Create account", "Already have an account?
  Log in". No SSO, no social, no "or continue with".
- `/sign-in`: email, password, "Log in". No "Forgot password" link.
- Sign-up is open only while the `users` table is empty. After that `/sign-up` shows "This
  installation already has an account." with a link to log in, and the action refuses.
- Password: at least 10 characters (builder may not lower it). Confirm must match. Email is
  trimmed and lower-cased, must contain `@` and a dot after it.
- After sign-up or log-in: to `/onboarding` when no workspace exists, else `/dashboard`.
- Errors are inline and plain: "Email or password is wrong." (never which one).
- Log out: in the top-bar avatar menu. Deletes the session row and the cookie.

### 5.2 Onboarding (screens 3–7)

One route, `/onboarding`, step in the query (`?step=1`…`5`) so Back/Forward work. A step
indicator "Step N of 5". Copy from `docs/design-brief.md` §8 copy samples.

| Step | Fields and behaviour |
|---|---|
| 1 Profile | Company name (required). Primary region (required, free text). Licences: UKGC and MGA as toggles plus "+ add" for any other licence name (free text). Products: five checkboxes; casino and live casino enabled, the other three disabled with `<SoonBadge>`. A live line under them: "2 product types selected — casino and live casino promotions will be read." (count and list follow the selection). At least one product required. |
| 2 Your setup | "Do you already have a website?" Yes / Not yet. Yes shows an optional promotions-page URL. Document upload (PDF, DOCX, TXT, CSV, XLSX; max 5 MB each, max 5 files). Upload stores the file in staging (§6.4) and shows name and size. **Nothing is read or parsed.** |
| 3 Competitors | URL input. Each entry becomes a domain chip as typed (`new URL`, hostname lower-cased, leading `www.` removed). Per chip: "ready to scan" when `site_manifests` has the domain, else "new site". Counter "N of L used" where L is the configured limit; input disabled at L. Duplicates and the operator's own domain are refused with a reason. At least one competitor is required: Continue is disabled until one is added (owner decision, 2026-11-30, replacing "Skip for now"). |
| 4 Extension | Download (existing `/api/extension/download`), the 4-step guide, live detection: `ping` every 1 s flips to "Extension detected — connected" without reload. A non-Chrome browser gets a plain message instead of the download. "I'll do this later" with one line: "Sites that block automated readers can't be read until the extension is installed." |
| 5 Review | Every value shown with an Edit link to its step. Extension row shows connected / not installed. "Saved on this device for 3 days." CTA "Create project and start generating" (decision 9). |

**Draft (decision 10, 23).** `localStorage` key `betpromo.onboarding.v1`:

```ts
interface OnboardingDraft {
  version: 1;
  savedAt: string;            // ISO; the draft is discarded when older than 3 days
  step: 1 | 2 | 3 | 4 | 5;
  company?: string;
  region?: string;
  licences: string[];
  products: Product[];
  hasWebsite?: boolean;
  promotionsUrl?: string;
  files: { id: string; name: string; size: number }[];   // staging references only
  competitors: { url: string; domain: string }[];   // URL as typed, normalised domain
  extensionLater?: boolean;
}
```

Written on every change. Never a password, session token or file bytes. Read on load; when
`savedAt` is older than 3 days it is removed and the form starts empty. Cleared after a
successful create.

**Create (decision 9).** One server action, one transaction (§6.3). On success: clear the draft,
go to `/scan`. On failure: nothing is written, the review stays, an inline error says the
project was not created.

### 5.3 Capture — `/scan` (screens 8 and 9)

Title "Your first scan". One block per competitor; inside it, a log of steps. Each step has a
state: **done**, **in progress**, **waiting**, **skipped** (with reason). States come from data
(`site_manifests`, `scan_runs`, the extension's `recon_status`), never invented.

Per competitor:

| Situation | What the block shows |
|---|---|
| Domain already learned (`site_manifests` row) | done "Already learned — BetPromoAI knows how to read this site"; waiting "Server scan — not run yet" |
| New site, extension connected | Learning starts by itself (one site at a time) **unless the last attempt failed** (`competitor_learning.last_failure`, §6.1). Live lines from `recon_status` (they already include "Skipped Poker — you don't run it"). On success: done "Learned"; then waiting "Server scan — not run yet". On failure: the failure is stored, the reason is shown in plain words with a "Try again" button, and it is not retried by itself — so a reload never reopens the competitor site on its own |
| New site, no extension / not Chrome | The extension-required block (screen 9): which competitor, why ("this site is learned in your own browser"), download and guide inline. Detection keeps polling; on install the block goes away and learning starts for this competitor, from where it stopped. Other competitors are not held. |
| A scan run exists (`scan_runs`) | done "Server scan — N promotions" from its counts |

A "Stop" control stops starting the next site. The current one finishes; the copy says so
("Stops after the current site"). The extension has no cancel message and S10d does not add
one. The page can be left: the run is the extension's. The run id per domain is kept in
`sessionStorage` so a return in the same tab shows the live status; the lasting outcome (learned
= `site_manifests` row, failed = `competitor_learning.last_failure`) is on the server, so a new
tab or another day shows the same state. Learning uses the page URL stored at create
(`competitor_learning.url`), never the bare domain.

Own sources appear as their own block: "Your website" (or skipped "No website address was given
at setup" — the database cannot tell "Not yet" from "Yes" without a URL), each uploaded file — all waiting "Reading your promotions — not run yet".

### 5.4 Sources — `/scan/sources` (screen 10)

"Reading your sources". One row per source: your website, each file, each competitor. Status
pill and per-vertical count pills for the active verticals. A source with no run shows `—`
with the caption "not read yet" (rule 6), never `0`. A competitor with a scan run shows its
per-vertical counts (S10b `verticalCounts`). Loading state: skeleton rows.

### 5.5 Four states

| Screen | default | loading | empty | first-run |
|---|---|---|---|---|
| Sign up / log in | form | — (static) | sign-up closed message | — |
| Onboarding | draft restored | — (client) | no draft | — |
| Capture | mixed learned / waiting / blocked | skeletons | no competitors and no own sources: "Nothing to scan yet" | everything waiting |
| Sources | some counts | skeletons | no sources | all `—` |

"—" = not applicable; the e2e asserts the applicable ones.

### 5.6 Access rules

- Without a session every app route goes to `/sign-in`. Allowed without a session: `/sign-in`,
  `/sign-up`, `/api/extension/*` (the extension posts manifests without the app cookie, as in
  S07), static assets.
- With a session and no workspace, every app route except `/onboarding`, `/extension`,
  `/primitives` (the S10a design review route) and `/api/*` goes to `/onboarding`.
- With a workspace, `/onboarding` goes to `/dashboard`.

## 6. Data and server

### 6.1 Migration `0006_accounts.sql`

```sql
CREATE TABLE users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,         -- scrypt: "scrypt$N$r$p$salt$hash", base64
  created_at timestamptz NOT NULL
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,         -- sha256 of the cookie token; the token itself is never stored
  user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
ALTER TABLE workspace ADD COLUMN region text;          -- NULL on rows from before S10d
CREATE TABLE own_sources (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('website', 'document')),
  ref text NOT NULL,                    -- the URL, or the stored file name under the uploads dir
  name text NOT NULL,                   -- what the operator sees: the URL or the original file name
  size_bytes integer,                   -- documents only
  added_at timestamptz NOT NULL
);
-- The page a competitor is learned from, and the last failed attempt. The worker's
-- scan_targets stays unchanged (it reads manifests, not URLs).
CREATE TABLE competitor_learning (
  competitor_id text PRIMARY KEY REFERENCES scan_targets (competitor_id) ON DELETE CASCADE,
  url text NOT NULL,                    -- the promotions-page URL as the operator gave it
  last_failure text,                    -- plain-language reason; NULL when none or after success
  last_attempt_at timestamptz
);
```

The capture screen writes `last_failure` / `last_attempt_at` through a server action when a
learning run fails, and clears `last_failure` when a run succeeds. These writes happen after
create, so they do not touch the "nothing before create" rule.

The onboarding-finished flag the spec asks for (stage 01) is the existence of the `workspace`
row: it is created only by the create click.

### 6.2 Sessions

Random 32-byte token in cookie `bp_session` (`httpOnly`, `SameSite=Lax`, `Secure` when served
over https, `Path=/`). Server stores `sha256(token)`. Lifetime 30 days, not sliding. Next.js
`proxy.ts` (Next 16's middleware, Node runtime) runs the full check on every matched request,
client-side navigations included: no cookie → no database access; a cookie → session row (exists,
not expired) → workspace exists → the access rules of §5.6. The server layout repeats the check,
and every server action checks the session. `/sign-in` and `/sign-up` are always let through; the
pages redirect a really-logged-in user themselves, so a cookie that outlives its session row
cannot loop. (Changed during implementation, 2026-11-30: a layout is not re-run on client-side
navigation, so a cookie-only proxy let a stale session reach app pages.)

### 6.3 The create action

Input: the draft, validated again on the server with zod (same rules as the UI, limit from
config). In one transaction:
1. `workspace` row (`name`, `region`, `website` = promotions URL or NULL, `products`,
   `jurisdictions` = licences, `competitor_limit` = configured limit, `created_at`).
2. `own_sources`: one `website` row when a URL was given; one `document` row per staged file,
   after moving the file from staging to the uploads dir.
3. `scan_targets`: one row per competitor through the worker's `saveTarget`
   (`competitor_id` = `c-` + random UUID, `domain`, `active_verticals` from the products,
   `egress` = `{"kind":"direct"}`, `enabled` = true). The web app imports
   `apps/worker/src/targets.ts` by relative path, as `e2e/s10b/seed.ts` does for
   `record-scan.ts`; the worker package entry pulls in Playwright and the parser and must not be
   imported.
4. `competitor_learning`: one row per competitor with the URL as typed.

The create function takes its writers as dependencies (`createProject(client, input, deps)`),
so the integration test can make the last write throw and prove nothing stayed.

Nothing else is queued (O3): no `scan_jobs` row. A workspace that already exists makes the
action refuse. File moves happen before commit; if the transaction fails, moved files are
moved back (or left in staging, which is cleaned anyway).

### 6.4 Uploads

`POST /api/onboarding/files` (session required), multipart, one file. Checks the extension and
`detectFormat` from `@betpromo/documents`, size ≤ 5 MB. Stores bytes at
`<uploads>/staging/<uuid>` and returns `{ id, name, size }`. No database row. `<uploads>` is
`BETPROMO_UPLOADS_DIR`, default `data/uploads` at the repo root (git-ignored). Staging files
older than 3 days are deleted on the next upload or create (lazy cleanup). Removing a file in
step 2 deletes its staging file.

### 6.5 Configuration

`apps/web/src/data/config.ts` gains `defaultCompetitorLimit()`: `BETPROMO_COMPETITOR_LIMIT`
when set to a positive integer, else 3. Before a workspace exists (onboarding UI and the create
validation) it is the limit, and create copies it into `workspace.competitor_limit`. After
create, `workspace.competitor_limit` is the limit everywhere (S10b already reads it; S10c
settings will too). The file's header line "the competitor limit is not here" is updated to say
this. A unit test sets the variable to 5 and asserts onboarding allows 5.

New dependencies of `apps/web`: `zod` and `@betpromo/documents` (workspace packages already in
the repo).

### 6.6 Password reset

`pnpm auth:reset-password <email>`: prompts for the new password twice on the terminal (no
echo), writes the new hash, deletes that user's sessions. The only reset path in the MVP.

## 7. Copy rules

- Every onboarding and capture string comes from one file per screen, so the forbidden-claims
  test can read them.
- Forbidden (case-insensitive) in onboarding, capture and sources screens: "daily", "every
  day", "overnight", "tonight", "every night", "within an hour", "in minutes", "minutes",
  "hours", "real-time", "instantly", "automatically every".
- The existing `/extension` page sentence "BetPromoAI reads the site overnight without it" is
  a timing promise not kept today; S10d rewords it.
- The CTA "Create project and start generating" is decision 9 and stays, although generation
  arrives in S09/S10c.

## 8. Tests

Phase-file tests, mapped:

| Test | How |
|---|---|
| e2e four states of every screen | §5.5 table, per applicable state |
| e2e draft survives a closed tab, expires at 3 days, holds no credentials and no file contents | close and reopen the page in the same context; `page.clock` past 3 days; read `localStorage` and assert the parsed object has only §5.2 keys, no value equal to the typed password, no file bytes |
| e2e nothing server-side before create; create is all-or-nothing | count rows of `workspace`, `own_sources`, `scan_targets` before step 5 = 0; after create = expected. All-or-nothing: an integration test runs `createProject` with a `deps` writer that throws on the last write and asserts zero rows in all four tables and the staged files still in staging |
| e2e chain-of-thought shows skipped steps with reasons, no CSS selector | seed a recon result through a test double of the extension bridge; assert "Skipped" lines and run `LOG_FORBIDDEN` on the rendered text |
| e2e blocked state auto-resumes on install | the extension bridge test double answers `ping` with nothing, then with `pong`; the block disappears and learning starts for that competitor without reload |
| e2e product type changes the count live | toggle casino / live casino, assert the line |
| unit competitor limit from configuration | `BETPROMO_COMPETITOR_LIMIT=5` |
| e2e no forbidden claims | §7 list against the rendered text of every onboarding and capture state |

Extra tests this design adds:
- unit: password hash and verify; session token is never stored in clear.
- integration: sign-up refuses when a user exists; expired session is refused.
- e2e: every other suite (S07, S10a, S10b) runs logged in through a shared Playwright setup
  that signs up once into the e2e database and saves `storageState`.

**E2e databases.** S10d's suite needs an empty `users` table (sign-up open) and no workspace,
while the other suites need one signed-up user. So S10d runs as its own Playwright project
against its own database `betpromo_e2e_onboarding` (created and migrated like `betpromo_e2e` in
`db/e2e.ts`) and its own web server on another port. The other suites keep `betpromo_e2e`, the
shared login and the S10b seed lock.

**Extension bridge test double.** The web app reaches the extension through one module
(`apps/web/src/lib/extension-bridge.ts`, wrapping `chrome.runtime.sendMessage` with
`EXTENSION_ID`). E2e injects a stand-in through `page.addInitScript` that answers `ping`,
`recon`, `recon_status` from a script the test controls. The S07 suite keeps covering the
real extension.

Acceptance: `pnpm verify:s10d` — typecheck, lint, format, unit, integration, db and e2e
steps, like S10b.

## 9. Left to the builder

- Component structure, file names inside `apps/web/src/app/(auth)` and `(onboarding)` route
  groups, styling within the design brief.
- The exact plain-language lines for capture states other than those quoted here, under §7.
- How Playwright's shared login is wired, as long as every suite passes.
- Where the "Stop" and "Try again" controls sit.

## 10. Builder's calls already made (flagged for the owner)

- Routes `/sign-up`, `/sign-in`, `/onboarding?step=N`, `/scan`, `/scan/sources` (spec URLs).
- Region is free text; licences are UKGC / MGA toggles plus free text.
- Password minimum 10 characters; session 30 days, not sliding.
- Upload limits: 5 MB per file, 5 files (owner decision 2026-11-30; was 20 MB and 10).
- Workspace row existence is the onboarding-finished flag.
- `/api/extension/*` stays reachable without login (S07 behaviour).
- Competitor page URLs and the last learning failure live in a new `competitor_learning` table;
  a failed site is not retried by itself.
- `/primitives` is reachable without a workspace (still behind login).
- `workspace.competitor_limit` is the limit after create; the setting is only the default.
- S10d's e2e uses its own database and web server.

## 11. Risks and open items

- `/api/extension/manifest` accepts posts without a session. On a public server anyone could
  write a manifest. Fine for a local MVP; must be closed before S13.
- No login rate limiting.
- After create, nothing runs until S08a/S08b: the dashboard stays at first-run (em-dashes).
- S10c's Settings will edit products and competitors; it must reuse §6.3's validation and
  `saveTarget`.
- The S10b open item "S10d must write workspace / own_promotions and call checkOwnPromotion"
  is narrowed: S10d writes `workspace` and `own_sources`; `own_promotions` and
  `checkOwnPromotion` wait for the parsing of own sources (after S08b, O4).
