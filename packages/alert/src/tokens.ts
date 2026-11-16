/**
 * The design tokens the email is painted with (docs/design-brief.md §5; owner decision D5). They
 * are read from the web app's token file at render time, so the email can never drift from the
 * app. This package holds no colour literal (no-colour-literals.unit.test.ts).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Vertical } from '@betpromo/domain';

/** Token name without the leading `--` → its value, e.g. `vertical-casino`. */
export type Palette = Readonly<Record<string, string>>;

export const TOKENS_CSS = fileURLToPath(
  new URL('../../../apps/web/src/styles/tokens.css', import.meta.url),
);

/** Every `--name: value;` declaration inside the `:root { }` block. */
export function parseTokens(css: string): Palette {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const root = /:root\s*\{([^}]*)\}/.exec(withoutComments)?.[1];
  if (root === undefined) throw new Error('no :root block in the token file');
  const tokens: Record<string, string> = {};
  for (const match of root.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    const [, name, value] = match;
    if (name !== undefined && value !== undefined) tokens[name] = value.trim();
  }
  return tokens;
}

export function loadPalette(path: string = TOKENS_CSS): Palette {
  return parseTokens(readFileSync(path, 'utf8'));
}

/** `multi` and `virtuals` are neutral (brief §5; S10a owner decision): no colour. */
const NEUTRAL: ReadonlySet<Vertical> = new Set(['multi', 'virtuals']);

export function verticalColour(palette: Palette, vertical: Vertical): string | undefined {
  if (NEUTRAL.has(vertical)) return undefined;
  const value = palette[`vertical-${vertical.replace('_', '-')}`];
  if (value === undefined) throw new Error(`no token for vertical ${vertical}`);
  return value;
}

/** A six-digit hex token at the given opacity, as `rgba(r,g,b,a)`. */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (m === null) throw new Error(`not a six-digit hex colour: ${hex}`);
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h ?? '', 16));
  return `rgba(${String(r)},${String(g)},${String(b)},${String(alpha)})`;
}
