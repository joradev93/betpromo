import { describe, expect, it } from 'vitest';
import { UI_SOURCE_EXTENSION, auditSource, uiSources } from './ui-source.ts';

/**
 * Design audit for apps/web (S10a, design brief §5 and §12, CLAUDE.md design constraints; light
 * theme, owner 2026-11-30): one soft shadow (`shadow-card`) and nothing else, no backdrop blur, no
 * radius above 20px, no pills, and no colour that is not a token. Colour literals and the shadow
 * value are allowed only in the token file.
 */
const TOKEN_FILE = 'apps/web/src/styles/tokens.css';

describe('design audit detectors (not vacuous)', () => {
  it.each([
    'shadow-md',
    'shadow',
    'box-shadow: 0 1px 2px',
    'backdrop-blur-sm',
    'backdrop-filter: blur(4px)',
    'rounded-xl',
    'rounded-2xl',
    'rounded-full',
    'rounded-[24px]',
    'style={{ borderRadius: 24 }}',
    'shadow-lg',
    'drop-shadow-md',
    'text-shadow-sm',
    'filter: drop-shadow(0 1px 2px)',
    'text-shadow: 0 1px 2px',
    "style={{ filter: 'drop-shadow(0 0 2px)' }}",
    'shadow-[0_1px_2px_black]',
    'color: #fff',
    'rgb(0 0 0)',
    'hsla(0, 0%, 0%, 1)',
    'oklch(0.5 0.1 200)',
    'bg-zinc-800',
    'text-black',
    'border-white/10',
    'text-red-500',
    'outline-none',
    'focus-visible:outline-hidden',
    'style={{ boxShadow: "0 1px 2px" }}',
    'style={{ backdropFilter: "blur(4px)" }}',
    "style={{ borderRadius: '50%' }}",
    'rounded-[2rem]',
    'rounded-[50%]',
    'rounded-(--radius-xl)',
    'bg-[red]',
    'text-[white]',
    'fill="white"',
    "stroke='red'",
    'color: black;',
    'background-color: rebeccapurple;',
    'font-extrabold',
    'font-black',
    'font-weight: 900;',
  ])('flags %s', (sample) => {
    expect(auditSource('sample.tsx', sample)).not.toEqual([]);
  });

  it.each([
    'rounded-md',
    'rounded-sm',
    'rounded-lg',
    'rounded-[3px]',
    'rounded-[0.5rem]',
    'bg-surface',
    'text-tertiary',
    'style={{ borderRadius: 4 }}',
    'fill="none"',
    'stroke="currentColor"',
    'color: var(--text-primary);',
    'background: transparent;',
    'font-semibold',
    'font-medium',
    'font-bold',
    'font-weight: 700;',
    'shadow-card',
    'hover:shadow-card',
    'rounded-icon',
    'rounded-[12px]',
    'rounded-[15px]',
    'rounded-[1rem]',
    'style={{ borderRadius: 20 }}',
    'font-mono',
  ])('allows %s', (sample) => {
    expect(auditSource('sample.tsx', sample)).toEqual([]);
  });

  it('allows colour literals in the token file only', () => {
    expect(auditSource(TOKEN_FILE, '--bg-base: #0A0A0B;')).toEqual([]);
    expect(auditSource(TOKEN_FILE, 'box-shadow: none')).not.toEqual([]);
    expect(auditSource(TOKEN_FILE, '--shadow-card: 0 3.5px 5.5px rgba(0,0,0,0.04);')).toEqual([]);
    expect(auditSource('sample.css', '--shadow-card: 0 1px 2px red;')).not.toEqual([]);
  });
});

describe('apps/web design audit', () => {
  it('finds the web sources to audit', () => {
    expect(uiSources().map((s) => s.path)).toContain(TOKEN_FILE);
  });

  it('audits .js, .jsx and .mjs files too', () => {
    for (const p of ['apps/web/src/x.js', 'apps/web/src/x.jsx', 'apps/web/src/x.mjs']) {
      expect(UI_SOURCE_EXTENSION.test(p)).toBe(true);
    }
  });

  it('has no shadow but shadow-card, no blur, large radius, pill or non-token colour', () => {
    const offences = uiSources().flatMap((s) => auditSource(s.path, s.text));
    expect(offences).toEqual([]);
  });
});
