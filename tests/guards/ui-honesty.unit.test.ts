import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { uiSources } from './ui-source.ts';

/**
 * Design brief §7a: each honesty convention is a component, not a convention (S10a: "each §7a
 * convention has exactly one component implementing it — assert no second implementation
 * exists"). Every primitive marks its root with data-honesty="<id>"; the marker lives in one file,
 * and the wording that implements a convention appears nowhere else in the app's code.
 */
const DIR = 'apps/web/src/components/honesty/';
/** Server-only data access (S10b read layer); see the wording check below. */
const DATA_DIR = 'apps/web/src/data/';

interface Convention {
  readonly file: string;
  /** Text (string literal, template part or JSX text) that would re-implement the convention. */
  readonly wording: RegExp;
}

const CONVENTIONS: Readonly<Record<string, Convention>> = {
  // A dash standing alone as a value; an em-dash inside a sentence is punctuation.
  'historic-value': { file: `${DIR}historic-value.tsx`, wording: /^\s*—\s*$/ },
  'not-assessed': { file: `${DIR}not-assessed-row.tsx`, wording: /not assessed/i },
  'absent-vertical': {
    file: `${DIR}absent-vertical.tsx`,
    wording: /^\s*no (?:sports|casino|live casino|poker|bingo|virtuals)\s*$|^no $/i,
  },
  provisional: { file: `${DIR}provisional-match.tsx`, wording: /\bprovisional\b|same, changed/i },
  'destructive-confirm': { file: `${DIR}destructive-confirm.tsx`, wording: /can.t be undone/i },
  soon: { file: `${DIR}soon-badge.tsx`, wording: /^\s*soon\s*$/i },
};

/**
 * Texts a user can see: string literals, template parts and JSX text. Comments are skipped, and so
 * are identifier-like attribute values (`id`, `key`, `className`, `data-*`) — `data-testid="soon"`
 * names a section, it shows nothing; duplicate data-honesty markers are caught separately.
 */
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  apos: "'",
  quot: '"',
  lt: '<',
  gt: '>',
  nbsp: '\u00a0',
  mdash: '—',
  ndash: '–',
};

/** JSX text as the user sees it: named, decimal and hex entities decoded. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    }
    if (code.startsWith('#')) return String.fromCodePoint(Number(code.slice(1)));
    return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
  });
}

const IDENTIFIER_ATTRIBUTE = /^(?:id|key|className|data-[\w-]+)$/;

const isIdentifierAttributeValue = (node: ts.Node): boolean =>
  ts.isJsxAttribute(node.parent) && IDENTIFIER_ATTRIBUTE.test(node.parent.name.getText());

function visibleTexts(path: string, source: string): string[] {
  const kind = path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kind);
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isStringLiteral(node) && isIdentifierAttributeValue(node)) return;
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      out.push(node.text);
    } else if (ts.isJsxText(node)) {
      out.push(decodeEntities(node.text));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

const tsx = uiSources().filter((s) => /\.tsx?$/.test(s.path));

describe('honesty convention detectors (not vacuous)', () => {
  it.each([
    ['historic-value', 'const x = <span>—</span>;'],
    ['historic-value', 'const x = <span>&mdash;</span>;'],
    ['historic-value', 'const x = <span>&#8212;</span>;'],
    ['historic-value', 'const x = <span>&#x2014;</span>;'],
    ['destructive-confirm', 'const x = <p>It can&#39;t be undone.</p>;'],
    ['historic-value', "const x = n === undefined ? '—' : n;"],
    ['not-assessed', "const x = 'Not assessed';"],
    ['absent-vertical', 'const x = <span>no casino</span>;'],
    ['absent-vertical', 'const x = `no ${label}`;'],
    ['provisional', 'const x = <b>Provisional</b>;'],
    ['destructive-confirm', 'const x = <p>It can&apos;t be undone.</p>;'],
    ['soon', 'const x = <i>soon</i>;'],
  ])('%s wording is found in %s', (id, source) => {
    const wording = CONVENTIONS[id]?.wording;
    expect(visibleTexts('sample.tsx', source).some((t) => wording?.test(t))).toBe(true);
  });

  it('ignores identifier-like attribute values but not visible text', () => {
    expect(
      visibleTexts('sample.tsx', 'const x = <section data-testid="soon" id="soon" />;'),
    ).toEqual([]);
    expect(visibleTexts('sample.tsx', 'const x = <Badge title="soon" />;')).toEqual(['soon']);
  });

  it('ignores comments', () => {
    expect(visibleTexts('sample.tsx', '// Not assessed — soon\nconst x = 1;')).toEqual([]);
  });
});

describe('one implementation per honesty convention', () => {
  it.each(Object.entries(CONVENTIONS))('%s is marked in exactly its own file', (id, c) => {
    const marker = `data-honesty="${id}"`;
    const files = tsx.filter((s) => s.text.includes(marker)).map((s) => s.path);
    expect(files).toEqual([c.file]);
  });

  it.each(Object.entries(CONVENTIONS))('%s wording appears in no other file', (_id, c) => {
    const offenders = tsx
      .filter((s) => s.path !== c.file)
      // apps/web/src/data/ is server-only data access: its strings are SQL and keys, never text a
      // user sees (a column named `provisional` is not provisional wording). The marker check
      // above still covers it.
      .filter((s) => !s.path.startsWith(DATA_DIR))
      .filter((s) => visibleTexts(s.path, s.text).some((t) => c.wording.test(t)))
      .map((s) => s.path);
    expect(offenders).toEqual([]);
  });
});
