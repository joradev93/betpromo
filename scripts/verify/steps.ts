/**
 * Acceptance steps per phase. A phase's acceptance passes only if every step exits 0.
 * Each phase adds its own entry here when it is built. A phase with no entry fails:
 * an unbuilt phase must never look green.
 */
export interface Step {
  readonly label: string;
  readonly command: readonly [string, ...string[]];
  /**
   * Needs the live network (real competitor sites). Runs only when the phase is verified on
   * its own (`pnpm verify:sNN`), never in the full `pnpm verify` regression, which must stay
   * offline and deterministic. A phase must also have offline steps (see runPhases).
   */
  readonly liveOnly?: true;
}

export const PHASE_STEPS: Readonly<Record<string, readonly Step[]>> = {
  S00: [
    { label: 'clean install', command: ['pnpm', 'install', '--frozen-lockfile'] },
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'playwright browsers present', command: ['pnpm', 'check:browsers'] },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label: 'unit tests (guards, migrations, verify harness)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'tests/guards',
        'db',
        'scripts',
      ],
    },
    {
      label: 'integration tests (migrations from empty, idempotent)',
      command: ['pnpm', 'exec', 'vitest', 'run', '--project', 'integration', 'db'],
    },
  ],
  S01: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    {
      label: 'unit tests (domain, parser, capture, eval, guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/domain',
        'packages/parser',
        'tools/capture',
        'scripts/eval',
        'tests/guards',
      ],
    },
    {
      label: 'corpus tests (offline, every fixture valid, at least one fixture)',
      command: ['pnpm', 'test:corpus'],
    },
    { label: 'scorecard runs end to end', command: ['pnpm', 'eval:corpus'] },
  ],
  S02: [
    {
      label: 're-fetch every ssr/endpoint verdict from this machine (live network, VPN off)',
      command: ['pnpm', 'exec', 'tsx', 'scripts/probe/cli.ts', 'refetch'],
      liveOnly: true,
    },
    {
      label: 'verdicts complete, headline matches, every re-fetch passed in the saved report',
      command: ['pnpm', 'exec', 'tsx', 'scripts/probe/cli.ts', 'check'],
    },
    {
      label: 'unit tests (probe check, verify harness)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'scripts/probe',
        'scripts/verify',
      ],
    },
  ],
  // S03 is the parser as code; its accuracy gate is S03b (owner decision 2026-11-27).
  S03: [
    {
      label: 'unit tests (parser, domain, eval)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/parser',
        'packages/domain',
        'scripts/eval',
      ],
    },
    {
      label: 'corpus tests (reduction keeps every expected promotion)',
      command: ['pnpm', '-s', 'test:corpus'],
    },
  ],
  S03b: [
    {
      label: 'parse every fixture with the parser model (live API, Message Batches, costs money)',
      command: ['pnpm', '-s', 'parse:corpus'],
      liveOnly: true,
    },
    {
      label: 'S03 gate: ratified thresholds on the recorded acceptance run (G7, G10)',
      command: ['pnpm', '-s', 'eval:gate'],
    },
  ],
  S04: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label: 'unit tests (identity: ladder, components, diff, lifecycle, 10 repeat runs)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/identity',
        'packages/domain',
        'scripts/verify',
      ],
    },
    {
      label: 'integration tests (identity store on Postgres, migrations)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'integration',
        'packages/identity',
        'db',
      ],
    },
    {
      label: 'corpus tests (G7: unchanged page → 0 diffs; one known change → exactly 1 diff)',
      command: ['pnpm', '-s', 'test:corpus'],
    },
    {
      label: 'report: parser variation and day pairs (information only)',
      command: ['pnpm', '-s', 'report:s04'],
    },
  ],
  S05: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    {
      label: 'lint (incl. betpromo/no-zero-fallback on packages/alert)',
      command: ['pnpm', 'lint'],
    },
    { label: 'format', command: ['pnpm', 'format:check'] },
    {
      label: 'unit tests (alert: significance policy, change set, drafts, renderer, scenarios)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/alert',
        'scripts/alert',
        'scripts/verify',
        'tests/guards',
      ],
    },
    {
      label: 'corpus tests (the ten emails in fixtures/alerts match, and only those ten exist)',
      command: ['pnpm', '-s', 'test:corpus'],
    },
    {
      label: 'report: alert noise from parser variation (information only)',
      command: ['pnpm', '-s', 'report:s05'],
    },
  ],
  // S06: the compliance engine is pure functions over a stored ParsedPromotion; no network, no DB.
  S06: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    {
      label:
        'unit tests (9 templates, rule data and loader, citations, coverage, competitor gate, guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/compliance',
        'packages/domain',
        'scripts/verify',
        'tests/guards',
      ],
    },
  ],
  S07: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    {
      label: 'lint (incl. betpromo/no-zero-fallback on the manifest and the extension)',
      command: ['pnpm', 'lint'],
    },
    { label: 'format', command: ['pnpm', 'format:check'] },
    {
      label: 'build the extension (unpacked folder and zip)',
      command: ['pnpm', 'extension:build'],
    },
    {
      label:
        'unit tests (manifest format, item rules, replay, reconnaissance, intake, G4 check, one-format guard)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/manifest',
        'apps/extension',
        'apps/web/src/lib',
        'apps/web/src/app/(app)/extension',
        'scripts/manifest',
        'scripts/verify',
        'tests/guards',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate e2e database', command: ['pnpm', 'db:e2e'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label:
        'integration tests (manifest store; server-side replay against a local fixture server)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'integration',
        'packages/manifest',
        'apps/worker',
      ],
    },
    {
      label:
        'e2e (the extension in Chromium learns a local site and reports its manifest; /extension states)',
      command: [
        'pnpm',
        'exec',
        'playwright',
        'test',
        'e2e/s07-extension-page.spec.ts',
        'e2e/extension',
      ],
    },
    ...(['vbet.am', 'totogaming.am', 'adjarabet.am', 'daznbet.fr'] as const).map(
      (domain): Step => ({
        label: `G4: replay the recorded ${domain} manifest 5 times (live network, owner's machine)`,
        command: ['pnpm', '-s', 'manifest', 'replay', domain, '--times', '5'],
        liveOnly: true,
      }),
    ),
    {
      label:
        'G4/G7: completeness ≥ 95%, 5 equal replays, item-page coverage 100% on every live site',
      command: ['pnpm', '-s', 'manifest', 'check'],
    },
  ],
  // S08: the fetcher, queue and schedule against a local fixture site only. Real sites are S08b.
  S08: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    {
      label: 'playwright browsers present (the browser tier)',
      command: ['pnpm', 'check:browsers'],
    },
    {
      label:
        'unit tests (egress, pacing, night plan, health, tiers, item pages, zero browser launches, one-format guard)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'apps/worker',
        'scripts/verify',
        'tests/guards',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label:
        'integration tests (each tier, demotion, incomplete scans, new promotion next night, queue, migrations)',
      command: ['pnpm', 'exec', 'vitest', 'run', '--project', 'integration', 'apps/worker', 'db'],
    },
  ],
  // S09: generation and scoped chat, headless. Deterministic generator and chat interpreter:
  // no model call anywhere (owner decision, 2026-12-01).
  S09: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    {
      label:
        'unit tests (generation and stances, chat patch path, starter lineup, compliance engine, guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/generation',
        'packages/compliance',
        'packages/compare',
        'packages/domain',
        'tests/guards',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label:
        'integration tests (generation store: an edit re-runs compliance, ACME-INT-001 and UKGC-BON-001 flip; migrations)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'integration',
        'apps/web/src/data/generation-store.integration.test.ts',
        'db',
      ],
    },
  ],
  S10a: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint (incl. betpromo/no-zero-fallback)', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'playwright browsers present', command: ['pnpm', 'check:browsers'] },
    {
      label: 'unit tests (web components, ESLint rules, design and honesty guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'apps/web',
        'eslint-rules',
        'tests/guards',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate e2e database', command: ['pnpm', 'db:e2e'] },
    {
      label: 'e2e: design system and honesty primitives (builds and serves apps/web)',
      command: ['pnpm', 'exec', 'playwright', 'test', 'e2e/s10a-design-system.spec.ts'],
    },
  ],
  // S10b: the data screens. The e2e suite seeds its own states (e2e/s10b/seed.ts) into the e2e
  // database; the web server reads the same database (playwright.config.ts).
  S10b: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint (incl. betpromo/no-zero-fallback)', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'playwright browsers present', command: ['pnpm', 'check:browsers'] },
    {
      label:
        'unit tests (coverage and gaps, screen rules, change log, ruleset version, honesty guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/compare',
        'apps/web',
        'apps/worker',
        'packages/compliance',
        'tests/guards',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label: 'integration tests (read layer, decisions, compliance store, worker, migrations)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'integration',
        'apps/worker',
        'apps/web',
        'db',
      ],
    },
    { label: 'migrate e2e database', command: ['pnpm', 'db:e2e'] },
    {
      label:
        'e2e: the data screens in four states, and the design system (builds and serves apps/web)',
      command: [
        'pnpm',
        'exec',
        'playwright',
        'test',
        'e2e/s10b-data-screens.spec.ts',
        'e2e/s10a-design-system.spec.ts',
      ],
    },
  ],
  // S10d: sign-up, onboarding and capture. Its e2e suite runs logged out on its own server and
  // database (`onboarding` project, betpromo_e2e_onboarding); the S10a and S10b suites and the
  // extension suite (S07, local site only) run again because every app screen now sits behind the
  // shared login (`setup` project). File filters come before `--project`: the flag takes several
  // values.
  // S10c: own compliance rules and remove competitor on /settings, the generate screens, chat and
  // export. The chat is deterministic: no model call anywhere (owner decision, 2026-12-01).
  S10c: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint (incl. betpromo/no-zero-fallback)', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'playwright browsers present', command: ['pnpm', 'check:browsers'] },
    {
      label:
        'unit tests (own rules, generation, chat turn, compliance engine, honesty and design guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'apps/web',
        'apps/worker',
        'packages/compliance',
        'packages/generation',
        'tests/guards',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label:
        'integration tests (own rules and re-check lock, competitor removal, generation store, screens data, migrations)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'integration',
        'apps/web',
        'apps/worker',
        'db',
      ],
    },
    { label: 'migrate e2e databases', command: ['pnpm', 'db:e2e'] },
    {
      label:
        'e2e: settings (own rules, remove competitor), generate, promotion chat and export, with the design system and data screens',
      command: [
        'pnpm',
        'exec',
        'playwright',
        'test',
        'e2e/s10c',
        'e2e/s10a-design-system.spec.ts',
        'e2e/s10b-data-screens.spec.ts',
        '--project',
        'setup',
        '--project',
        'chromium',
      ],
    },
  ],
  S10d: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint (incl. betpromo/no-zero-fallback)', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'playwright browsers present', command: ['pnpm', 'check:browsers'] },
    {
      label: 'build the extension (download on onboarding step 4)',
      command: ['pnpm', 'extension:build'],
    },
    {
      label: 'unit tests (auth, draft, wizard, capture steps, uploads, honesty guards)',
      command: ['pnpm', 'exec', 'vitest', 'run', '--project', 'unit', 'apps/web', 'tests/guards'],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label:
        'integration tests (accounts, sessions, create, capture and sources reads, migrations)',
      command: ['pnpm', 'exec', 'vitest', 'run', '--project', 'integration', 'apps/web', 'db'],
    },
    { label: 'migrate e2e databases', command: ['pnpm', 'db:e2e'] },
    {
      label:
        'e2e: sign-up, onboarding, capture and sources (onboarding server), then the design system, data screens and extension logged in',
      command: [
        'pnpm',
        'exec',
        'playwright',
        'test',
        'e2e/s10d',
        'e2e/s10a-design-system.spec.ts',
        'e2e/s10b-data-screens.spec.ts',
        'e2e/extension',
        '--project',
        'setup',
        '--project',
        'chromium',
        '--project',
        'onboarding',
        '--project',
        'extension',
      ],
    },
  ],
  // S10f: the manual scan ("Run scan" on /scan). Its e2e suite runs on its own server and
  // database (`scan` project, betpromo_e2e_scan, port 3103) with a test-only worker
  // (apps/worker/src/test/serve-fake.ts: scripted model, local site). Offline: real sites are only
  // ever read by the owner's own click. The parser (M10) and the worker (M12, the shared competitor
  // scan, the lock) changed, so S03 and S08 run again. File filters come before `--project`.
  S10f: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint (incl. betpromo/no-zero-fallback)', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'playwright browsers present', command: ['pnpm', 'check:browsers'] },
    {
      label: 'build the extension (download in the confirm dialog)',
      command: ['pnpm', 'extension:build'],
    },
    {
      label:
        'unit tests (budget guard, limits, run log words, learning loop, parser replies, model roles, honesty guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'apps/web',
        'apps/worker',
        'packages/parser',
        'packages/domain',
        'tests/guards',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label:
        'integration tests (run store, start refusals, learning reports, executor, own sources, lock, worker loop, migrations)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'integration',
        'apps/web',
        'apps/worker',
        'db',
      ],
    },
    { label: 'migrate e2e databases', command: ['pnpm', 'db:e2e'] },
    {
      label: 'e2e: the manual scan on /scan (scan server, fake worker, extension double)',
      command: ['pnpm', 'exec', 'playwright', 'test', 'e2e/s10f', '--project', 'scan'],
    },
    { label: 'S03 again: the parser as code (M10)', command: ['pnpm', 'verify:s03'] },
    { label: 'S08 again: the fetcher and night run (M12, lock)', command: ['pnpm', 'verify:s08'] },
  ],
  // S10g: the real AI chat, offline. Every model turn is the scripted model (no paid call): in the
  // unit and integration tests directly, in the e2e through the web server's
  // BETPROMO_E2E_FAKE_CHAT. The first live turn is the owner's click.
  S10g: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint (incl. betpromo/no-zero-fallback)', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'playwright browsers present', command: ['pnpm', 'check:browsers'] },
    {
      label:
        'unit tests (agent loop, tools, context, honesty check, spend guard, stream, chat panel, verify steps, model ids, design guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'apps/web',
        'packages/generation',
        'packages/domain',
        'scripts/verify',
        'tests/guards',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label:
        'integration tests (chat turn with the scripted model, spend guard, chat store, migrations)',
      command: ['pnpm', 'exec', 'vitest', 'run', '--project', 'integration', 'apps/web', 'db'],
    },
    { label: 'migrate e2e databases', command: ['pnpm', 'db:e2e'] },
    {
      // The web server plays a scripted model (BETPROMO_E2E_FAKE_CHAT): no test calls the Claude API.
      label:
        'e2e: the AI chat (now on the line page) on a scripted model, then the S10c suites again',
      command: [
        'pnpm',
        'exec',
        'playwright',
        'test',
        // S10h moved the AI chat suite to the line page (owner decision, 2026-12-02).
        'e2e/s10h',
        'e2e/s10c',
        '--project',
        'setup',
        '--project',
        'chromium',
      ],
    },
  ],
  // S10h: the line page (owner decisions, 2026-12-02; supersedes decision 31 for the screens). The
  // line chat runs on the scripted model in every test (no paid call); /generate is gone, so the
  // S10c suites that remain run again on the same server.
  S10h: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint (incl. betpromo/no-zero-fallback)', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'playwright browsers present', command: ['pnpm', 'check:browsers'] },
    {
      label:
        'unit tests (line view, line reason, drafts from a base, line agent and create_draft, line page, compare order, sidebar, guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'apps/web',
        'packages/generation',
        'packages/domain',
        'scripts/verify',
        'tests/guards',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    {
      label:
        'integration tests (line view, line chat store and turn, chat drafts, stance, migrations)',
      command: ['pnpm', 'exec', 'vitest', 'run', '--project', 'integration', 'apps/web', 'db'],
    },
    { label: 'migrate e2e databases', command: ['pnpm', 'db:e2e'] },
    {
      // The web server plays a scripted model (BETPROMO_E2E_FAKE_CHAT): no test calls the Claude API.
      label: 'e2e: the line page and its chat on a scripted model, then the S10c suites again',
      command: [
        'pnpm',
        'exec',
        'playwright',
        'test',
        'e2e/s10h',
        'e2e/s10c',
        '--project',
        'setup',
        '--project',
        'chromium',
      ],
    },
  ],
  // S10i: the money layer (owner decisions, 2026-12-03). Pure formulas in @betpromo/economics; the
  // line page shows them on every card and in "Compare all". No model call anywhere.
  S10i: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint (incl. betpromo/no-zero-fallback)', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    { label: 'playwright browsers present', command: ['pnpm', 'check:browsers'] },
    {
      label: 'unit tests (bonus maths, estimates, money section, compare money rows)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/economics',
        'apps/web',
        'scripts/verify',
      ],
    },
    { label: 'postgres up', command: ['pnpm', 'db:up'] },
    { label: 'migrate dev database', command: ['pnpm', 'db:migrate'] },
    { label: 'migrate e2e databases', command: ['pnpm', 'db:e2e'] },
    {
      label: 'e2e: money on the line page and in Compare all, then the S10h suite again',
      command: [
        'pnpm',
        'exec',
        'playwright',
        'test',
        'e2e/s10i',
        'e2e/s10h',
        '--project',
        'setup',
        '--project',
        'chromium',
      ],
    },
  ],
  // S11: document parsing offline. The fixtures are owner-supplied; the live PDF run is
  // `pnpm documents:live` (information only, on the owner's go), so it is not a step here.
  // Owner decision 2026-11-30: S11 is done before the document fixtures exist; the owner adds
  // them in the final end-to-end test. The corpus suite checks each fixture once it is added
  // (exact match for spreadsheets, G7); `scripts/documents/cli.ts check` reports what is missing.
  S11: [
    { label: 'typecheck', command: ['pnpm', 'typecheck'] },
    { label: 'lint', command: ['pnpm', 'lint'] },
    { label: 'format', command: ['pnpm', 'format:check'] },
    {
      label: 'unit tests (documents, parser, document scripts, verify, guards)',
      command: [
        'pnpm',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        'packages/documents',
        'packages/parser',
        'scripts/documents',
        'scripts/verify',
        'tests/guards',
      ],
    },
    { label: 'corpus tests', command: ['pnpm', '-s', 'test:corpus'] },
  ],
};
