# S10d — Onboarding, auth, capture UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sign up / log in for the one operator of an installation, onboarding steps 1–5 with a 3-day local draft and a single-transaction create, and the capture and sources screens that show honestly what is learned, what needs the extension and what waits.

**Architecture:** One migration adds `users`, `sessions`, `own_sources`, `competitor_learning` and `workspace.region`. Auth is own code on `node:crypto` (scrypt, hashed session tokens, `httpOnly` cookie); `proxy.ts` checks the cookie, the app layout checks the session and the workspace. Onboarding is a client wizard on `/onboarding?step=N` whose only server write is the `createProject` action (one transaction). `/scan` learns new sites through the extension (S07 `recon`), records failures, and never starts a server scan (owner decision O3).

**Tech Stack:** TypeScript, pnpm workspaces, Postgres (`pg`), Next.js 16 server components, server actions and route handlers, Tailwind + shadcn/ui (S10a), zod, Vitest (unit, integration), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-11-30-s10d-onboarding-design.md` (owner-approved 2026-11-30). Phase file: `docs/phases/S10d-onboarding.md`. Screen copy: `docs/01-v1-specification.html` stages 01–08, `docs/design-brief.md` §8 screens 2–10 and its copy samples.

## Global Constraints

- **No commits, no pushes** (owner's global rule). Every task ends with the work left in the working tree. There are no commit steps in this plan.
- Test layers by file suffix: `*.unit.test.ts(x)` (no DB, no network), `*.integration.test.ts` (real Postgres via `freshDatabase`), e2e in `e2e/` (Playwright). TDD: the failing test first.
- Owner decisions: one operator per installation (no `workspace_id` anywhere); **no email of any kind**; **no server scan and no model call** after create — no `scan_jobs` row is written by S10d.
- Sign-up is open only while `users` is empty. Password ≥ 10 characters; confirm must match. Email trimmed and lower-cased. Log-in error text exactly "Email or password is wrong." No "Forgot password" link.
- Session cookie `bp_session`: 32 random bytes, `httpOnly`, `SameSite=Lax`, `Secure` over https, `Path=/`; the server stores only `sha256(token)`; lifetime 30 days, not sliding.
- Routes: `/sign-up`, `/sign-in`, `/onboarding?step=1…5`, `/scan`, `/scan/sources`. Without a session: only `/sign-in`, `/sign-up`, `/api/extension/*` and static assets. With a session and no workspace: only `/onboarding`, `/extension`, `/primitives`, `/api/*`; everything else → `/onboarding`. With a workspace: `/onboarding` → `/dashboard`.
- Products: `casino` and `live_casino` selectable; `sports_betting`, `poker`, `bingo` disabled with `<SoonBadge>`.
- Competitor limit: `defaultCompetitorLimit()` (`BETPROMO_COMPETITOR_LIMIT`, else 3) before a workspace exists; `workspace.competitor_limit` after. Never a literal in screen code.
- Draft: `localStorage` key `betpromo.onboarding.v1`, discarded when `savedAt` is older than 3 days; only the keys of `OnboardingDraft` (spec §5.2); never a password, session token or file bytes.
- Uploads: PDF, DOCX, TXT, CSV, XLSX; ≤ 5 MB each; ≤ 5 files; staged at `<uploads>/staging/<uuid>`, `<uploads>` = `BETPROMO_UPLOADS_DIR` else `data/uploads` at the repo root (git-ignored); staging older than 3 days deleted lazily.
- Forbidden copy (case-insensitive) on onboarding, capture and sources screens: "daily", "every day", "overnight", "tonight", "every night", "within an hour", "in minutes", "minutes", "hours", "real-time", "instantly", "automatically every".
- CLAUDE.md rule 6: a count from a read that has not happened is `—` with a caption via `HistoricValue`, never `0`. Use the S10a primitives in `apps/web/src/components/honesty/`; the guards in `tests/guards/` must stay green.
- Skeletons on page load, never a spinner. No shadows, radii ≤ 8px, tokens only. Desktop only.
- The web app imports `apps/worker/src/targets.ts` by relative path; never the `@betpromo/worker` package entry (it pulls in Playwright and the parser).
- New `apps/web` dependencies: `zod`, `@betpromo/documents` only.
- Text in the repo (code, comments, docs) is in English.

## Review Focus

1. **Email with spaces or capitals.** " Jora@Example.COM " signs up; "jora@example.com" logs in. Test in Task 2.
2. **A corrupt or older draft in `localStorage`** (bad JSON, `version: 0`, missing keys). Discarded, the form starts empty, no crash. Test in Task 5.
3. **Competitor input without a scheme or with `www.` and capitals** ("LeoVegas.com/promotions", "https://www.leovegas.com/"). Both become domain `leovegas.com`; the second is refused as a duplicate; the URL stored for learning gets `https://`. Test in Task 5.
4. **Create clicked twice, or create after a workspace already exists.** The second call refuses; row counts do not change; the button is disabled while the action runs. Tests in Tasks 7 and 11.
5. **A staged file that no longer exists at create** (cleaned or removed on disk). Create refuses with a message naming the file; nothing is written. Test in Task 7.

---

## File structure

| Path | Responsibility |
|---|---|
| `db/migrations/0006_accounts.sql` | `users`, `sessions`, `own_sources`, `competitor_learning`, `workspace.region` |
| `db/e2e.ts` | Prepares `betpromo_e2e` and `betpromo_e2e_onboarding` |
| `apps/web/src/auth/` | Password hashing, sessions, sign-up / log-in / log-out, the route rule |
| `apps/web/src/proxy.ts` | Cookie presence check and redirect |
| `apps/web/src/app/(auth)/{sign-up,sign-in}/` | Auth screens and actions |
| `apps/web/src/onboarding/` | Draft schema and storage, domain normalising, create input schema, `createProject` |
| `apps/web/src/uploads/` + `app/api/onboarding/files/` | Staging store and its route |
| `apps/web/src/lib/extension-bridge.ts` | The only path from the web app to the extension |
| `apps/web/src/app/(onboarding)/onboarding/` | The wizard |
| `apps/web/src/app/(app)/scan/` | Capture (`/scan`) and sources (`/scan/sources`) |
| `apps/web/src/copy/forbidden.ts` | The forbidden-claims list |
| `scripts/auth/reset-password.ts` | `pnpm auth:reset-password` |
| `e2e/auth.setup.ts`, `e2e/support/extension-double.ts`, `e2e/s10d/*.spec.ts` | Shared login, bridge test double, S10d suite |
| `scripts/verify/steps.ts` | The `S10d` acceptance steps |

---

### Task 1: Migration and the onboarding e2e database

**Files:**
- Create: `db/migrations/0006_accounts.sql`
- Modify: `db/e2e.ts`, `db/migrate.integration.test.ts`, `apps/worker/src/test/db.ts` (name check `/^betpromo_(s08|s10b|s10d)_[a-z0-9_]+$/`), `.gitignore` (`data/uploads/`)

**Interfaces:**
- Produces (SQL): exactly the four tables and the `ALTER` of spec §6.1, including `competitor_learning(competitor_id text PRIMARY KEY REFERENCES scan_targets (competitor_id) ON DELETE CASCADE, url text NOT NULL, last_failure text, last_attempt_at timestamptz)`.
- Produces (TS): `E2E_ONBOARDING_DATABASE = 'betpromo_e2e_onboarding'`; `e2eDatabaseUrl(database = E2E_DATABASE): string`; `prepareE2eDatabase(database = E2E_DATABASE)`; running `db/e2e.ts` prepares both databases.

- [ ] **Step 1: Write the failing test** in `db/migrate.integration.test.ts`: after `migrate`, the four tables exist and `workspace` has column `region`; `users.email` is unique; deleting a `scan_targets` row deletes its `competitor_learning` row; deleting a `users` row deletes its `sessions`.
- [ ] **Step 2: Run** `pnpm db:up && pnpm exec vitest run --project integration db` → FAIL.
- [ ] **Step 3: Write** the migration and the `db/e2e.ts` change.
- [ ] **Step 4: Run** the same → PASS; `pnpm db:e2e` twice → exit 0, second run applies nothing, both databases listed.
- [ ] **Step 5: Leave uncommitted.**

### Task 2: Auth core and the reset command

**Files:**
- Create: `apps/web/src/auth/password.ts`, `apps/web/src/auth/session.ts`, `apps/web/src/auth/accounts.ts`, `apps/web/src/auth/route-rule.ts`, their tests (`password.unit.test.ts`, `route-rule.unit.test.ts`, `accounts.integration.test.ts`), `scripts/auth/reset-password.ts`
- Modify: `package.json` (`"auth:reset-password": "tsx scripts/auth/reset-password.ts"`)

**Interfaces:**
- Produces:
  - `hashPassword(password: string): Promise<string>` → `"scrypt$<N>$<r>$<p>$<salt b64>$<hash b64>"` (N = 16384, r = 8, p = 1, 16-byte salt, 64-byte key); `verifyPassword(password: string, stored: string): Promise<boolean>` using `timingSafeEqual`.
  - `SESSION_COOKIE = 'bp_session'`, `SESSION_DAYS = 30`, `newSessionToken(): string` (base64url of 32 random bytes), `tokenHash(token: string): string` (sha256 hex).
  - `createSession(client, userId, now: Date): Promise<{ token: string; expiresAt: Date }>`, `readSession(client, token, now): Promise<{ userId: string } | undefined>` (undefined when missing or expired), `deleteSession(client, token): Promise<void>`.
  - `normaliseEmail(raw: string): string`; `validateSignUp(input: { email; password; confirm }): { ok: true; email: string } | { ok: false; field: 'email' | 'password' | 'confirm'; message: string }`.
  - `signUp(client, input, now): Promise<{ ok: true; userId: string } | { ok: false; reason: 'closed' | 'invalid'; field?; message: string }>` — refuses with `'closed'` when any user exists (checked inside the insert transaction, `LOCK TABLE users IN EXCLUSIVE MODE`).
  - `logIn(client, email, password): Promise<{ userId: string } | undefined>`; `setPassword(client, email, password): Promise<boolean>` (new hash, deletes that user's sessions).
  - `routeFor(input: { path: string; hasSession: boolean; hasWorkspace: boolean }): { redirect: string } | 'allow'` — the access rules from Global Constraints.
- `reset-password.ts <email>` reads the new password twice with echo off (`readline` with muted output), refuses under 10 characters or a mismatch, calls `setPassword`, prints only "Password changed." or the reason.

- [ ] **Step 1: Write the failing unit tests:** hash/verify round trip; a wrong password fails; two hashes of one password differ (salt); `tokenHash` is 64 hex chars and is not the token; `validateSignUp` rejects 9 characters, a mismatched confirm, an email without `@`; `routeFor` for every row of the access rules, including `/primitives` and `/extension` without a workspace, `/api/extension/manifest` without a session, and `/onboarding` with a workspace → `/dashboard`.
- [ ] **Step 2: Write the failing integration tests** (`freshDatabase('betpromo_s10d_accounts')`): first `signUp` succeeds, second returns `'closed'`; two concurrent first sign-ups produce exactly one user; `sessions` holds `tokenHash(token)`, never `token`; `readSession` refuses after 30 days (`now` + 30 d + 1 s); " Jora@Example.COM " signs up and `logIn('jora@example.com', …)` works (Review Focus 1); `setPassword` deletes old sessions.
- [ ] **Step 3: Run** `pnpm exec vitest run --project unit apps/web/src/auth` and `pnpm exec vitest run --project integration apps/web/src/auth` → FAIL.
- [ ] **Step 4: Implement** the modules and the script.
- [ ] **Step 5: Run** both → PASS.
- [ ] **Step 6: Leave uncommitted.**

### Task 3: Sign-up and log-in screens, log-out

**Files:**
- Create: `apps/web/src/app/(auth)/layout.tsx` (centred card, no app shell, inside `DesktopOnly`), `(auth)/sign-up/page.tsx`, `(auth)/sign-in/page.tsx`, `(auth)/actions.ts`, `(auth)/copy.ts`, `apps/web/src/auth/current.ts`
- Modify: `apps/web/src/components/shell/top-bar.tsx` (avatar opens a menu with "Log out"), `shell.unit.test.tsx`

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - Server actions `signUpAction(prev, formData)`, `signInAction(prev, formData)`, `logOutAction()`; on success they set or clear `bp_session` and `redirect` to `/onboarding` or `/dashboard` (workspace exists).
  - `currentUser(): Promise<{ userId: string } | undefined>` in `auth/current.ts` (reads the cookie, `readSession`); used by Task 4 and every later server action.
  - Copy (`copy.ts`): "Create your account", "Work email recommended.", "Create account", "Already have an account? Log in", "Log in", "This installation already has an account.", "Email or password is wrong."
- `/sign-up` renders the closed message (with a link to `/sign-in`) instead of the form when a user exists.

- [ ] **Step 1: Write the failing unit tests:** the sign-up page with `closed` renders "This installation already has an account." and no password field; the sign-in page has no link whose text contains "Forgot"; neither page renders "SSO", "Google", "continue with"; the top bar avatar menu has a "Log out" item.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web/src/app/\(auth\) apps/web/src/components/shell` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; `pnpm typecheck && pnpm lint` → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 4: Access gate and logged-in e2e for every suite

**Files:**
- Create: `apps/web/src/proxy.ts`, `e2e/auth.setup.ts`, `e2e/s10d/auth.spec.ts`
- Modify: `apps/web/src/app/(app)/layout.tsx` (session and workspace check via `routeFor`), `apps/web/src/data/workspace.ts` (`region?: string` in `Workspace`), `playwright.config.ts`, `e2e/extension/extension.spec.ts` (adds the saved session cookie to its persistent context), `e2e/README.md`

**Interfaces:**
- Consumes: Tasks 2–3.
- Produces:
  - `proxy.ts`: no `bp_session` cookie and a path not allowed without a session → redirect `/sign-in`. Matcher excludes `_next/static`, `_next/image`, `favicon.ico`.
  - Playwright projects: `setup` (runs `auth.setup.ts`: signs up `e2e@betpromo.test` with a fixed test password through `/sign-up` on port 3100 when `users` is empty in `betpromo_e2e`, else logs in; saves `e2e/.auth/user.json`, git-ignored); `chromium` and `extension` depend on `setup` and use that state; `onboarding` (testMatch `/s10d\//`, baseURL `http://localhost:3101`, no stored state).
  - A second web server: same build, `next start -p 3101`, `DATABASE_URL = e2eDatabaseUrl(E2E_ONBOARDING_DATABASE)`, `BETPROMO_UPLOADS_DIR` = a temp dir under `test-results/`.
  - Helper `resetOnboardingDatabase(): Promise<void>` in `e2e/s10d/db.ts`: truncates `users, sessions, workspace, own_sources, competitor_learning, scan_targets, site_manifests` in `betpromo_e2e_onboarding` (that database belongs to S10d only).

- [ ] **Step 1: Write the failing e2e** `e2e/s10d/auth.spec.ts` (serial; `beforeAll` → `resetOnboardingDatabase`): unauthenticated `/dashboard` → `/sign-in`; sign-up with 9 characters shows the password error; sign-up succeeds → `/onboarding`; a second browser context sees the closed message on `/sign-up`; wrong password → "Email or password is wrong."; log-out → `/sign-in` and `/dashboard` redirects again; `/primitives` and `/extension` load with a session and no workspace; `/compare` with a session and no workspace → `/onboarding`.
- [ ] **Step 2: Run** `pnpm db:e2e && pnpm exec playwright test --project onboarding e2e/s10d/auth.spec.ts` → FAIL.
- [ ] **Step 3: Implement** the gate, the config and the setup.
- [ ] **Step 4: Run** `pnpm exec playwright test` (all projects) → PASS: S07, S10a and S10b suites green behind login.
- [ ] **Step 5: Leave uncommitted.**

### Task 5: Draft, domains, limits and the create input schema

**Files:**
- Create: `apps/web/src/onboarding/draft.ts`, `apps/web/src/onboarding/domain.ts`, `apps/web/src/onboarding/input.ts`, `apps/web/src/onboarding/products-line.ts`, their `*.unit.test.ts`
- Modify: `apps/web/src/data/config.ts` (adds `defaultCompetitorLimit(env = process.env): number`; header line updated per spec §6.5), `apps/web/package.json` (`zod`, `@betpromo/documents`)

**Interfaces:**
- Produces:
  - `DRAFT_KEY = 'betpromo.onboarding.v1'`, `DRAFT_DAYS = 3`, `type OnboardingDraft` (spec §5.2, `competitors: { url: string; domain: string }[]`), `draftSchema` (zod, strict), `loadDraft(storage: Pick<Storage,'getItem'|'removeItem'>, now: Date): OnboardingDraft | undefined` (removes and returns undefined when invalid or older than 3 days), `saveDraft(storage, draft, now): void` (sets `savedAt`), `clearDraft(storage): void`.
  - `normaliseCompetitor(raw: string): { ok: true; url: string; domain: string } | { ok: false; message: string }` — prefixes `https://` when no scheme, lower-cases the host, strips leading `www.`, requires a dot in the host.
  - `createInputSchema(limit: number)` (zod): company (1–200 chars), region (1–100), licences (strings 1–60, unique), products (≥ 1, only `casino` | `live_casino`), `promotionsUrl?` (http(s)), files (≤ 5, `{ id: uuid, name, size ≤ 5 MB }`), competitors (≤ `limit`, unique domains, none equal to the own website's domain).
  - `productsLine(products: readonly Product[]): string` → e.g. "2 product types selected — casino and live casino promotions will be read."; zero → "Choose at least one product type."

- [ ] **Step 1: Write the failing unit tests:** a draft saved at T loads at T + 2 d 23 h and is gone at T + 3 d + 1 s; bad JSON, `version: 0` and an extra key `password` each make `loadDraft` return undefined and remove the key (Review Focus 2); `draftSchema` rejects any key not in the type; `normaliseCompetitor('LeoVegas.com/promotions')` → `{ url: 'https://LeoVegas.com/promotions', domain: 'leovegas.com' }` and `'https://www.leovegas.com/'` → domain `leovegas.com` (Review Focus 3); `createInputSchema(3)` rejects 4 competitors and a duplicate domain, `createInputSchema(5)` accepts 5; `defaultCompetitorLimit({ BETPROMO_COMPETITOR_LIMIT: '5' })` → 5, `'0'` and `'x'` → 3; `productsLine(['casino'])` names casino only.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web/src/onboarding apps/web/src/data/config` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 6: Upload staging and its route

**Files:**
- Create: `apps/web/src/uploads/store.ts`, `apps/web/src/uploads/store.unit.test.ts`, `apps/web/src/app/api/onboarding/files/route.ts`, `apps/web/src/app/api/onboarding/files/[id]/route.ts`

**Interfaces:**
- Consumes: `currentUser()` (Task 3), `detectFormat` from `@betpromo/documents`.
- Produces:
  - `uploadsDir(env = process.env): string`; `MAX_UPLOAD_BYTES = 5 * 1024 * 1024` (owner decision 2026-11-30; was 20 MB); `ALLOWED_EXTENSIONS = ['pdf','docx','txt','csv','xlsx']`.
  - `stageFile(dir, name: string, bytes: Uint8Array, now: Date): Promise<{ id: string; name: string; size: number }>` (refuses a wrong extension, a `detectFormat` mismatch, or > 5 MB, with a plain message; cleans staging older than 3 days first).
  - `unstageFile(dir, id): Promise<void>`; `stagedPath(dir, id): string` (rejects any id that is not a UUID).
  - `promoteFiles(dir, ids: string[]): Promise<{ moved: string[]; undo(): Promise<void> }>` — moves `staging/<id>` to `<dir>/<id>`; throws `MissingStagedFile` naming the id when a file is gone.
  - `POST /api/onboarding/files` (multipart, field `file`; 401 without a session; 413 over the limit) → `{ id, name, size }`; `DELETE /api/onboarding/files/<id>` → 204.

- [ ] **Step 1: Write the failing unit tests** (temp dir): a CSV stages and its bytes are on disk under `staging/`; `.exe` is refused; 5 MB + 1 byte is refused; a file older than 3 days is removed by the next `stageFile`; `stagedPath(dir, '../x')` throws; `promoteFiles` moves files and `undo` moves them back; a missing id throws `MissingStagedFile`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web/src/uploads` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 7: `createProject` and the domain status read

**Files:**
- Create: `apps/web/src/onboarding/create.ts`, `apps/web/src/onboarding/create.integration.test.ts`, `apps/web/src/onboarding/domain-status.ts`, `apps/web/src/app/(onboarding)/onboarding/actions.ts`

**Interfaces:**
- Consumes: Tasks 1, 5, 6; `saveTarget` from `apps/worker/src/targets.ts` (relative import); `inTransaction` from `@betpromo/identity`.
- Produces:
  - `interface CreateDeps { saveTarget: typeof saveTarget; promoteFiles: typeof promoteFiles; newId(): string; now(): Date }`.
  - `createProject(client, input: CreateInput, deps): Promise<{ ok: true } | { ok: false; message: string }>` — refuses when a workspace exists ("A project already exists."); in one transaction writes `workspace` (`competitor_limit` = the limit passed in input validation), `own_sources` (website row when `promotionsUrl`; one document row per file, `ref` = file id, `name` = original name, `size_bytes`), `scan_targets` via `deps.saveTarget` (`competitor_id` = `'c-' + deps.newId()`, `egress: { kind: 'direct' }`, `active_verticals` = `activeVerticals(products)`), `competitor_learning` (`url` as typed); calls `undo()` on any failure. Writes no `scan_jobs` row.
  - `knownDomains(client, domains: string[]): Promise<Set<string>>` — the domains that have a `site_manifests` row.
  - Server actions `createProjectAction(draft: unknown)` (requires `currentUser`, validates with `createInputSchema(defaultCompetitorLimit())`, calls `createProject`, then `redirect('/scan')`) and `domainStatusAction(domains: string[])` (read only).

- [ ] **Step 1: Write the failing integration tests** (`freshDatabase('betpromo_s10d_create')`, temp uploads dir): a full input writes one row in `workspace`, the expected rows in `own_sources`, `scan_targets`, `competitor_learning`, and **zero** in `scan_jobs`; staged files are moved; a second call returns "A project already exists." and counts are unchanged (Review Focus 4); a `deps.saveTarget` that throws on the last competitor leaves zero rows in all four tables and the files back in staging; a missing staged file refuses with a message naming the file and writes nothing (Review Focus 5); `knownDomains` returns only manifest domains.
- [ ] **Step 2: Run** `pnpm exec vitest run --project integration apps/web/src/onboarding` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 8: Extension bridge and its e2e test double

**Files:**
- Create: `apps/web/src/lib/extension-bridge.ts`, `apps/web/src/lib/extension-bridge.unit.test.ts`, `e2e/support/extension-double.ts`
- Modify: `apps/web/src/app/(app)/extension/extension-status.tsx` and `learn-site.tsx` (use the bridge; no behaviour change), `apps/web/src/app/(app)/extension/page.tsx` (replace "BetPromoAI reads the site overnight without it" with a sentence without a timing word)

**Interfaces:**
- Produces:
  - `type Bridge = { send(message: AppMessage): Promise<ExtensionReply | undefined> }`; `extensionBridge(win?: Window): Bridge` — uses `window.__betpromoExtension` when present (the test double), else `chrome.runtime.sendMessage(EXTENSION_ID, …)`; resolves `undefined` when there is no extension or `chrome.runtime.lastError` is set.
  - `ping(bridge): Promise<boolean>`; `startRecon(bridge, url, products, appOrigin): Promise<string | { error: string }>`; `reconStatus(bridge, runId): Promise<RunState | undefined>`.
  - `installExtensionDouble(page, script: DoubleScript)` in `e2e/support/extension-double.ts` — `page.addInitScript` defining `window.__betpromoExtension`; `DoubleScript` = `{ installed: boolean; runs: Record<string /* url */, RunState[]> }` (each `recon_status` call returns the next state); `setInstalled(page, true)` flips it at runtime; any unknown message → `{ type: 'error', reason: 'unknown' }`.

- [ ] **Step 1: Write the failing unit tests:** with a fake `window.__betpromoExtension`, `ping` is true; without it and without `chrome`, `ping` is false; `startRecon` returns the run id from `recon_started`; an `error` reply becomes `{ error }`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web/src/lib/extension-bridge` → FAIL.
- [ ] **Step 3: Implement**; move the S07 page to the bridge.
- [ ] **Step 4: Run** → PASS; `pnpm exec playwright test --project extension` and `e2e/s07-extension-page.spec.ts` → PASS (real extension unchanged).
- [ ] **Step 5: Leave uncommitted.**

