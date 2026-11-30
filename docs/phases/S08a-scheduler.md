# S08a — Night scheduler

**Owner:** agent · **Depends on:** S08 · **Blocks:** S08b · **Status:** `pending` (owner decision, 2026-11-30)

**Split from S08 on 2026-11-27 (owner decision).** S08 built the fetcher, the night plan, the job
queue and the night run (`runNight`, `pnpm worker:night`), and is `done`. What is left of the
scheduler is its own phase, so S08 is not held open by it. Like S08, this phase works against a
local fixture site and a local database only; real sites are S08b.

## Read first
- `docs/phases/S08-fetcher.md`
- `apps/worker/src/schedule.ts`, `queue.ts`, `night.ts`, `cli.ts`
- `PROGRESS.md`, the S08 entries of 2026-11-16 and 2026-11-27

## Tasks
- [ ] **A job left from an earlier night is never run under tonight's date.** Today `claimDue` claims
      any queued job whose time has come, also one from an earlier night, and `runNight` scans it
      and records it under tonight. A job from an earlier night that is still `queued` (the machine
      was off, a night ran past its window) is closed as `failed` with the reason that its night
      ended before it ran. Only tonight's jobs are claimed
- [ ] **`--night` is checked before anything waits.** A date that is not `YYYY-MM-DD`, or that lies
      more than one day after the worker's local date, is refused at once with exit code 2 and a
      message saying why. Today a night far in the future makes the run sleep until then
- [ ] **Unattended night start, prepared, not installed.** A command that prints the launchd agent
      (`~/Library/LaunchAgents`) that starts `pnpm worker:night` once a night before the 02:00 window,
      with its log paths, and the exact commands to install and remove it. Installing it changes the
      owner's machine, so the owner does it (S08b human task); the agent never installs it
- [ ] `pnpm worker:night` prints one line per target and exits non-zero when a run failed, so an
      unattended start leaves a readable log

## Tests owed
- **integration:** a queued job of an earlier night is closed as `failed` with its reason and is not
  scanned; tonight's jobs still run, and no `scan_runs` row is written under tonight for the old job
- **integration:** running a night whose window has passed still closes the old jobs and scans nothing twice
- **unit:** `--night` parsing: valid date, malformed date, a date more than one day ahead (refused),
  no flag (the local date). Dates from an injected clock, never `Date.now()` in an assertion
- **unit:** the printed launchd definition: the program, the start time before 02:00 local time, the
  working directory and the log paths; no secret (the API key stays in the git-ignored `.env`)

## Acceptance
```
pnpm verify:s08a
```
The verify steps are added to `scripts/verify/steps.ts` when this phase is built (as for every
phase): typecheck, lint, format, the worker unit tests, Postgres up and migrated, the worker
integration tests.

## Stop if
- A test would need a real site or the live model. Those are S08b
- The task would install, load or start anything on the owner's machine (launchd, cron, a login
  item). Print it; the owner installs it in S08b
- A change would alter what S08 proves (tiers, demotion, incomplete scans, D11). That is S08, which is `done`
