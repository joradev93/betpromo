import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** docs/design-brief.md §5, verbatim (light theme, owner 2026-11-30). tokens.css is the only colour source (S10a). */
const BRIEF_TOKENS: Readonly<Record<string, string>> = {
  '--bg-base': '#F8F9FA',
  '--bg-surface': '#FFFFFF',
  '--bg-elevated': '#EDF2F7',
  '--bg-overlay': '#FFFFFF',
  '--border-subtle': '#EDF2F7',
  '--border-default': '#E2E8F0',
  '--border-strong': '#CBD5E0',
  '--text-primary': '#2D3748',
  '--text-secondary': '#4A5568',
  '--text-tertiary': '#5A6B80',
  '--text-disabled': '#A0AEC0',
  '--accent-primary': '#4FD1C5',
  '--accent-primary-hover': '#38B2AC',
  '--accent-primary-muted': 'rgba(79,209,197,0.14)',
  '--accent-text': '#285E61',
  '--accent-strong': '#2C7A7B',
  '--success': '#276749',
  '--warning': '#9C4221',
  '--danger': '#C53030',
  '--info': '#2B6CB0',
  '--vertical-sports': '#22543D',
  '--vertical-casino': '#6B46C1',
  '--vertical-live-casino': '#086F83',
  '--vertical-poker': '#975A16',
  '--vertical-bingo': '#97266D',
  '--focus-outline': '#319795',
  '--on-accent': '#FFFFFF',
  '--backdrop': 'rgba(45,55,72,0.4)',
  '--radius-sm': '8px',
  '--radius-icon': '12px',
  '--radius-md': '15px',
  '--radius-lg': '20px',
  '--shadow-card': '0 3.5px 5.5px rgba(0,0,0,0.04)',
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
