import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast.ts';

/**
 * Focus outline (design brief §9, §10; light theme, owner 2026-11-30: solid teal, 3:1 or more). WCAG 2.2 SC 1.4.11 asks 3:1 for a focus indicator against what is
 * next to it — here every surface a focusable element can sit on.
 */
const read = (name: string): string => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
const tokens = read('tokens.css');
const globals = read('globals.css');

const token = (name: string): string => {
  const m = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens);
  if (m?.[1] === undefined) throw new Error(`token ${name} missing`);
  return m[1].trim();
};

describe('focus outline', () => {
  it.each(['--bg-base', '--bg-surface', '--bg-elevated', '--bg-overlay'])(
    'has at least 3:1 contrast on %s (WCAG 1.4.11)',
    (surface) => {
      expect(contrastRatio(token('--focus-outline'), token(surface))).toBeGreaterThanOrEqual(3);
    },
  );

  it('is a 1px outline with a 1px offset, set in the base layer so utilities can refine it', () => {
    const base = /@layer base\s*{([\s\S]*?)\n}/.exec(globals)?.[1] ?? '';
    expect(base).toMatch(/:focus-visible\s*{[^}]*outline:\s*1px solid var\(--focus-outline\)/);
    expect(base).toMatch(/outline-offset:\s*1px/);
  });
});