### Task 9: The onboarding wizard

**Files:**
- Create: `apps/web/src/app/(onboarding)/layout.tsx` (top bar with project-less wordmark, no sidebar), `(onboarding)/onboarding/page.tsx`, `wizard.tsx`, `step-profile.tsx`, `step-setup.tsx`, `step-competitors.tsx`, `step-extension.tsx`, `step-review.tsx`, `copy.ts`, `wizard.unit.test.tsx`

**Interfaces:**
- Consumes: Tasks 5–8; `browserSupport` from `extension/detect.ts`; `SoonBadge`.
- Produces: the wizard. The step comes from `?step=` (default 1; a step beyond the first incomplete one goes back to it). Every change calls `saveDraft`. Step 3 calls `domainStatusAction` (debounced 300 ms) and shows "ready to scan" / "new site" chips and "N of L used". Step 4 pings once a second. Step 5 lists every value with "Edit" links to `?step=N`, the extension row, "Saved on this device for 3 days." and the CTA "Create project and start generating", disabled while pending. After `ok`, `clearDraft`.
- Copy (`copy.ts`): headings and sub-lines verbatim from the design brief §8 copy samples 1–5; the step-4 line "Sites that block automated readers can't be read until the extension is installed."; non-Chrome: "The extension works in Google Chrome only. Open this page in Chrome to install it."

