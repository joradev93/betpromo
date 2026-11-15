import { VERTICALS } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import {
  STATUS,
  STATUS_CLASS,
  VERTICAL_CLASS,
  VERTICAL_LABEL,
} from '../../apps/web/src/design/semantics.ts';
import { uiSources } from './ui-source.ts';

/**
 * Design brief §5: "Never use vertical colours for status. Status uses semantic colours only.
 * A violet badge always means casino, never 'warning'." And §10: a vertical colour is never the
 * only carrier of meaning.
 */
const VERTICAL_THEME = /\b[a-z-]*vertical-(?:sports|casino|live-casino|poker|bingo)\b/;
const STATUS_THEME = /\b(?:bg|text|border|fill|stroke)-(?:success|warning|danger|info)\b/;

const OWNERS_OF_VERTICAL_COLOURS = new Set([
  'apps/web/src/design/semantics.ts',
  'apps/web/src/styles/tokens.css',
  'apps/web/src/styles/globals.css',
]);

describe('vertical and status colours stay apart', () => {
  it('no class is both a vertical class and a status class', () => {
    const vertical = new Set(Object.values(VERTICAL_CLASS).flatMap((c) => c.split(/\s+/)));
    const status = Object.values(STATUS_CLASS).flatMap((c) => c.split(/\s+/));
    expect(status.filter((c) => vertical.has(c))).toEqual([]);
  });

  it('vertical classes use only vertical colours or neutral tokens, never a status colour', () => {
    for (const c of Object.values(VERTICAL_CLASS)) expect(c).not.toMatch(STATUS_THEME);
  });

  it('status classes never use a vertical colour', () => {
    for (const s of STATUS) expect(STATUS_CLASS[s]).not.toMatch(VERTICAL_THEME);
  });

  it('vertical colours appear only where the vertical map lives', () => {
    const users = uiSources()
      .filter((s) => VERTICAL_THEME.test(s.text))
      .map((s) => s.path)
      .filter((p) => !OWNERS_OF_VERTICAL_COLOURS.has(p));
    expect(users).toEqual([]);
  });

  it('the vertical badge uses no status colour', () => {
    const badge = uiSources().find((s) => s.path.endsWith('components/ui/vertical-badge.tsx'));
    expect(badge?.text).toBeDefined();
    expect(badge?.text).not.toMatch(STATUS_THEME);
  });

  it('every vertical has a text label and a class', () => {
    for (const v of VERTICALS) {
      expect(VERTICAL_LABEL[v]).toMatch(/\S/);
      expect(VERTICAL_CLASS[v]).toMatch(/\S/);
    }
  });
});
