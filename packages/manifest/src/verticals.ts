/**
 * The vertical a tab, category or item label names (owner decision D7, 2026-11-16). The words
 * are data (vertical-words.json). The longest word wins, so "Live Casino" is live_casino, not
 * casino; a label naming two verticals is `multi`; a label naming none says nothing.
 */
import type { Vertical } from '@betpromo/domain';
import WORDS from './vertical-words.json' with { type: 'json' };
import { labelText } from './text.ts';

const TABLE: readonly { word: string; vertical: Vertical }[] = Object.entries(
  WORDS as Record<string, string[]>,
)
  .flatMap(([vertical, words]) =>
    words.map((w) => ({ word: w.normalize('NFC').toLowerCase(), vertical: vertical as Vertical })),
  )
  .sort((a, b) => b.word.length - a.word.length);

const isLetter = (ch: string | undefined): boolean => ch !== undefined && /\p{L}/u.test(ch);

export function verticalOf(label: string): Vertical | undefined {
  let rest = labelText(label).toLowerCase();
  const found = new Set<Vertical>();
  for (const { word, vertical } of TABLE) {
    let at = rest.indexOf(word);
    while (at !== -1) {
      const end = at + word.length;
      if (!isLetter(rest[at - 1]) && !isLetter(rest[end])) {
        found.add(vertical);
        rest = `${rest.slice(0, at)}${' '.repeat(word.length)}${rest.slice(end)}`;
      }
      at = rest.indexOf(word, at + 1);
    }
  }
  if (found.size === 0) return undefined;
  return found.size === 1 ? [...found][0] : 'multi';
}
