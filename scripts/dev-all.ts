/**
 * pnpm dev:all
 *
 * Starts the web app (`next dev`, port 3100) and the manual scan worker (`pnpm worker:serve`)
 * together, with their output in this terminal (S10f spec §6.6). Ctrl+C stops both; when either
 * one ends by itself, the other is stopped too. The worker stops as Stop does: it finishes the page
 * in hand first, so the exit can take a moment.
 */
import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';

const children: ChildProcess[] = [
  spawn('pnpm', ['--filter', '@betpromo/web', 'dev'], { stdio: 'inherit' }),
  spawn('pnpm', ['worker:serve'], { stdio: 'inherit' }),
];

let stopping = false;
let exitCode = 0;
/** Children that exited, or never started. */
const ended = new Set<ChildProcess>();
const running = (c: ChildProcess): boolean => !ended.has(c);

function settle(child: ChildProcess): void {
  ended.add(child);
  if (children.every((c) => !running(c))) process.exit(exitCode);
}

function stopAll(): void {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (running(child)) child.kill('SIGINT');
}

process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);

for (const child of children) {
  child.on('exit', (code, signal) => {
    if (!stopping) {
      // One ended by itself: report its failure, and stop the other.
      exitCode = code ?? (signal === null ? 0 : 1);
      stopAll();
    }
    settle(child);
  });
  child.on('error', (error) => {
    console.error('dev:all: cannot start a process', error);
    exitCode = 1;
    stopAll();
    if (child.pid === undefined) settle(child);
  });
}
