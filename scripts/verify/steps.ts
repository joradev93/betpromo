/**
 * Acceptance steps per phase. A phase's acceptance passes only if every step exits 0.
 * Each phase adds its own entry here when it is built. A phase with no entry fails:
 * an unbuilt phase must never look green.
 */
export interface Step {
  readonly label: string;
  readonly command: readonly [string, ...string[]];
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
};
