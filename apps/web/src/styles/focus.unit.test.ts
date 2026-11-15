import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Focus outline (design brief §9, §10; owner 2026-11-15: stronger than the brief's accent/40,
 * which is about 2.5:1). WCAG 2.2 SC 1.4.11 asks 3:1 for a focus indicator against what is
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

type Rgba = readonly [number, number, number, number];

function parse(colour: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(colour);
  if (hex?.[1] !== undefined) {
    const n = Number.parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(colour);
  if (rgba === null) throw new Error(`cannot parse ${colour}`);
  return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), Number(rgba[4])];
}

const over = (top: Rgba, under: Rgba): Rgba => {
  const a = top[3];
  return [0, 1, 2]
    .map((i) => (top[i] ?? 0) * a + (under[i] ?? 0) * (1 - a))
    .concat(1) as unknown as Rgba;
};

const luminance = (c: Rgba): number => {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
};

const contrast = (a: Rgba, b: Rgba): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('focus outline', () => {
  const outline = parse(token('--focus-outline'));

  it.each(['--bg-base', '--bg-surface', '--bg-elevated', '--bg-overlay'])(
    'has at least 3:1 contrast on %s (WCAG 1.4.11)',
    (surface) => {
      const under = parse(token(surface));
      expect(contrast(over(outline, under), under)).toBeGreaterThanOrEqual(3);
    },
  );

  it('the brief’s accent/40 would not reach 3:1 (why the owner asked for stronger)', () => {
    const accent40: Rgba = [61, 214, 140, 0.4];
    const base = parse(token('--bg-base'));
    expect(contrast(over(accent40, base), base)).toBeLessThan(3);
  });

  it('is a 1px outline with a 1px offset, set in the base layer so utilities can refine it', () => {
    const base = /@layer base\s*{([\s\S]*?)\n}/.exec(globals)?.[1] ?? '';
    expect(base).toMatch(/:focus-visible\s*{[^}]*outline:\s*1px solid var\(--focus-outline\)/);
    expect(base).toMatch(/outline-offset:\s*1px/);
  });
});
