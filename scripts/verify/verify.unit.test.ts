import { describe, expect, it } from 'vitest';
import { parsePhaseTable, phasesToVerify, readPlan } from './plan.ts';
import { allPassed, formatSummary, runPhases } from './run.ts';
import type { Step } from './steps.ts';
import { PHASE_STEPS } from './steps.ts';

const TABLE = `
# Plan

| Phase | Name | Owner | Depends on | Acceptance | Status |
|---|---|---|---|---|---|
| \`S00\` | Foundation | agent | — | \`pnpm verify:s00\` | \`done\` |
| \`S01\` | Domain | both | S00 | \`pnpm verify:s01\` | \`done\` |
| \`S02\` | Probe | human | S01 | \`pnpm verify:s02\` | \`blocked\` |
| \`S10a\` | Design | agent | S00 | \`pnpm verify:s10a\` | \`todo\` |

Text after the table.
`;

const step = (label: string): Step => ({ label, command: ['true'] });

describe('parsePhaseTable', () => {
  it('reads id, name and status in table order', () => {
    expect(parsePhaseTable(TABLE)).toEqual([
      { id: 'S00', name: 'Foundation', status: 'done' },
      { id: 'S01', name: 'Domain', status: 'done' },
      { id: 'S02', name: 'Probe', status: 'blocked' },
      { id: 'S10a', name: 'Design', status: 'todo' },
    ]);
  });

  it('rejects an unknown status rather than guessing', () => {
    expect(() => parsePhaseTable(TABLE.replace('`blocked`', '`finished`'))).toThrow(
      /unknown status "finished"/,
    );
  });

  it('accepts pending (on hold by the owner), and verify skips it', () => {
    const phases = parsePhaseTable(TABLE.replace('`todo`', '`pending`'));
    expect(phases.find((p) => p.id === 'S10a')?.status).toBe('pending');
    expect(phasesToVerify(phases).map((p) => p.id)).not.toContain('S10a');
  });

  it('rejects a table with no Status column', () => {
    const noStatus = TABLE.replace(' Status |', ' Notes |');
    expect(() => parsePhaseTable(noStatus)).toThrow(/no "Status" column/);
  });

  it('parses the real execution plan with all 25 phases', () => {
    const ids = readPlan().map((p) => p.id);
    expect(ids).toEqual([
      'S00',
      'S01',
      'S02',
      'S03',
      'S03b',
      'S04',
      'S05',
      'S06',
      'S07',
      'S08',
      'S08a',
      'S08b',
      'S09',
      'S10a',
      'S10b',
      'S10c',
      'S10d',
      'S10e',
      'S10f',
      'S10g',
      'S10h',
      'S10i',
      'S11',
      'S12',
      'S13',
    ]);
  });
});

describe('phasesToVerify', () => {
  it('selects only done phases, keeping table order', () => {
    expect(phasesToVerify(parsePhaseTable(TABLE)).map((p) => p.id)).toEqual(['S00', 'S01']);
  });
});

