/**
 * The reasoning shown under "Show reasoning" uses the operator's words, never internal ones (third
 * user test, 2026-12-02: "expiry_days", "component fields", "propose_change" reached the screen).
 */
import { describe, expect, it } from 'vitest';
import { plainReasoning } from './plain-reasoning.ts';

describe('plainReasoning', () => {
  it('turns field keys into their labels and tool names into plain words', () => {
    const out = plainReasoning(
      "expiry_days and max_stake look like component fields. I'll try a propose_change, then check_change.",
    );
    expect(out).not.toMatch(/expiry_days|max_stake|propose_change|check_change|component/);
    expect(out).toContain('Days to use it');
    expect(out).toContain('Maximum stake');
    expect(out).toContain('a change');
    expect(out).toContain('values of the offer part');
  });

  it('replaces stance, patch and ref words, and leaves plain text alone', () => {
    expect(plainReasoning('With a conservative stance the patch uses ref own:12.')).not.toMatch(
      /stance|patch|ref own:12/,
    );
    expect(plainReasoning('Their wagering is 5x on the bonus.')).toBe(
      'Their wagering is 5x on the bonus.',
    );
  });
});
