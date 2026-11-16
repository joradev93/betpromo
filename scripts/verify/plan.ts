/**
 * Reads the phase table in docs/05-execution-plan.md.
 * That table is the single source of truth for phase order and status.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PLAN_PATH = fileURLToPath(new URL('../../docs/05-execution-plan.md', import.meta.url));

/** `pending`: put on hold by the owner. An agent never starts it, and `pnpm verify` skips it. */
export const STATUSES = ['todo', 'done', 'blocked', 'pending'] as const;
export type Status = (typeof STATUSES)[number];

export interface Phase {
  readonly id: string;
  readonly name: string;
  readonly status: Status;
}

const unquote = (cell: string): string => cell.trim().replace(/^`(.*)`$/, '$1');

function splitRow(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(unquote);
}

export function parsePhaseTable(markdown: string): Phase[] {
  const lines = markdown.split('\n');
  const headerIndex = lines.findIndex((l) => /^\|\s*Phase\s*\|/.test(l));
  if (headerIndex === -1) throw new Error('Phase table not found in the execution plan.');

  const header = splitRow(lines[headerIndex] ?? '');
  const col = (name: string): number => {
    const i = header.indexOf(name);
    if (i === -1) throw new Error(`Phase table has no "${name}" column.`);
    return i;
  };
  const idCol = col('Phase');
  const nameCol = col('Name');
  const statusCol = col('Status');

  const phases: Phase[] = [];
  for (const line of lines.slice(headerIndex + 2)) {
    if (!line.trim().startsWith('|')) break;
    const cells = splitRow(line);
    const id = cells[idCol] ?? '';
    const status = cells[statusCol] ?? '';
    if (!/^S\d{2}[a-z]?$/.test(id)) throw new Error(`Bad phase id in plan: "${id}"`);
    if (!(STATUSES as readonly string[]).includes(status)) {
      throw new Error(`Phase ${id} has unknown status "${status}". Use: ${STATUSES.join(', ')}.`);
    }
    phases.push({ id, name: cells[nameCol] ?? '', status: status as Status });
  }

  if (phases.length === 0) throw new Error('Phase table is empty.');
  return phases;
}

export function readPlan(path: string = PLAN_PATH): Phase[] {
  return parsePhaseTable(readFileSync(path, 'utf8'));
}

/** Phases `pnpm verify` runs: every `done` phase, in table order. */
export function phasesToVerify(phases: readonly Phase[]): Phase[] {
  return phases.filter((p) => p.status === 'done');
}
