/**
 * Reading aid for writing ground truth by hand (gate G1). Dev-only.
 *
 * For a fixture directory it writes:
 *   reading.md           the page's visible text, one block per line, headings and list items
 *                        marked, images shown by alt text or file name. Regenerated on every run.
 *   expected.draft.json  an empty template with TODO values, only if neither it nor
 *                        expected.json exists. It fails validation until a human fills it in
 *                        and renames it to expected.json.
 *
 * No judgement is made here: the tool does not decide what is a promotion, where one ends,
 * or any field value. expected.json is never written (AGENTS.md rule 4, HUMAN-GATES G1).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HTMLElement, Node } from 'node-html-parser';
import { NodeType, parse } from 'node-html-parser';
import { metaSchema } from './bundle.ts';

const SKIP = new Set([
  'head',
  'script',
  'style',
  'noscript',
  'svg',
  'template',
  'iframe',
  'link',
  'meta',
]);

const BLOCK = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'dialog',
  'dd',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'header',
  'hr',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'tbody',
  'thead',
  'tfoot',
  'tr',
  'ul',
]);

const HEADING = /^h([1-6])$/;

function imageLabel(el: HTMLElement): string {
  const alt = (el.getAttribute('alt') ?? '').trim();
  if (alt !== '') return `[image: ${alt}]`;
  const src = el.getAttribute('src') ?? el.getAttribute('data-src') ?? '';
  let file = src;
  try {
    file = new URL(src, 'https://fixture.invalid/').pathname.split('/').pop() ?? src;
    file = decodeURIComponent(file);
  } catch {
    // keep the raw src
  }
  return file === '' ? '[image]' : `[image file: ${file}]`;
}

/** The visible text of a page as readable lines. */
export function readingText(html: string): string {
  // The parser keeps the doctype as a text node; it is not page text.
  const root = parse(html.replace(/^\s*<!doctype[^>]*>/i, ''), { comment: false });
  const lines: string[] = [];
  let current = '';

  const flush = (): void => {
    const line = current.replace(/\s+/g, ' ').trim();
    current = '';
    if (line !== '' && line !== '-') lines.push(line);
  };

  const walk = (node: Node): void => {
    if (node.nodeType === NodeType.TEXT_NODE) {
      current += node.text;
      return;
    }
    if (node.nodeType !== NodeType.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.rawTagName?.toLowerCase() ?? '';
    if (SKIP.has(tag)) return;

    const heading = HEADING.exec(tag);
    if (heading) {
      flush();
      lines.push('');
      current = `${'#'.repeat(Number(heading[1]))} `;
      el.childNodes.forEach(walk);
      flush();
      return;
    }
    if (tag === 'br') return flush();
    if (tag === 'img') {
      flush();
      lines.push(imageLabel(el));
      return;
    }
    if (tag === 'li') {
      flush();
      current = '- ';
      el.childNodes.forEach(walk);
      flush();
      return;
    }
    if (tag === 'td' || tag === 'th') {
      if (current.trim() !== '') current += ' | ';
      el.childNodes.forEach(walk);
      return;
    }
    if (BLOCK.has(tag)) {
      flush();
      el.childNodes.forEach(walk);
      flush();
      return;
    }
    el.childNodes.forEach(walk);
  };

  walk(root);
  flush();

  // Blank lines only before headings, never at the start, never two in a row.
  const out: string[] = [];
  for (const line of lines) {
    if (line === '' && (out.length === 0 || out[out.length - 1] === '')) continue;
    out.push(line);
  }
  while (out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

const DRAFT = {
  _help:
    'Fill this in by hand from page.html (reading.md helps). Delete every field the page does not state, delete this _help line, then rename the file to expected.json. Types and fields: docs/02-promotion-taxonomy.html.',
  human_count: 'TODO: number of promotions you count on the page',
  promotions: [
    {
      name: 'TODO: title as shown on the page',
      raw_text: 'TODO: exact text from the page the values come from',
      components: [{ type: 'TODO', vertical: 'TODO' }],
    },
  ],
};

/** Writes reading.md (always) and expected.draft.json (only if no draft or expected.json exists). */
export function writeReadingFiles(dir: string): { textChars: number; draftCreated: boolean } {
  const pagePath = join(dir, 'page.html');
  if (!existsSync(pagePath)) throw new Error(`No page.html in ${dir}`);
  const html = readFileSync(pagePath, 'utf8');
  const meta = metaSchema.parse(JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')));
  const title = parse(html).querySelector('title')?.text.trim() ?? '';
  const text = readingText(html);

  const header = [
    `# Reading view`,
    '',
    '> Generated by `pnpm capture read` from page.html. Reading aid only: not ground truth.',
    '> Do not edit; it is overwritten on the next run.',
    '',
    `- URL: ${meta.url}`,
    `- Captured: ${meta.captured_at}`,
    `- Notes: ${meta.notes ?? '—'}`,
    `- Page title: ${title === '' ? '—' : title}`,
    '',
    '---',
    '',
  ];
  writeFileSync(join(dir, 'reading.md'), `${header.join('\n')}${text}\n`);

  const hasExpected = existsSync(join(dir, 'expected.json'));
  const draftPath = join(dir, 'expected.draft.json');
  const draftCreated = !hasExpected && !existsSync(draftPath);
  if (draftCreated) writeFileSync(draftPath, `${JSON.stringify(DRAFT, null, 2)}\n`);

  return { textChars: text.length, draftCreated };
}
