# S08 remaining fixes (non-scheduler) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the seven open S08 items that do not touch the scheduler, so the fetcher is safe and honest before S08b points it at real sites.

**Architecture:** All changes stay in `apps/worker`, plus three small, backward-compatible additions to shared packages: an optional final `url` on the manifest `Fetcher` result, a `cause` on an incomplete `ListResult`, and a transaction-free `writeState` beside `saveState` in `@betpromo/identity`. No change to `packages/parser` (S03 is being worked on in parallel).

**Tech Stack:** TypeScript, Node fetch, Playwright 1.56.1, Postgres (`pg`), Vitest.

**Spec:** `docs/phases/S08-fetcher.md`; the "Left to do" list of the S08 entry in `PROGRESS.md` (2026-11-16); `docs/promotion-identity.md`; D11 in `packages/identity/src/page-hash.ts`.

## Global Constraints

- No network in unit or integration tests. Every site is the local fixture server on 127.0.0.1; DNS is an injected resolver.
- An item page that fails to load never changes its promotion; it makes the scan incomplete (decision 39: only a complete scan removes).
- `ssr` and `endpoint` resources are fetched with zero browser launches (G7).
- Every bug fix gets a failing regression test first (AGENTS.md test policy).
- Never commit, push or tag (owner's global rule). Every "commit" step in this plan is replaced by: leave the change in the working tree.
- Do not edit `packages/parser` or any `fixtures/**/expected.json`.
- Scheduler items stay out of scope: an old night's job run under tonight's date, `--night` far in the future, and the unattended night start (S08b).

## Review Focus

1. A normal redirect of an item page (http → https, `www.`, trailing slash, language prefix, a renamed slug) must still load — only a landing on the site root or on a list page is a failure. Test in Task 1.
2. A host that does not resolve (NXDOMAIN) in the browser tier must abort that request, not hang the page. Test in Task 2.
3. A failure inside the end-of-scan transaction must roll back and leave the client usable: the next target of the same night still saves. Test in Task 7.
4. Health cleanup must keep rows of lists that are still in the manifest but in an inactive vertical (their tier override survives a vertical being switched off and on). Test in Task 6.
5. The parser version must be deterministic (sorted files) and ignore test files, so an edit to a test does not re-parse every page. Test in Task 5.

---

### Task 1: Detect an item page redirected to the site root or a list

**Files:**
- Modify: `packages/manifest/src/replay.ts:22` (Fetcher result type)
- Modify: `apps/worker/src/fetch-resource.ts` (return the final URL)
- Modify: `apps/worker/src/browser-fetcher.ts` (GET: `page.url()`; in-page fetch: `res.url`)
- Modify: `apps/worker/src/tiers.ts` (`TierResult` ok carries `url`)
- Modify: `apps/worker/src/item-page.ts` (new `redirectReason`)
- Modify: `apps/worker/src/scan.ts` (item loop)
- Modify: `apps/worker/src/test/site.ts` (`redirectItem`)
- Test: `apps/worker/src/item-page.unit.test.ts`, `apps/worker/src/fetch-resource.integration.test.ts`, `apps/worker/src/scan.integration.test.ts`

**Interfaces:**
- Produces: `type Fetcher = (req: RequestSpec) => Promise<{ status: number; body: string; url?: string }>` — `url` is the final URL after redirects; absent when the fetcher cannot tell.
- Produces: `TierResult` ok variant gains `readonly url?: string`.
- Produces: `redirectReason(requestUrl: string, finalUrl: string | undefined, listPages: readonly string[]): string | undefined` in `item-page.ts`.
- Produces: `TestSite.redirectItem(slug: string, to: string | undefined): void` — `to` is a path on the site; `undefined` stops the redirect.

- [ ] **Step 1: Write the failing unit tests** in `item-page.unit.test.ts`, `describe('redirectReason')`, with `lists = ['https://x.com/promotions/casino']`:
  - final `undefined` → `undefined`
  - request `https://x.com/promo/a`, final `https://x.com/` → `'redirected to https://x.com/'`
  - final `https://x.com/hy/` (language root) → defined
  - final `https://x.com/promotions/casino/` → `'redirected to https://x.com/promotions/casino/'`
  - final `https://www.x.com/promo/a/` (www + slash) → `undefined`
  - final `https://x.com/promo/a-renamed` → `undefined` (another page that is not root or a list)
  - request `https://x.com/` itself, final `https://x.com/` → `undefined` (not redirected)
- [ ] **Step 2: Write the failing integration tests**
  - `fetch-resource.integration.test.ts`: `nodeFetcher({ allowLocal: true })` on a route that 302s to `/b` returns `url === `${origin}/b``; without a redirect `url === request url`.
  - `scan.integration.test.ts`: `site.redirectItem('<casino slug>', '/promotions/casino')`; after a first complete scan, the second scan is `complete: false`, a reason contains `redirected to`, the parser is not called for that page, and `applyScan` gives 0 removals.
- [ ] **Step 3: Run them, expect FAIL** — `pnpm vitest run apps/worker/src/item-page.unit.test.ts apps/worker/src/fetch-resource.integration.test.ts apps/worker/src/scan.integration.test.ts` (use the repo's integration command if these need the DB, see `package.json`).
- [ ] **Step 4: Implement.** `redirectReason`: compare `canonicalUrl` of request and final; equal → undefined; otherwise a failure only when the final canonical path is `/` or equals the canonical form of one of `listPages`. Message: `redirected to ${finalUrl}`. In `scan.ts`, check after a successful `fetchAt` (not inside `accept`, so a redirect never demotes to the browser) with `item.request.url` and every `m.lists[].page_url` (all lists, not only active). A redirected page goes to `errors` like a failed load.
- [ ] **Step 5: Run the tests, expect PASS.**
- [ ] **Step 6: Leave uncommitted.**

### Task 2: Refuse host names that resolve to a private address

**Files:**
- Modify: `apps/worker/src/fetch-resource.ts`
- Modify: `apps/worker/src/browser-fetcher.ts`
- Test: `apps/worker/src/fetch-resource.integration.test.ts` or a new `apps/worker/src/dns-guard.unit.test.ts`, `apps/worker/src/browser-fetcher.unit.test.ts`

**Interfaces:**
- Produces: `type Resolve = (host: string) => Promise<readonly string[]>`; `defaultResolve` = `dns.promises.lookup(host, { all: true, verbatim: true })` mapped to addresses.
- Produces: `isPrivateAddress(ip: string): boolean` — covers everything `isPrivateHost` covers for literals, plus IPv4-mapped IPv6 (`::ffff:10.0.0.1`) and `100.64.0.0/10`.
- Produces: `privateResolution(host: string, resolve: Resolve): Promise<string | undefined>` — `undefined` for an IP literal or when every address is public; otherwise `` `${host} resolves to a private address (${ip})` ``.
- Produces: `FetcherOptions.resolve?: Resolve` and `playwrightLauncher({ allowLocal?, resolve? })`.

- [ ] **Step 1: Write the failing tests** with a fake resolver `{ 'evil.test': ['10.0.0.5'], 'mixed.test': ['93.184.216.34', '::ffff:127.0.0.1'], 'ok.test': ['93.184.216.34'] }`:
  - `isPrivateAddress('::ffff:10.0.0.1') === true`, `isPrivateAddress('100.64.1.1') === true`, `isPrivateAddress('93.184.216.34') === false`
  - `privateResolution('evil.test', fake)` and `('mixed.test', fake)` → message containing `resolves to a private address`; `('ok.test', fake)` → `undefined`; `('10.0.0.5', fake)` → `undefined` (literals are `isPrivateHost`'s job)
  - `nodeFetcher({ resolve: fake })({ method: 'GET', url: 'http://evil.test/' })` rejects with `refused:` and the fake was asked for `evil.test` (no request sent: there is no server).
  - Redirect hops need no separate test: the DNS check goes inside `check`, which already runs at the top of every hop (a hop test would need a public host, since the fixture server is a private address).
  - Browser (Review Focus 2): `playwrightLauncher({ resolve })` fetch of `http://evil.test/` rejects with `refused:`; a resolver that throws (`ENOTFOUND`) makes the route abort and the fetch reject within the test timeout.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** `nodeFetcher`: `check` becomes async and, when `allowLocal !== true`, awaits `privateResolution` on every hop. Browser: the same check for the first URL; the `context.route` handler awaits it too, with one cached promise per host per session; a resolver error aborts the request. Keep a comment that this does not stop DNS rebinding between the check and the connect; a dispatcher-level guard is a later change.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Leave uncommitted.**

### Task 3: Browser tier robustness

**Files:**
- Modify: `apps/worker/src/browser-fetcher.ts`
- Modify: `apps/worker/src/test/site.ts` or the tiers integration test's own routes
- Test: `apps/worker/src/browser-fetcher.unit.test.ts`, `apps/worker/src/tiers.integration.test.ts`

**Interfaces:**
- Produces: `browserResult(status: number | undefined, body: string, url: string): { status: number; body: string; url: string }` — throws `no response for ${url}` when `status` is undefined, `response over ${MAX_RESPONSE_BYTES} bytes` when `Buffer.byteLength(body) > MAX_RESPONSE_BYTES` (constant from `fetch-resource.ts`).
- Produces: `IDLE_WAIT_MS = 5_000` (exported).

- [ ] **Step 1: Write the failing tests**
  - unit: `browserResult(undefined, 'x', u)` throws `no response`; `browserResult(200, 'a'.repeat(MAX_RESPONSE_BYTES + 1), u)` throws `response over`; `browserResult(200, 'ok', u)` returns it.
  - integration (busy page): a route whose HTML runs `setInterval(() => fetch('/tick'), 200)`; a browser GET resolves with the page body and takes less than `IDLE_WAIT_MS + 10_000` ms (with `networkidle` it waits the full 45 s).
  - integration (POST reuse): two POST endpoint requests to the same origin through one session → the fixture server saw exactly one `GET /`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Navigate with `waitUntil: 'load'`, then `page.waitForLoadState('networkidle', { timeout: IDLE_WAIT_MS })` and ignore its timeout. Both paths return through `browserResult`. Non-GET: one page per origin per session (`Map<string, Promise<Page>>`), loaded once and reused; a closed page is loaded again; `close()` closes the browser as now. GET keeps a fresh page per request.
- [ ] **Step 4: Run, expect PASS.** Also `pnpm vitest run apps/worker` — existing browser tests stay green.
- [ ] **Step 5: Leave uncommitted.**

### Task 4: A list hit by its own rule does not demote to the browser

**Files:**
- Modify: `packages/manifest/src/replay.ts`
- Modify: `apps/worker/src/scan.ts` (`readList`)
- Test: `packages/manifest/src/replay.unit.test.ts`, `apps/worker/src/scan.unit.test.ts` or `scan.integration.test.ts`

**Interfaces:**
- Produces: the incomplete `ListResult` gains `readonly cause: 'response' | 'rule'`. `'rule'` = "the paging rule does not fit the request body" and "page limit N reached" (the manifest's own rule stopped it; a browser cannot help). Everything else, including "the list needs a browser" in `replaySite`, is `'response'`.

- [ ] **Step 1: Write the failing tests**
  - `replay.unit.test.ts`: the existing page-limit case also has `cause: 'rule'`; the 403 case has `cause: 'response'`.
  - scan: a list whose paging never ends (page limit reached) at `endpoint` → list incomplete, `fetchers.launches === 0`, its health is `stale` with no `tier_override`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** `incomplete(reason, pages, cause)`; `readList` returns without demoting when `cause === 'rule'`.
- [ ] **Step 4: Run, expect PASS** (manifest and worker tests).
- [ ] **Step 5: Leave uncommitted.**

### Task 5: The D11 skip also depends on active verticals and the parser version

**Files:**
- Create: `apps/worker/src/parser-version.ts`
- Modify: `apps/worker/src/item-page.ts` (new `parseKey`)
- Modify: `apps/worker/src/scan.ts` (`ScanDeps.parserVersion`; the stored item hash)
- Modify: `apps/worker/src/night.ts` (`NightDeps.parserVersion`, passed through)
- Modify: `apps/worker/src/cli.ts` (`parserVersion()`)
- Modify: `packages/identity/src/types.ts:23` (comment only: for item pages the hash also covers the parse context)
- Modify: existing worker tests that build `ScanDeps` / `NightDeps` (add `parserVersion: 'test-1'`)
- Test: `apps/worker/src/parser-version.unit.test.ts`, `apps/worker/src/item-page.unit.test.ts`, `apps/worker/src/scan.integration.test.ts`

**Interfaces:**
- Produces: `parseKey(textHash: string, verticals: readonly Vertical[], parserVersion: string): string` — sha256 hex of `textHash`, the verticals sorted and joined by `,`, and `parserVersion`, separated by `\n`. Order of `verticals` does not matter.
- Produces: `parserVersion(roots?: readonly string[]): string` — sha256 hex over the sorted relative paths and contents of every `.ts` file under `packages/parser/src` and `packages/domain/src` (default roots), excluding `*.test.ts` and any `test-support` path.
- Produces: `ScanDeps.parserVersion: string`, `NightDeps.parserVersion: string`.

- [ ] **Step 1: Write the failing tests**
  - `parseKey('h', ['live_casino','casino'], 'v1') === parseKey('h', ['casino','live_casino'], 'v1')`; changing any one of the three inputs changes the key.
  - `parserVersion([tmpDir])`: same files → same value; editing a `.ts` file → new value; adding or editing `x.test.ts` → same value (Review Focus 5).
  - scan integration: scan twice with the same deps → second scan parses 0 pages (existing behaviour); third scan with `active_verticals` plus `live_casino` → that page is parsed again; fourth scan with `parserVersion: 'test-2'` → parsed again.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** In `scan.ts` the item `text_hash` stored and compared is `parseKey(page.text_hash, target.active_verticals, deps.parserVersion)`. List pages keep their own hash. `cli.ts` computes `parserVersion()` once at start.
- [ ] **Step 4: Run, expect PASS**, and `pnpm vitest run apps/worker packages/identity`.
- [ ] **Step 5: Leave uncommitted.**

### Task 6: Health rows the manifest no longer has are removed

**Files:**
- Modify: `apps/worker/src/scan.ts` (`ScanOutput.removed_health`)
- Modify: `apps/worker/src/health.ts` (`deleteHealth`)
- Modify: `apps/worker/src/night.ts`
- Test: `apps/worker/src/scan.unit.test.ts`, `apps/worker/src/health.integration.test.ts`, `apps/worker/src/night.integration.test.ts`

**Interfaces:**
- Produces: `ScanOutput.removed_health: readonly string[]` — resource ids in the prior health that the valid manifest no longer has: `manifest`, and `list:<id>` / `item:<id>` whose list id is not in `m.lists` (any vertical). Empty for a broken manifest.
- Produces: `deleteHealth(client: ClientBase, domain: string, resourceIds: readonly string[]): Promise<void>`.

- [ ] **Step 1: Write the failing tests**
  - scan unit: prior health has `manifest` (stale), `list:old` and `item:old`, and `list:<inactive-vertical list>` that is still in the manifest; valid manifest → `removed_health` is exactly `['item:old', 'list:old', 'manifest']` (sorted), the inactive-vertical row is kept (Review Focus 4).
  - night integration: a broken manifest night, then a fixed manifest night → `resource_health` has no `manifest` row and no `stale` row.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** (`DELETE FROM resource_health WHERE domain = $1 AND resource_id = ANY($2)`; called from `night.ts` after `saveHealth`).
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Leave uncommitted.**

### Task 7: The end of a scan is one transaction

**Files:**
- Modify: `packages/identity/src/store.ts` (`writeState`; `saveState` = BEGIN + `writeState` + COMMIT / ROLLBACK)
- Modify: `packages/identity/src/index.ts` (export `writeState`)
- Modify: `apps/worker/src/night.ts` (`scanTarget` takes the job id; one transaction for state, health, removed health, `scan_runs` row and `finishJob`)
- Test: `apps/worker/src/night.integration.test.ts`

**Interfaces:**
- Consumes: `deleteHealth` (Task 6).
- Produces: `writeState(client: ClientBase, state: CompetitorState): Promise<void>` — the same writes as `saveState`, no BEGIN/COMMIT; the caller owns the transaction.

- [ ] **Step 1: Write the failing test.** In the test database, a trigger `BEFORE INSERT ON scan_runs` raises an exception when `NEW.competitor_id` is the first target. Two targets, one night. Expect: the first target's `competitor_promotions`, `competitor_pages` and `resource_health` are unchanged from before the night (empty on a fresh DB), its job is `failed` with the trigger's message; the second target's state, health and `scan_runs` row are saved and its job is `done` (Review Focus 3).
- [ ] **Step 2: Run, expect FAIL** (today the first target's state is saved before the insert fails).
- [ ] **Step 3: Implement.** `BEGIN`; `writeState`; `saveHealth`; `deleteHealth`; insert `scan_runs`; `finishJob(ok)`; `COMMIT`. On error `ROLLBACK`, then `runNight`'s existing catch marks the job failed outside the transaction. `saveState`'s behaviour for its other callers is unchanged.
- [ ] **Step 4: Run, expect PASS**, plus `pnpm vitest run packages/identity`.
- [ ] **Step 5: Leave uncommitted.**

### Task 8: Regression, review, journal

- [ ] **Step 1:** `pnpm verify:s08` → PASS.
- [ ] **Step 2:** `pnpm verify` → PASS (S00 S01 S02 S04 S05 S07 S10a). Lint and typecheck are part of it.
- [ ] **Step 3:** Fresh reviewer (most capable model) over the whole working-tree diff against this plan; fix real findings test-first.
- [ ] **Step 4:** Append a note entry to `PROGRESS.md` (S08 stays `todo`: the scheduler items and the S03-dependent tests are left). Do not change the phase table.
- [ ] **Step 5:** Leave everything uncommitted and report to the owner.
