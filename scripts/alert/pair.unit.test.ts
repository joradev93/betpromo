import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderPair } from './pair.ts';

const FIXTURE = 'vbet.am-2026-11-14-8';
const expectedOf = (id: string): { page: string; promotions: Record<string, unknown>[] } =>
  JSON.parse(readFileSync(new URL(`../../fixtures/${id}/expected.json`, import.meta.url), 'utf8'));

function afterFile(change?: (p: Record<string, unknown>) => void): string {
  const expected = expectedOf(FIXTURE);
  if (change !== undefined) change(expected.promotions[0] as Record<string, unknown>);
  const path = join(mkdtempSync(join(tmpdir(), 'alert-pair-')), 'after.json');
  writeFileSync(path, JSON.stringify(expected));
  return path;
}

// Phase S05: "a CLI: given fixture A and mutated A′, write the rendered email to a file".
describe('renderPair', () => {
  it('renders the email for fixture A and a changed copy A′', () => {
    const after = afterFile((p) => {
      const [c0] = p['components'] as Record<string, unknown>[];
      if (c0 !== undefined) c0['wagering_requirement'] = 5;
    });
    const out = renderPair({ before: FIXTURE, after });
    expect(out?.subject).toBe('Competitor update detected — vbet.am');
    expect(out?.html).toContain('Wagering requirement');
  });

  it('gives no email when A′ equals A', () => {
    expect(renderPair({ before: FIXTURE, after: afterFile() })).toBeUndefined();
  });

  it('accepts a JSON file as A too', () => {
    const before = afterFile();
    const after = afterFile((p) => {
      p['ends_on'] = '2026-12-31';
    });
    expect(renderPair({ before, after })?.html).toContain('31 Dec 2026');
  });
});
