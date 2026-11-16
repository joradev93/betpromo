/**
 * Content reduction (S03): a page's visible text as readable lines — headings marked with "#",
 * list items with "- ", table cells joined by " | ", images by alt text or file name. Scripts,
 * styles and other invisible content are dropped. The same text is what the capture tool writes
 * to reading.md, so ground truth and parser input come from one function.
 */
import type { HTMLElement, Node } from 'node-html-parser';
import { NodeType, parse } from 'node-html-parser';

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

/**
 * A table cell's text on one line: paragraphs, breaks, list items and images inside the cell are
 * joined by spaces, so one table row stays one "a | b | c" line (owner decision, 2026-11-15:
 * pages written in Word put every cell in a paragraph, which split rows into loose lines).
 */
function cellText(cell: HTMLElement): string {
  let out = '';
  const visit = (node: Node): void => {
    if (node.nodeType === NodeType.TEXT_NODE) {
      out += node.text;
      return;
    }
    if (node.nodeType !== NodeType.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.rawTagName?.toLowerCase() ?? '';
    if (SKIP.has(tag)) return;
    if (tag === 'img') {
      out += ` ${imageLabel(el)} `;
      return;
    }
    const block = tag === 'br' || tag === 'li' || BLOCK.has(tag) || HEADING.test(tag);
    if (block) out += ' ';
    el.childNodes.forEach(visit);
    if (block) out += ' ';
  };
  cell.childNodes.forEach(visit);
  return out.replace(/\s+/g, ' ').trim();
}

const elements = (node: HTMLElement): HTMLElement[] =>
  node.childNodes.filter((n): n is HTMLElement => n.nodeType === NodeType.ELEMENT_NODE);
const tagOf = (el: HTMLElement): string => el.rawTagName?.toLowerCase() ?? '';

/** A table's own rows: <tr> children, also inside <thead>, <tbody> and <tfoot>. */
function rowsOf(table: HTMLElement): HTMLElement[] {
  return elements(table).flatMap((el) => {
    const tag = tagOf(el);
    if (tag === 'tr') return [el];
    if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') {
      return elements(el).filter((r) => tagOf(r) === 'tr');
    }
    return [];
  });
}

const cellsOf = (row: HTMLElement): HTMLElement[] =>
  elements(row).filter((c) => tagOf(c) === 'td' || tagOf(c) === 'th');

const span = (cell: HTMLElement, attribute: 'rowspan' | 'colspan'): number =>
  Math.max(1, Number.parseInt(cell.getAttribute(attribute) ?? '1', 10) || 1);

const hasMergedRows = (table: HTMLElement): boolean =>
  rowsOf(table).some((row) => cellsOf(row).some((cell) => span(cell, 'rowspan') > 1));

/**
 * The lines of a table with merged rows (owner decision, 2026-11-16): a cell with rowspan is shown
 * on every row it covers, in its own column, as the table is read on the page — so a reader never
 * has to guess which rows a merged prize or bonus belongs to.
 */
function gridLines(table: HTMLElement): string[] {
  const held = new Map<number, { text: string; left: number }>();
  const lines: string[] = [];
  for (const row of rowsOf(table)) {
    const cells = cellsOf(row);
    const texts: string[] = [];
    let next = 0;
    let col = 0;
    while (next < cells.length || [...held.keys()].some((k) => k >= col)) {
      const carried = held.get(col);
      if (carried !== undefined) {
        texts.push(carried.text);
        carried.left -= 1;
        if (carried.left === 0) held.delete(col);
        col += 1;
        continue;
      }
      const cell = cells[next];
      if (cell === undefined) {
        col += 1;
        continue;
      }
      next += 1;
      const text = cellText(cell);
      texts.push(text);
      const rows = span(cell, 'rowspan');
      if (rows > 1) held.set(col, { text, left: rows - 1 });
      col += span(cell, 'colspan');
    }
    const line = texts.filter((t) => t !== '').join(' | ');
    if (line !== '') lines.push(line);
  }
  return lines;
}

/** The visible text of a page as readable lines: the parser's content reduction. */
export function reduceHtml(html: string): string {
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
    if (tag === 'table' && hasMergedRows(el)) {
      flush();
      lines.push(...gridLines(el));
      return;
    }
    if (tag === 'td' || tag === 'th') {
      if (current.trim() !== '') current += ' | ';
      current += cellText(el);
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

/** Collapses every run of whitespace to one space and trims. */
export function normaliseSpace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Bytes before and after reduction, and the share removed (0..1). */
export function reductionStats(
  html: string,
  text: string,
): { inBytes: number; outBytes: number; ratio: number } {
  const inBytes = Buffer.byteLength(html, 'utf8');
  const outBytes = Buffer.byteLength(text, 'utf8');
  return { inBytes, outBytes, ratio: inBytes === 0 ? 0 : 1 - outBytes / inBytes };
}

/** A reduced-text line without its "#"/"- " marker, whitespace collapsed. */
const plainLine = (line: string): string => normaliseSpace(line.replace(/^\s*(#{1,6}|-)\s+/, ''));

/**
 * raw_text lines that cannot be traced to the reduced page text. raw_text is verbatim page text,
 * but by the corpus drafting rules it may leave out markers, image lines and button labels, so
 * each of its lines must appear in the page text, in order, not the whole as one block.
 * An empty list means every line is traceable.
 */
export function untraceableLines(rawText: string, reducedText: string): string[] {
  const page = reducedText.split('\n').map(plainLine).join('\n');
  const lines = rawText
    .split('\n')
    .map(plainLine)
    .filter((l) => l !== '');
  if (lines.length === 0) return ['(empty raw_text)'];
  const missing: string[] = [];
  let from = 0;
  for (const line of lines) {
    const at = page.indexOf(line, from);
    if (at === -1) missing.push(line);
    else from = at + line.length;
  }
  return missing;
}

/**
 * The raw_text lines sorted into page order when every line is on the page, otherwise undefined.
 * Reordering verbatim lines changes no wording; the model sometimes lists terms out of order.
 */
export function inPageOrder(rawText: string, reducedText: string): string | undefined {
  const page = reducedText.split('\n').map(plainLine).join('\n');
  const lines = rawText.split('\n').filter((l) => plainLine(l) !== '');
  const lastAt = new Map<string, number>();
  const placed: { line: string; at: number }[] = [];
  for (const line of lines) {
    const plain = plainLine(line);
    const at = page.indexOf(plain, (lastAt.get(plain) ?? -1) + 1);
    if (at === -1) return undefined;
    lastAt.set(plain, at);
    placed.push({ line: line.trim(), at });
  }
  return placed
    .sort((a, b) => a.at - b.at)
    .map((p) => p.line)
    .join('\n');
}

/** The document <title>, decoded and trimmed; empty when the page has none. */
export function pageTitle(html: string): string {
  return parse(html).querySelector('title')?.text.replace(/\s+/g, ' ').trim() ?? '';
}
