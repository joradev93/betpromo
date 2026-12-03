/**
 * The S03 spend log (owner decision D6: at most $10 of API credit for the phase; raised to $20, then $30, by
 * the owner on 2026-12-03 for the S03b acceptance run). Every live run appends its measured cost;
 * a run refuses to start once the total has reached the budget.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const BUDGET_USD = 30;

interface Entry {
  readonly at: string;
  readonly run: string;
  readonly usd: number;
}

const file = (root: string): string => join(root, 'spend.json');

function entries(root: string): Entry[] {
  return existsSync(file(root)) ? (JSON.parse(readFileSync(file(root), 'utf8')) as Entry[]) : [];
}

export function spentUsd(root: string): number {
  return entries(root).reduce((sum, e) => sum + e.usd, 0);
}

export function addSpend(root: string, entry: { run: string; usd: number }): void {
  mkdirSync(root, { recursive: true });
  const all = [...entries(root), { at: new Date().toISOString(), ...entry }];
  writeFileSync(file(root), `${JSON.stringify(all, null, 2)}\n`);
}