- [ ] **Step 1: Write the failing unit tests** (Testing Library, mocked actions): step 1 shows casino and live casino enabled and the other three disabled with `soon`; toggling live casino changes the products line; step 3 at the limit disables the input (render with limit 5 and assert 5 chips allowed); step 4 with `not_chrome` shows the Chrome-only line and no Download button; step 5 lists company, region, licences, products, sources, competitors and the extension row; the rendered text of every step matches none of `FORBIDDEN_CLAIMS`. This task creates `apps/web/src/copy/forbidden.ts` exporting `FORBIDDEN_CLAIMS: readonly RegExp[]` (one case-insensitive, word-bounded pattern per phrase of the Global Constraints list); Task 12 only extends it.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web/src/app/\(onboarding\)` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; `pnpm typecheck && pnpm lint` → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 10: Capture screen `/scan`

**Files:**
- Create: `apps/web/src/app/(app)/scan/page.tsx`, `scan/loading.tsx`, `scan/capture.tsx` (client orchestrator), `scan/copy.ts`, `apps/web/src/data/capture.ts`, `apps/web/src/data/capture.unit.test.ts`, `apps/web/src/data/capture.integration.test.ts`, `scan/actions.ts`
- Modify: `apps/web/src/components/shell/nav.ts` only if a link to `/scan` is wanted in the sidebar (builder's call)

**Interfaces:**
- Consumes: Tasks 1, 8; `loadWorkspace`; S10b `verticalCounts` from scan reports.
- Produces:
  - `interface CaptureCompetitor { id; domain; url; learned: boolean; lastFailure?: string; scan?: { promotions: number } }`, `interface CaptureSource { id; kind: 'website' | 'document'; name }`, `loadCapture(client): Promise<{ competitors: CaptureCompetitor[]; sources: CaptureSource[]; hasWebsite: boolean; products: Product[] }>`.
  - `type StepState = 'done' | 'in_progress' | 'waiting' | 'skipped'`; `interface LiveLearning { readonly runId: string; readonly state: RunState }` (`RunState` from `apps/extension/src/messages.ts`, imported as a type); `captureSteps(c: CaptureCompetitor, live: LiveLearning | undefined, extension: 'connected' | 'missing' | 'not_chrome'): { state: StepState; text: string }[]` (pure; texts from `copy.ts`; recon log lines appended as `done` lines, the current one `in_progress`).
  - `nextToLearn(competitors, live, stopped: boolean): string | undefined` — the first competitor not learned, with no `lastFailure`, not running; undefined when stopped or none.
  - Server actions `recordLearningFailure(competitorId, reason)` and `clearLearningFailure(competitorId)` (session required; write only `competitor_learning`).
  - The orchestrator: pings every second; when connected starts `nextToLearn` with `startRecon(bridge, url, products, location.origin)`; polls `reconStatus` every second; keeps `{domain: runId}` in `sessionStorage`; on `done` calls `clearLearningFailure` and `router.refresh()`; on `failed` calls `recordLearningFailure` and shows "Try again"; "Stop" sets `stopped` and shows "Stops after the current site". A competitor needing the extension shows the blocked block (which competitor, why, Download, guide) while others continue; on install the block goes away and learning starts for it.
  - Own sources block: "Your website" or skipped "You said you don't have a website yet"; each file waiting "Reading your promotions — not run yet".

- [ ] **Step 1: Write the failing unit tests:** `captureSteps` for learned / new + connected / new + missing / failed / scanned gives the states of spec §5.3; every text passes `LOG_FORBIDDEN` and `FORBIDDEN_CLAIMS`; `nextToLearn` skips a failed one and returns undefined when stopped.
- [ ] **Step 2: Write the failing integration test:** `loadCapture` over a database with one learned and one new competitor, a stored failure and one scan run returns the expected objects; `recordLearningFailure` then `clearLearningFailure` round-trip.
- [ ] **Step 3: Run** `pnpm exec vitest run --project unit apps/web/src/data/capture` and `--project integration apps/web/src/data/capture` → FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** → PASS.
- [ ] **Step 6: Leave uncommitted.**

### Task 11: Sources screen `/scan/sources`

**Files:**
- Create: `apps/web/src/app/(app)/scan/sources/page.tsx`, `sources/loading.tsx`, `apps/web/src/data/sources.ts`, `apps/web/src/data/sources.integration.test.ts`

**Interfaces:**
- Consumes: Task 10's `loadCapture` data and the latest `scan_runs.report.verticals` per competitor.
- Produces: `loadSources(client): Promise<SourceRow[]>`, `interface SourceRow { name: string; kind: 'website' | 'document' | 'competitor'; status: 'read' | 'waiting'; counts?: VerticalCounts }`. The page: heading "Reading your sources", "Active verticals — …", one row per source with a status pill and one count pill per active vertical; no run → `HistoricValue` empty with caption "not read yet".

- [ ] **Step 1: Write the failing integration test:** own website + one document + one competitor with a scan run → three rows; only the competitor has `counts`; the others are `waiting`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project integration apps/web/src/data/sources` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Leave uncommitted.**

