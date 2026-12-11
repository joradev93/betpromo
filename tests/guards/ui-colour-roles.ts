import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './source-files.ts';

/**
 * Colour utilities in their role (design brief §5). The theme's colour names are read from
 * apps/web/src/styles/globals.css (`--color-<name>`), so a new token must be given a role here.
 */
type Role =
  'surface' | 'border' | 'text' | 'accent' | 'status' | 'vertical' | 'on-accent' | 'backdrop';

const ROLE_OF: Readonly<Record<string, Role>> = {
  canvas: 'surface',
  surface: 'surface',
  elevated: 'surface',
  overlay: 'surface',
  // /compare row fills (S10h): surfaces in a status tint, never a text or border colour.
  'danger-subtle': 'surface',
  'success-subtle': 'surface',
  'warning-subtle': 'surface',
  subtle: 'border',
  default: 'border',
  strong: 'border',
  primary: 'text',
  secondary: 'text',
  tertiary: 'text',
  disabled: 'text',
  accent: 'accent',
  'accent-hover': 'accent',
  'accent-muted': 'accent',
  'accent-strong': 'accent',
  'accent-text': 'text',
  focus: 'accent',
  success: 'status',
  warning: 'status',
  danger: 'status',
  info: 'status',
  'vertical-sports': 'vertical',
  'vertical-casino': 'vertical',
  'vertical-live-casino': 'vertical',
  'vertical-poker': 'vertical',
  'vertical-bingo': 'vertical',
  'on-accent': 'on-accent',
  backdrop: 'backdrop',
};

const ALLOWED: Readonly<Record<string, readonly Role[]>> = {
  bg: ['surface', 'accent', 'status', 'vertical', 'backdrop'],
  text: ['text', 'accent', 'status', 'vertical', 'on-accent'],
  border: ['border', 'accent', 'status', 'vertical'],
  divide: ['border'],
  outline: ['border', 'accent', 'status'],
  ring: ['border', 'accent', 'status'],
  fill: ['text', 'accent', 'status', 'vertical'],
  stroke: ['text', 'accent', 'status', 'vertical'],
  placeholder: ['text'],
  caret: ['text', 'accent'],
  decoration: ['text', 'accent'],
};

/** A grey status dot fills with the disabled text colour (§7a "grey dot"). */
const EXCEPTIONS = new Set(['bg-disabled']);

/**
 * Light theme (owner, 2026-11-30): the light teal is a fill and fails 4.5:1 as text on white, so
 * teal text uses its own token.
 */
const REFUSED: Readonly<Record<string, string>> = {
  'text-accent': 'the light teal is a fill, not readable as text: use text-accent-text',
  'outline-accent': 'the light teal outline is under 3:1 on white: use outline-focus',
};

const KEYWORDS = new Set([
  'transparent',
  'current',
  'inherit',
  'none',
  // text-
  'xs',
  'sm',
  'base',
  'lg',
  'xl',
  'small',
  'left',
  'center',
  'right',
  'justify',
  'start',
  'end',
  'wrap',
  'nowrap',
  'balance',
  'pretty',
  'ellipsis',
  'clip',
  // border-, outline-, divide-
  'solid',
  'dashed',
  'dotted',
  'double',
  'hidden',
  'collapse',
  'separate',
  'reverse',
  // bg-
  'fixed',
  'local',
  'scroll',
  'auto',
  'cover',
  'contain',
  'top',
  'bottom',
  'repeat',
  'no-repeat',
  // decoration-
  'from-font',
  'clone',
  'slice',
]);

const PREFIXES = Object.keys(ALLOWED).join('|');
const UTILITY = new RegExp(`^(${PREFIXES})-(.+)$`);

function themeColours(): Set<string> {
  const css = readFileSync(join(REPO_ROOT, 'apps/web/src/styles/globals.css'), 'utf8');
  return new Set([...css.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1] ?? ''));
}

const strip = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

/** Offences as "<path>: <class>: <reason>". */
export function colourRoleOffences(path: string, text: string): string[] {
  const theme = themeColours();
  const out: string[] = [];
  for (const raw of strip(text).split(/[\s"'`{}(),;]+/)) {
    const cls = raw.slice(raw.lastIndexOf(':') + 1).replace(/^!/, '');
    const m = UTILITY.exec(cls);
    if (m === null) continue;
    const prefix = m[1] ?? '';
    let rest = (m[2] ?? '').replace(/\/\d+$/, '');
    if (prefix === 'border' || prefix === 'divide')
      rest = rest.replace(/^(?:[trblxyse])(?:-|$)/, '');
    if (
      rest === '' ||
      KEYWORDS.has(rest) ||
      /^[[(]|^-?\d|^\d?xl$|^offset|^spacing|^linear|^radial|^conic|^gradient/.test(rest)
    ) {
      continue;
    }
    if (EXCEPTIONS.has(`${prefix}-${rest}`)) continue;
    const refused = REFUSED[`${prefix}-${rest}`];
    if (refused !== undefined) {
      out.push(`${path}: ${cls}: ${refused}`);
      continue;
    }
    const role = ROLE_OF[rest];
    if (!theme.has(rest) || role === undefined) {
      out.push(`${path}: ${cls}: "${rest}" is not a theme colour`);
    } else if (!(ALLOWED[prefix] ?? []).includes(role)) {
      out.push(`${path}: ${cls}: a ${role} colour used as ${prefix}`);
    }
  }
  return out;
}
