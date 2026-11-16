/**
 * pnpm alert render --before <fixture-id | a.json> --after <b.json> --out <file.html> [--app-url <url>]
 * pnpm alert scenarios          write the ten scenarios to fixtures/alerts/<id>.html
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPair } from './pair.ts';
import { SCENARIOS, renderScenario } from './scenarios.ts';

export const ALERTS_DIR = fileURLToPath(new URL('../../fixtures/alerts', import.meta.url));

function option(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
}

function required(args: readonly string[], name: string): string {
  const value = option(args, name);
  if (value === undefined) throw new Error(`missing --${name}`);
  return value;
}

function main(args: readonly string[]): void {
  const [command, ...rest] = args;
  if (command === 'render') {
    const appUrl = option(rest, 'app-url');
    const out = renderPair({
      before: required(rest, 'before'),
      after: required(rest, 'after'),
      ...(appUrl === undefined ? {} : { appUrl }),
    });
    if (out === undefined) {
      console.log('No significant change — no email.');
      return;
    }
    const path = required(rest, 'out');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, out.html);
    console.log(`${out.subject}\nwritten to ${path}`);
    return;
  }
  if (command === 'scenarios') {
    mkdirSync(ALERTS_DIR, { recursive: true });
    for (const scenario of SCENARIOS) {
      const path = join(ALERTS_DIR, `${scenario.id}.html`);
      writeFileSync(path, renderScenario(scenario).html);
      console.log(`${scenario.id}: ${scenario.title}`);
    }
    return;
  }
  console.error(
    'usage: pnpm alert render --before <fixture-id|a.json> --after <b.json> --out <file.html> [--app-url <url>]\n       pnpm alert scenarios',
  );
  process.exit(2);
}

main(process.argv.slice(2));