### Task 12: The S10d e2e suite and the acceptance steps

**Files:**
- Create: `e2e/s10d/onboarding.spec.ts`, `e2e/s10d/capture.spec.ts`, `e2e/s10d/seed.ts` (writes workspace / targets / manifests / scan runs into `betpromo_e2e_onboarding` for capture states)
- Modify: `apps/web/src/copy/forbidden.ts` (final list, exported `FORBIDDEN_CLAIMS: readonly RegExp[]`), `scripts/verify/steps.ts` (add `S10d`), `scripts/verify/verify.unit.test.ts` if it pins step lists, `e2e/README.md`

**Interfaces:**
- Produces: the `S10d` verify steps: typecheck, lint, format, browsers, extension build, unit (`apps/web tests/guards`), `db:up`, `db:migrate`, integration (`apps/web db`), `db:e2e`, e2e (`--project setup --project chromium --project onboarding`, files `e2e/s10d e2e/s10a-design-system.spec.ts e2e/s10b-data-screens.spec.ts`).

- [ ] **Step 1: Write the e2e suite** (serial per file; `resetOnboardingDatabase` + sign-up in `beforeAll`):
  - onboarding default (draft restored), empty (no draft); the products line changes live when live casino is toggled;
  - draft: fill steps 1–3, close the page, open a new page in the same context → values restored; `page.clock` forward 3 days + 1 minute and reload → empty form; read `localStorage['betpromo.onboarding.v1']`, parse it, assert its keys ⊆ the `OnboardingDraft` keys, no value equals the typed password, the session cookie value does not appear, and file entries have only `id`, `name`, `size`;
  - nothing before create: after step 4 the row counts of `workspace`, `own_sources`, `scan_targets`, `competitor_learning` are 0; after create they match the input, and `scan_jobs` is 0; double-click on the CTA creates once (Review Focus 4);
  - capture with the extension double: a learned competitor shows "Already learned"; a new site learns, its recon lines (including a "Skipped" line with a reason) render, and the rendered text matches neither `LOG_FORBIDDEN` nor any CSS selector pattern; a failed run shows "Try again" and is not restarted after reload;
  - blocked: double `installed: false` → the block names that competitor while another competitor's block is unaffected; `setInstalled(page, true)` → the block disappears and learning starts for that competitor without reload;
  - capture states: loading (`?delay=1500`: skeletons, no spinner), empty ("Nothing to scan yet"), first-run (all waiting), default (seeded mix);
  - sources states: loading, empty, first-run (every count slot shows "—" and "not read yet", no digit in count slots), default (seeded scan counts);
  - sign-up / log-in default and closed states (from Task 4's spec);
  - forbidden claims: on every onboarding step and every capture/sources state, `document.body.innerText` matches none of `FORBIDDEN_CLAIMS`.
- [ ] **Step 2: Run** `pnpm db:up && pnpm db:e2e && pnpm extension:build && pnpm exec playwright test --project setup --project onboarding` → FAIL before Step 3, PASS after.
- [ ] **Step 3: Implement** the seed, the final forbidden list and the verify steps.
- [ ] **Step 4: Run** `pnpm verify:s10d` → PASS; `pnpm verify:s10a`, `pnpm verify:s10b` → PASS.
- [ ] **Step 5: Run** the S10d e2e files 20 times (`--repeat-each 20 --workers 4`) → 0 failures.
- [ ] **Step 6: Leave uncommitted.**

### Task 13: Docs and the phase close

**Files:**
- Modify: `docs/phases/S10d-onboarding.md` (owner-decision note under the title, links to spec and plan), `docs/05-execution-plan.md` (S10d `done` only after Step 2), `PROGRESS.md` (entry per the template), `.env.example` (`BETPROMO_COMPETITOR_LIMIT`, `BETPROMO_UPLOADS_DIR`, commented)

- [ ] **Step 1: Run** `pnpm verify:s10d` → PASS.
- [ ] **Step 2: Run** every `done` phase's verify one by one, except the live steps of S02 and S07, which need the owner's go (they read real sites and rewrite tracked files). Record the results. Do not mark S10d `done`; the owner decides.
- [ ] **Step 3: Update** the docs; record open items: `/api/extension/manifest` accepts posts without a session (close before S13); no login rate limiting; nothing runs after create until S08a/S08b; S10c settings must reuse `createInputSchema` and `saveTarget`; the S10b open item is narrowed (S10d writes `workspace` and `own_sources`; `own_promotions` and `checkOwnPromotion` wait for parsing of own sources).
- [ ] **Step 4: Leave uncommitted** and report to the owner what changed and where.
