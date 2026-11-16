import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOKENS_CSS, loadPalette, parseTokens, verticalColour, withAlpha } from './tokens.ts';

// D5 (owner, 2026-11-16): the email's colours come from the app's design tokens, never a copy.
describe('parseTokens', () => {
  it('reads the :root declarations and ignores comments and other blocks', () => {
    const css = [
      '/* header */',
      ':root {',
      '  /* Surfaces */',
      '  --bg-base: #0A0A0B;',
      '  --border-subtle: rgba(255,255,255,0.06);',
      '}',
      '@theme {',
      '  --radius-sm: 4px;',
      '}',
    ].join('\n');
    expect(parseTokens(css)).toEqual({
      'bg-base': '#0A0A0B',
      'border-subtle': 'rgba(255,255,255,0.06)',
    });
  });
});

describe('loadPalette', () => {
  it('reads the vertical colours from apps/web/src/styles/tokens.css', () => {
    const text = readFileSync(TOKENS_CSS, 'utf8');
    const casino = /--vertical-casino:\s*([^;]+);/.exec(text)?.[1];
    expect(casino).toBeDefined();
    expect(loadPalette()['vertical-casino']).toBe(casino);
  });
});

describe('verticalColour', () => {
  const palette = loadPalette();

  it('maps a coloured vertical to its token', () => {
    expect(verticalColour(palette, 'live_casino')).toBe(palette['vertical-live-casino']);
    expect(verticalColour(palette, 'sports')).toBe(palette['vertical-sports']);
  });

  it('gives no colour to the neutral verticals', () => {
    expect(verticalColour(palette, 'multi')).toBeUndefined();
    expect(verticalColour(palette, 'virtuals')).toBeUndefined();
  });
});

describe('withAlpha', () => {
  it('turns a hex colour into rgba with the given alpha', () => {
    expect(withAlpha('#A78BFA', 0.12)).toBe('rgba(167,139,250,0.12)');
  });

  it('rejects a value that is not a six-digit hex colour', () => {
    expect(() => withAlpha('red', 0.12)).toThrow();
  });
});
