import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** docs/design-brief.md §5, verbatim. tokens.css is the only colour source (S10a). */
const BRIEF_TOKENS: Readonly<Record<string, string>> = {
  '--bg-base': '#0A0A0B',
  '--bg-surface': '#111113',
  '--bg-elevated': '#18181B',
  '--bg-overlay': '#1F1F23',
  '--border-subtle': 'rgba(255,255,255,0.06)',
  '--border-default': 'rgba(255,255,255,0.10)',
  '--border-strong': 'rgba(255,255,255,0.16)',
  '--text-primary': '#F4F4F5',
  '--text-secondary': '#A1A1AA',
  '--text-tertiary': '#71717A',
  '--text-disabled': '#52525B',
  '--accent-primary': '#3DD68C',
  '--accent-primary-hover': '#34C478',
  '--accent-primary-muted': 'rgba(61,214,140,0.12)',
  '--success': '#3DD68C',
  '--warning': '#F5A524',
  '--danger': '#F43F5E',
  '--info': '#3B82F6',
  '--vertical-sports': '#3DD68C',
  '--vertical-casino': '#A78BFA',
  '--vertical-live-casino': '#22D3EE',
  '--vertical-poker': '#F5A524',
  '--vertical-bingo': '#F43F5E',
  '--radius-sm': '4px',
  '--radius-md': '6px',
  '--radius-lg': '8px',
};

const read = (name: string): string => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

/** Colour values compare without spaces and case: `#22D3EE` and `#22d3ee` are the same colour. */
const normalise = (value: string): string => value.replace(/\s+/g, '').toLowerCase();

function declarations(css: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    out.set(m[1] ?? '', normalise(m[2] ?? ''));
  }
  return out;
}

describe('design tokens (design-brief §5)', () => {
  const tokens = declarations(read('tokens.css'));

  it.each(Object.entries(BRIEF_TOKENS))('%s is %s', (name, value) => {
    expect(tokens.get(name)).toBe(normalise(value));
  });

  it('switches off Tailwind’s default palette, so only the tokens exist as colours', () => {
    expect(read('globals.css')).toMatch(/--color-\*:\s*initial/);
  });
});
