import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SCENARIOS, renderScenario } from '../../scripts/alert/scenarios.ts';

/**
 * Phase S05 acceptance: ten rendered emails exist in fixtures/alerts/ for a human to read, and they
 * are snapshots — a later change to wording or layout shows up in review as a file diff.
 * Regenerate with `pnpm alert scenarios` (or vitest -u) after an intended change.
 */
const DIR = fileURLToPath(new URL('../../fixtures/alerts/', import.meta.url));

describe('alert scenarios (fixtures/alerts)', () => {
  it('holds exactly the ten scenario emails', () => {
    expect(readdirSync(DIR).sort()).toEqual(SCENARIOS.map((s) => `${s.id}.html`).sort());
    expect(SCENARIOS).toHaveLength(10);
  });

  it.each(SCENARIOS.map((s) => [s.id, s] as const))('%s matches its file', async (id, scenario) => {
    await expect(renderScenario(scenario).html).toMatchFileSnapshot(`${DIR}${id}.html`);
  });
});
