import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { REPO_ROOT, isTestFile, sourceFiles } from './source-files.ts';

export interface UiSource {
  readonly path: string;
  readonly text: string;
}

const WEB_SRC = 'apps/web/src/';

/** Every source kind the web app can style from: TypeScript, JavaScript and CSS. */
export const UI_SOURCE_EXTENSION = /\.(?:[cm]?[jt]sx?|css)$/;

/** Every non-test script and stylesheet under apps/web/src, with its text. */
export function uiSources(): UiSource[] {
  const css = sourceCss();
  return [...sourceFiles(), ...css]
    .filter((p, i, all) => all.indexOf(p) === i)
    .filter((p) => p.startsWith(WEB_SRC) && UI_SOURCE_EXTENSION.test(p) && !isTestFile(p))
    .sort()
    .map((path) => ({ path, text: readFileSync(join(REPO_ROOT, path), 'utf8') }));
}

/** sourceFiles() lists code and data files; the stylesheets under apps/web/src are added here. */
function sourceCss(): string[] {
  const root = join(REPO_ROOT, WEB_SRC);
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.css'))
    .map((e) => relative(REPO_ROOT, join(e.parentPath, e.name)).split(sep).join('/'));
}

const TOKEN_FILE = 'apps/web/src/styles/tokens.css';

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const COLOUR_PREFIX =
  'bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|divide|placeholder|caret';

const DETECTORS: readonly {
  readonly name: string;
  readonly pattern: RegExp;
  readonly colour?: true;
}[] = [
  { name: 'shadow', pattern: /\bshadow(?:-|\b)|box-shadow/ },
  { name: 'backdrop blur', pattern: /backdrop-(?:blur|filter)/ },
  {
    name: 'inline shadow or blur',
    pattern: /\b(?:boxShadow|backdropFilter|WebkitBackdropFilter)\s*:/,
  },
  // The base focus outline is the replacement for a removed outline (brief §10): never remove it.
  { name: 'focus outline removed', pattern: /\boutline-(?:none|hidden)\b/ },
  {
    name: 'radius above 8px or pill',
    pattern: /\brounded(?:-[trblse]{1,2})?-(?:xl|2xl|3xl|4xl|full)\b/,
  },
  { name: 'radius from a variable', pattern: /\brounded(?:-[trblse]{1,2})?-\(/ },
  {
    name: 'colour literal',
    pattern: /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/,
    colour: true,
  },
  {
    name: 'Tailwind palette colour',
    pattern: new RegExp(`\\b(?:${COLOUR_PREFIX})-(?:black|white|(?:${PALETTE})-\\d{2,3})\\b`),
  },
  {
    name: 'named colour',
    pattern: new RegExp(`\\b(?:${COLOUR_PREFIX}|accent)-\\[[a-zA-Z]+\\]`),
  },
  {
    name: 'named colour attribute',
    pattern:
      /\b(?:fill|stroke|color|stopColor)=["'](?!(?:none|currentColor|transparent|inherit)["'])[a-zA-Z]+["']/,
  },
  {
    // §5: weights 400, 500 and 600 only.
    name: 'font weight outside 400/500/600',
    pattern:
      /\bfont-(?:thin|extralight|light|bold|extrabold|black)\b|font-weight:\s*(?:[7-9]00|bold|bolder)\b/,
  },
];

const CSS_KEYWORDS = new Set([
  'transparent',
  'inherit',
  'initial',
  'unset',
  'revert',
  'currentcolor',
  'none',
]);

/** A radius value is allowed when it is at most 8px (px, or rem at 16px). */
function radiusAtMost8px(value: string): boolean {
  const v = value.trim();
  const px = /^(\d+(?:\.\d+)?)px$/.exec(v);
  if (px !== null) return Number(px[1]) <= 8;
  const rem = /^(\d+(?:\.\d+)?)rem$/.exec(v);
  if (rem !== null) return Number(rem[1]) * 16 <= 8;
  return false;
}

/** Comments describe rules, they are not classes; theme resets switch features off. */
function auditable(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1')
    .replace(/--[a-z-]*(?:shadow|blur|font-weight)-\*\s*:\s*initial\s*;/g, '');
}

/** The design-audit offences in one source, as "<path>: <rule>: <match>". */
export function auditSource(path: string, text: string): string[] {
  const body = auditable(text);
  const out: string[] = [];
  for (const d of DETECTORS) {
    if (d.colour === true && path === TOKEN_FILE) continue;
    const m = d.pattern.exec(body);
    if (m !== null) out.push(`${path}: ${d.name}: ${m[0]}`);
  }
  for (const m of body.matchAll(/\brounded(?:-[trblse]{1,2})?-\[([^\]]+)\]/g)) {
    if (!radiusAtMost8px(m[1] ?? '')) out.push(`${path}: radius above 8px: ${m[0]}`);
  }
  for (const m of body.matchAll(/\bborderRadius\s*:\s*(?:(\d+(?:\.\d+)?)\b|['"]([^'"]*)['"])/g)) {
    const ok = m[1] !== undefined ? Number(m[1]) <= 8 : radiusAtMost8px(m[2] ?? '');
    if (!ok) out.push(`${path}: radius above 8px: ${m[0]}`);
  }
  for (const m of body.matchAll(
    /(?:^|[\s;{])(?:color|background|background-color|border|border-color|outline|outline-color|fill|stroke)\s*:\s*([a-zA-Z]+)\s*[;}]/g,
  )) {
    if (!CSS_KEYWORDS.has((m[1] ?? '').toLowerCase())) {
      out.push(`${path}: named colour: ${m[0].trim()}`);
    }
  }
  return out;
}
