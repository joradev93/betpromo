/**
 * Chunking for long pages (S03): split the reduced text at headings, extract each part, then
 * merge and de-duplicate. Promotions on these pages start at headings, so splitting there keeps
 * each promotion's text together; a block larger than the limit is split by lines.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { plainText } from './lines.ts';

/**
 * The text as heading blocks: a new block starts at every line beginning with "#" (after its line
 * number, on numbered text — the numbers stay with their lines, so every part keeps them).
 */
export function headingBlocks(text: string): string[] {
  const blocks: string[][] = [];
  for (const line of text.split('\n')) {
    if (plainText(line).startsWith('#') || blocks.length === 0) blocks.push([line]);
    else blocks[blocks.length - 1]?.push(line);
  }
  return blocks.map((b) => b.join('\n'));
}

function pack(pieces: readonly string[], maxChars: number): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const piece of pieces) {
    const joined = current === '' ? piece : `${current}\n${piece}`;
    if (joined.length <= maxChars || current === '') current = joined;
    else {
      chunks.push(current);
      current = piece;
    }
  }
  if (current !== '') chunks.push(current);
  return chunks;
}

/** Parts of at most maxChars (when lines allow), split before headings, never inside a line. */
export function splitAtHeadings(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const pieces = headingBlocks(text).flatMap((block) =>
    block.length <= maxChars ? [block] : pack(block.split('\n'), maxChars),
  );
  return pack(pieces, maxChars);
}

/** Two parts split at the heading boundary nearest the middle (or the middle line). */
export function halve(text: string): string[] {
  const blocks = headingBlocks(text);
  const units = blocks.length >= 2 ? blocks : text.split('\n');
  if (units.length < 2) return [text];
  let best = 1;
  let size = 0;
  const half = text.length / 2;
  for (let i = 1; i < units.length; i += 1) {
    size += (units[i - 1]?.length ?? 0) + 1;
    if (Math.abs(size - half) < Math.abs(sumTo(units, best) - half)) best = i;
  }
  return [units.slice(0, best).join('\n'), units.slice(best).join('\n')];
}

function sumTo(units: readonly string[], end: number): number {
  return units.slice(0, end).reduce((n, u) => n + u.length + 1, 0);
}

const nameKey = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

function statedValues(value: unknown): number {
  if (Array.isArray(value)) return value.reduce((n: number, v) => n + statedValues(v), 0);
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).reduce((n: number, v) => n + statedValues(v), 0);
  }
  return 1;
}

/**
 * The answers of several chunks joined in order. A promotion that an earlier chunk already returned
 * (same name and raw_text) is kept once, the copy stating more fields winning. Duplicates within
 * one answer are kept: list pages repeat identical teaser cards, and each card counts.
 */
export function mergePromotions(lists: readonly (readonly ParsedPromotion[])[]): ParsedPromotion[] {
  const merged: ParsedPromotion[] = [];
  const seen = new Map<string, { at: number; list: number }>();
  lists.forEach((list, listIndex) => {
    for (const p of list) {
      const key = `${nameKey(p.name)}\n${nameKey(p.raw_text)}`;
      const earlier = seen.get(key);
      if (earlier !== undefined && earlier.list < listIndex) {
        const kept = merged[earlier.at];
        if (kept !== undefined && statedValues(p) > statedValues(kept)) merged[earlier.at] = p;
        seen.set(key, { at: earlier.at, list: listIndex });
      } else {
        seen.set(key, { at: merged.length, list: listIndex });
        merged.push(p);
      }
    }
  });
  return merged;
}
