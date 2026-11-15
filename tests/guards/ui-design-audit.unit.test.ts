import { describe, expect, it } from 'vitest';
import { UI_SOURCE_EXTENSION, auditSource, uiSources } from './ui-source.ts';

/**
 * Design audit for apps/web (S10a, design brief §5 and §12, CLAUDE.md design constraints):
 * no shadows, no backdrop blur, no radius above 8px, no pills, and no colour that is not a
 * token. Colour literals are allowed only in the token file.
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
    'rounded-[12px]',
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
    'style={{ borderRadius: 12 }}',
    "style={{ borderRadius: '50%' }}",
    'rounded-[1rem]',
    'rounded-[50%]',
    'rounded-(--radius-xl)',
    'bg-[red]',
    'text-[white]',
    'fill="white"',
    "stroke='red'",
    'color: black;',
    'background-color: rebeccapurple;',
    'font-bold',
    'font-extrabold',
    'font-weight: 700;',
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
    'font-mono',
  ])('allows %s', (sample) => {
    expect(auditSource('sample.tsx', sample)).toEqual([]);
  });

  it('allows colour literals in the token file only', () => {
    expect(auditSource(TOKEN_FILE, '--bg-base: #0A0A0B;')).toEqual([]);
    expect(auditSource(TOKEN_FILE, 'box-shadow: none')).not.toEqual([]);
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

  it('has no shadow, blur, large radius, pill or non-token colour', () => {
    const offences = uiSources().flatMap((s) => auditSource(s.path, s.text));
    expect(offences).toEqual([]);
  });
});
