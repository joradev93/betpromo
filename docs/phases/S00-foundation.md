# S00 — Foundation and verify harness

**Owner:** agent · **Depends on:** — · **Blocks:** everything

## Read first
- `CLAUDE.md` (all of it, rule 9 especially)
- `AGENTS.md`
- `docs/05-execution-plan.md` § Stack

## Tasks
- [ ] pnpm workspaces monorepo with the layout in the execution plan. Create every package, even empty ones, so imports never get invented later
- [ ] TypeScript strict. `noUncheckedIndexedAccess` on. No `any` in `packages/*`
- [ ] Vitest configured for unit, integration and corpus projects, separately runnable
- [ ] Playwright configured; use `PLAYWRIGHT_BROWSERS_PATH` if a browser is already present, never re-download
- [ ] Postgres via docker-compose, migrations that run from empty
- [ ] ESLint + Prettier, and a lint rule that fails on `.only` or `.skip` in tests
- [ ] `packages/domain/src/models.ts` — the **single** place any model id may appear
- [ ] The verify harness: `pnpm verify:s00` … `pnpm verify:s13`, plus `pnpm verify` running every phase marked done in `docs/05-execution-plan.md`, in order, stopping at the first failure
- [ ] `pnpm verify` prints a per-phase PASS/FAIL summary at the end. `PROGRESS.md` entries quote it

## Tests owed
- **unit:** a test asserting no model id string appears outside `packages/domain/src/models.ts` (walk the source tree, regex, fail on a second occurrence)
- **unit:** a test asserting `.only` and `.skip` do not appear in any test file
- **integration:** migrations run from an empty database and are idempotent

## Acceptance
```
pnpm verify:s00
```
Passes when: install is clean, typecheck passes, lint passes, migrations run from zero, the three tests above pass, and `pnpm verify` executes end to end on an otherwise empty project.

## Also do (not code, has lead time — G8)
- [ ] Write `docs/distribution.md`: the three extension install paths — Web Store, unpacked developer mode, and `ExtensionInstallForcelist` with a self-hosted update URL for managed Chrome. Note that force-install needs the machine on AD / Azure AD / MDM / Chrome Enterprise Core, and that a developer account defaults to a two-extension limit

## Stop if
- Anything in the stack section is unclear. Do not substitute a different database or framework.
