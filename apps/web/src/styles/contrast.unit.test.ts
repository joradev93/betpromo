import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, over, parseColour } from './contrast.ts';

/**
 * Light theme readability (light-theme design §7.2; design brief §10 "All body text passes
 * WCAG AA"). Every text colour reaches 4.5:1 on each surface text sits on, and a badge colour
 * also on its own 12% tint.
 */
const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const token = (name: string): string => {
  const m = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens);
  if (m?.[1] === undefined) throw new Error(`token ${name} missing`);
  return m[1].trim();
};

const SURFACES = ['--bg-surface', '--bg-base', '--bg-elevated'];
const SEMANTIC_AND_VERTICAL = [
  '--success',
  '--warning',
  '--danger',
  '--info',
  '--vertical-sports',
  '--vertical-casino',
  '--vertical-live-casino',
  '--vertical-poker',
  '--vertical-bingo',
];
const TEXT = [
  '--text-primary',
  '--text-secondary',
  '--text-tertiary',
  '--accent-text',
  ...SEMANTIC_AND_VERTICAL,
];

/** The 12% badge tint of `colour` over white, as an opaque hex. */
function tint(colour: string): string {
  const [r, g, b] = over(
    [...parseColour(colour).slice(0, 3), 0.12] as unknown as Parameters<typeof over>[0],
    [255, 255, 255, 1],
  );
  const hex = (v: number): string => Math.round(v).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

describe('text contrast (WCAG AA)', () => {
  it.each(TEXT.flatMap((t) => SURFACES.map((s) => [t, s])))('%s on %s is 4.5:1 or more', (t, s) => {
    expect(contrastRatio(token(t), token(s))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(SEMANTIC_AND_VERTICAL)('%s on its own 12%% badge tint is 4.5:1 or more', (t) => {
    expect(contrastRatio(token(t), tint(token(t)))).toBeGreaterThanOrEqual(4.5);
  });

  // /compare row fills (S10h): every text colour a row holds stays readable on them.
  it.each(
    TEXT.flatMap((t) =>
      ['--danger-subtle', '--success-subtle', '--warning-subtle'].map((s) => [t, s]),
    ),
  )('%s on the %s row fill is 4.5:1 or more', (t, s) => {
    expect(contrastRatio(token(t), token(s))).toBeGreaterThanOrEqual(4.5);
  });

  it('white text on the primary button fill is 4.5:1 or more', () => {
    expect(contrastRatio(token('--on-accent'), token('--accent-strong'))).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it('the light teal fill is not readable as text, so it has its own text token', () => {
    expect(contrastRatio(token('--accent-primary'), token('--bg-surface'))).toBeLessThan(4.5);
  });

  it('poker is not the warning colour (a vertical never reads as status)', () => {
    expect(token('--vertical-poker').toLowerCase()).not.toBe(token('--warning').toLowerCase());
  });
});
