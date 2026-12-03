import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUDGET_USD, addSpend, spentUsd } from './spend.ts';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'betpromo-spend-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('spend log', () => {
  it('starts at zero and adds every run', () => {
    expect(spentUsd(root)).toBe(0);
    addSpend(root, { run: 'sample full', usd: 0.4 });
    addSpend(root, { run: 'sample full', usd: 0.35 });
    expect(spentUsd(root)).toBeCloseTo(0.75, 10);
  });

  it('holds the owner budget for the phase (D6)', () => {
    expect(BUDGET_USD).toBe(30);
  });
});
