# PROGRESS

Build journal. **Append only.** Never rewrite or delete an earlier entry.

One entry per phase attempt — done, failed or blocked. Format and rules are in `AGENTS.md`.

Current phase table: `docs/05-execution-plan.md`

---

## Template — copy this

```markdown
## <phase id> — <phase name> — <YYYY-MM-DD HH:MM>
Status: done | failed | blocked
Acceptance: `<command>` → PASS/FAIL (<numbers, if the phase has thresholds>)
Regression: `pnpm verify` → PASS/FAIL (<phases covered>)
Built: <what actually exists now that did not before>
Tests: <n unit, n integration, n corpus, n e2e>
Notes: <anything a future session needs to know>
Open questions: <or "none">
Blocked on: <only for blocked — exactly what a human must do>
```

---

## Log

<!-- Entries go below this line, oldest first. Do not touch anything above it. -->

## S00 — Foundation and verify harness — 2026-11-13 12:35
Status: done
Acceptance: `pnpm verify:s00` → PASS
Regression: `pnpm verify` → PASS (S00)
Built: pnpm workspaces monorepo with every package from the execution-plan layout (empty shells outside `packages/domain`); strict TypeScript (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`); ESLint flat config with a rule failing on focused/skipped tests; Prettier; Vitest projects `unit` / `integration` / `corpus` selected by file suffix; Playwright config pinned to 1.56.1 to match the browsers already installed (`pnpm check:browsers`); Postgres 17 via `compose.yaml` on port 5433; forward-only migration runner in `db/` (checksums, advisory lock, transaction per file); `packages/domain/src/models.ts` as the single home of model ids; verify harness in `scripts/verify/` reading phase status from the new Status column in `docs/05-execution-plan.md`; `docs/distribution.md` (G8).
Tests: 20 unit, 4 integration, 0 corpus, 0 e2e
Notes:
- Postgres runs on 5433 because a local Homebrew Postgres already holds 5432. Override with `DATABASE_URL`.
- Migrations live in root `db/`, not a workspace package; the execution-plan layout names none. The baseline migration creates no domain tables — those arrive with S01.
- `docs/05-execution-plan.md` gained a Status column (`todo` / `done` / `blocked`). `pnpm verify` runs every `done` phase in table order and stops at the first failure. A phase with no steps in `scripts/verify/steps.ts` fails rather than passing.
- `apps/web` is an empty TypeScript package; Next.js is installed when S10a starts.
- Both guards were checked against a planted model id and a planted focused test: both failed as intended, then passed after removal.
- `models.ts` lists the current Claude ids without assigning them to roles; S03 and S09 decide which role uses which model.
- Not committed: commits need the repository owner's approval per change.
Open questions: none