describe('runPhases', () => {
  const phases = parsePhaseTable(TABLE);

  it('passes when every step of every phase passes', () => {
    const results = runPhases(
      phases.slice(0, 2),
      () => [step('a'), step('b')],
      () => true,
    );
    expect(results.map((r) => r.outcome)).toEqual(['pass', 'pass']);
    expect(allPassed(results)).toBe(true);
  });

  it('stops at the first failure and marks later phases not run', () => {
    const ran: string[] = [];
    const results = runPhases(
      phases,
      (id) => [step(`${id}-1`), step(`${id}-2`)],
      (s) => {
        ran.push(s.label);
        return s.label !== 'S01-1';
      },
    );

    expect(results.map((r) => r.outcome)).toEqual(['pass', 'fail', 'not run', 'not run']);
    expect(ran).toEqual(['S00-1', 'S00-2', 'S01-1']);
    expect(allPassed(results)).toBe(false);
  });

  it('fails a phase that has no acceptance steps instead of passing it', () => {
    const results = runPhases(
      phases.slice(0, 1),
      () => undefined,
      () => true,
    );
    expect(results[0]).toMatchObject({ outcome: 'fail' });
  });

  const live = (label: string): Step => ({ label, command: ['true'], liveOnly: true });

  it('skips live-only steps unless live steps are included', () => {
    const ran: string[] = [];
    const record = (s: Step) => {
      ran.push(s.label);
      return true;
    };
    runPhases(phases.slice(0, 1), () => [live('net'), step('offline')], record);
    expect(ran).toEqual(['offline']);
    ran.length = 0;
    runPhases(phases.slice(0, 1), () => [live('net'), step('offline')], record, {
      includeLive: true,
    });
    expect(ran).toEqual(['net', 'offline']);
  });

  it('fails a phase whose only steps are live-only when live steps are skipped', () => {
    const results = runPhases(
      phases.slice(0, 1),
      () => [live('net')],
      () => true,
    );
    expect(results[0]).toMatchObject({ outcome: 'fail' });
  });

  it('defines S02 acceptance: a live re-fetch, then offline checks of the recorded result', () => {
    const steps = PHASE_STEPS['S02'] ?? [];
    expect(steps[0]).toMatchObject({ liveOnly: true });
    expect(steps[0]?.command.join(' ')).toBe('pnpm exec tsx scripts/probe/cli.ts refetch');
    expect(steps.slice(1).map((s) => s.command.join(' '))).toEqual([
      'pnpm exec tsx scripts/probe/cli.ts check',
      'pnpm exec vitest run --project unit scripts/probe scripts/verify',
    ]);
    expect(steps.slice(1).every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S03 acceptance: the parser as code, offline tests only, no accuracy gate', () => {
    const steps = PHASE_STEPS['S03'] ?? [];
    expect(steps.map((s) => s.command.join(' '))).toEqual([
      'pnpm exec vitest run --project unit packages/parser packages/domain scripts/eval',
      'pnpm -s test:corpus',
    ]);
    expect(steps.every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S03b acceptance: the live corpus parse only when requested, then the offline gate', () => {
    const steps = PHASE_STEPS['S03b'] ?? [];
    expect(steps[0]).toMatchObject({ liveOnly: true });
    expect(steps[0]?.command.join(' ')).toBe('pnpm -s parse:corpus');
    expect(steps.slice(1).map((s) => s.command.join(' '))).toEqual(['pnpm -s eval:gate']);
    expect(steps.slice(1).every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S05 acceptance: static checks, unit, corpus with the ten alert files, noise report', () => {
    const commands = (PHASE_STEPS['S05'] ?? []).map((s) => s.command.join(' '));
    expect(commands).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm exec vitest run --project unit packages/alert scripts/alert scripts/verify tests/guards',
      'pnpm -s test:corpus',
      'pnpm -s report:s05',
    ]);
    expect((PHASE_STEPS['S05'] ?? []).every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S06 acceptance: static checks and the compliance unit tests, offline', () => {
    const commands = (PHASE_STEPS['S06'] ?? []).map((s) => s.command.join(' '));
    expect(commands).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm exec vitest run --project unit packages/compliance packages/domain scripts/verify tests/guards',
    ]);
    expect((PHASE_STEPS['S06'] ?? []).every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S04 acceptance: static checks, the store on Postgres, unit, integration, corpus, report', () => {
    const commands = (PHASE_STEPS['S04'] ?? []).map((s) => s.command.join(' '));
    expect(commands).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm db:up',
      'pnpm db:migrate',
      'pnpm exec vitest run --project unit packages/identity packages/domain scripts/verify',
      'pnpm exec vitest run --project integration packages/identity db',
      'pnpm -s test:corpus',
      'pnpm -s report:s04',
    ]);
    expect((PHASE_STEPS['S04'] ?? []).every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S08 acceptance: offline only, worker unit and integration against a local site', () => {
    const steps = PHASE_STEPS['S08'] ?? [];
    expect(steps.map((s) => s.command.join(' '))).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm check:browsers',
      'pnpm exec vitest run --project unit apps/worker scripts/verify tests/guards',
      'pnpm db:up',
      'pnpm db:migrate',
      'pnpm exec vitest run --project integration apps/worker db',
    ]);
    // Real sites are S08b; S08 never touches the live network.
    expect(steps.every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S07 acceptance: static checks, build, unit, integration, e2e, live replays, then the G4 check', () => {
    const steps = PHASE_STEPS['S07'] ?? [];
    const commands = steps.map((s) => s.command.join(' '));
    expect(commands).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm extension:build',
      'pnpm exec vitest run --project unit packages/manifest apps/extension apps/web/src/lib apps/web/src/app/(app)/extension scripts/manifest scripts/verify tests/guards',
      'pnpm db:up',
      'pnpm db:e2e',
      'pnpm db:migrate',
      'pnpm exec vitest run --project integration packages/manifest apps/worker',
      'pnpm exec playwright test e2e/s07-extension-page.spec.ts e2e/extension',
      'pnpm -s manifest replay vbet.am --times 5',
      'pnpm -s manifest replay totogaming.am --times 5',
      'pnpm -s manifest replay adjarabet.am --times 5',
      'pnpm -s manifest replay daznbet.fr --times 5',
      'pnpm -s manifest check',
    ]);
    // Only the replays reach real sites; the G4 check itself is offline and always runs.
    expect(steps.filter((s) => s.liveOnly === true).map((s) => s.command.join(' '))).toEqual(
      commands.filter((c) => c.includes('manifest replay')),
    );
  });

  it('defines S10b acceptance: static checks, unit, integration, then the data-screen e2e on the e2e database', () => {
    const steps = PHASE_STEPS['S10b'] ?? [];
    expect(steps.map((s) => s.command.join(' '))).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm check:browsers',
      'pnpm exec vitest run --project unit packages/compare apps/web apps/worker packages/compliance tests/guards',
      'pnpm db:up',
      'pnpm db:migrate',
      'pnpm exec vitest run --project integration apps/worker apps/web db',
      'pnpm db:e2e',
      'pnpm exec playwright test e2e/s10b-data-screens.spec.ts e2e/s10a-design-system.spec.ts',
    ]);
    expect(steps.every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S10d acceptance: static checks, extension build, unit, integration, then the onboarding e2e with S10a, S10b and the extension logged in', () => {
    const steps = PHASE_STEPS['S10d'] ?? [];
    expect(steps.map((s) => s.command.join(' '))).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm check:browsers',
      'pnpm extension:build',
      'pnpm exec vitest run --project unit apps/web tests/guards',
      'pnpm db:up',
      'pnpm db:migrate',
      'pnpm exec vitest run --project integration apps/web db',
      'pnpm db:e2e',
      'pnpm exec playwright test e2e/s10d e2e/s10a-design-system.spec.ts e2e/s10b-data-screens.spec.ts e2e/extension --project setup --project chromium --project onboarding --project extension',
    ]);
    // Files before `--project`: the flag takes several values, so a path after it reads as a project.
    const e2e: readonly string[] = steps.at(-1)?.command ?? [];
    expect(e2e.indexOf('--project')).toBeGreaterThan(e2e.indexOf('e2e/extension'));
    expect(steps.every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S10f acceptance: static checks, extension build, unit, integration, the manual scan e2e on its own server, then S03 and S08 again', () => {
    const steps = PHASE_STEPS['S10f'] ?? [];
    expect(steps.map((s) => s.command.join(' '))).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm check:browsers',
      'pnpm extension:build',
      'pnpm exec vitest run --project unit apps/web apps/worker packages/parser packages/domain tests/guards',
      'pnpm db:up',
      'pnpm db:migrate',
      'pnpm exec vitest run --project integration apps/web apps/worker db',
      'pnpm db:e2e',
      'pnpm exec playwright test e2e/s10f --project scan',
      'pnpm verify:s03',
      'pnpm verify:s08',
    ]);
    // Files before `--project`: the flag takes several values, so a path after it reads as a project.
    const e2e: readonly string[] =
      steps.find((s) => s.command.includes('playwright'))?.command ?? [];
    expect(e2e.indexOf('--project')).toBeGreaterThan(e2e.indexOf('e2e/s10f'));
    // Offline: the e2e worker uses a scripted model and a local site; real sites are the owner's click.
    expect(steps.every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S10g acceptance: static checks, unit, integration, the s10g and s10c e2e suites', () => {
    const steps = PHASE_STEPS['S10g'] ?? [];
    expect(steps.map((s) => s.command.join(' '))).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm check:browsers',
      'pnpm exec vitest run --project unit apps/web packages/generation packages/domain scripts/verify tests/guards',
      'pnpm db:up',
      'pnpm db:migrate',
      'pnpm exec vitest run --project integration apps/web db',
      'pnpm db:e2e',
      'pnpm exec playwright test e2e/s10h e2e/s10c --project setup --project chromium',
    ]);
    // Files before `--project`: the flag takes several values, so a path after it reads as a project.
    const e2e: readonly string[] = steps.at(-1)?.command ?? [];
    expect(e2e.indexOf('--project')).toBeGreaterThan(e2e.indexOf('e2e/s10c'));
    // Offline: the e2e server plays a scripted model; the first live turn is the owner's click.
    expect(steps.every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines S10h acceptance: static checks, unit, integration, the s10h and s10c e2e suites', () => {
    const steps = PHASE_STEPS['S10h'] ?? [];
    expect(steps.map((s) => s.command.join(' '))).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm check:browsers',
      'pnpm exec vitest run --project unit apps/web packages/generation packages/domain scripts/verify tests/guards',
      'pnpm db:up',
      'pnpm db:migrate',
      'pnpm exec vitest run --project integration apps/web db',
      'pnpm db:e2e',
      'pnpm exec playwright test e2e/s10h e2e/s10c --project setup --project chromium',
    ]);
    const e2e: readonly string[] = steps.at(-1)?.command ?? [];
    expect(e2e).toContain('e2e/s10h');
    expect(e2e.indexOf('--project')).toBeGreaterThan(e2e.indexOf('e2e/s10c'));
    // Offline: the e2e server plays a scripted model; the first live turn is the owner's click.
    expect(steps.every((s) => s.liveOnly !== true)).toBe(true);
  });

  it('defines acceptance steps for S00', () => {
    expect(PHASE_STEPS['S00']?.length).toBeGreaterThan(0);
  });

  it('defines S01 acceptance: static checks, unit tests, corpus tests, then the scorecard', () => {
    const commands = (PHASE_STEPS['S01'] ?? []).map((s) => s.command.join(' '));
    expect(commands).toEqual([
      'pnpm typecheck',
      'pnpm lint',
      'pnpm format:check',
      'pnpm exec vitest run --project unit packages/domain packages/parser tools/capture scripts/eval tests/guards',
      'pnpm test:corpus',
      'pnpm eval:corpus',
    ]);
  });
});

describe('formatSummary', () => {
  it('prints one line per phase and an overall result', () => {
    const phases = parsePhaseTable(TABLE).slice(0, 2);
    const results = runPhases(
      phases,
      () => [step('x')],
      (s) => s.label !== 'x',
    );
    const text = formatSummary(results);

    expect(text).toContain('S00    FAIL');
    expect(text).toContain('S01    NOT RUN');
    expect(text).toContain('result: FAIL');
  });
});
