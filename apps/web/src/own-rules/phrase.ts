/**
 * "Words we never use": the operator types plain words and phrases, never a regular expression.
 * The app turns each phrase into a pattern for the PROHIBITED_PHRASE template, which the engine
 * matches case-insensitively and Unicode-aware (`compilePattern` in packages/compliance). A phrase
 * matches as whole words: `\b` is added at an edge only where the phrase starts or ends with a
 * letter or digit, so "100%" or "£" still match where they stand. Spaces inside a phrase match any
 * run of white space. Pure and client-safe.
 */

/** The characters with a meaning in a Unicode-mode pattern; only these may be escaped there. */
const SYNTAX = /[\\^$.*+?()[\]{}|/]/g;
const WORD_CHARACTER = /^[\p{L}\p{N}_]$/u;
const SPACE = '\\s+';
const BOUNDARY = '\\b';

/** The phrase as stored and shown: trimmed, inner white space as single spaces. */
export function normalisePhrase(phrase: string): string {
  return phrase.trim().replace(/\s+/g, ' ');
}

/** Phrases as a rule stores them: normalised, without blanks or repeats in any letter case. */
export function uniquePhrases(phrases: readonly string[]): string[] {
  const seen = new Set<string>();
  return phrases.map(normalisePhrase).filter((p) => {
    const key = p.toLowerCase();
    if (p === '' || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const isWord = (ch: string | undefined): boolean => ch !== undefined && WORD_CHARACTER.test(ch);

/** One phrase as a whole-word pattern. An empty phrase has no pattern. */
export function phrasePattern(phrase: string): string {
  const text = normalisePhrase(phrase);
  if (text === '') throw new Error('an empty phrase has no pattern');
  const chars = [...text];
  const body = text
    .split(' ')
    .map((word) => word.replace(SYNTAX, '\\$&'))
    .join(SPACE);
  return `${isWord(chars[0]) ? BOUNDARY : ''}${body}${isWord(chars[chars.length - 1]) ? BOUNDARY : ''}`;
}

/**
 * The phrase a pattern made by `phrasePattern` came from, for the edit form. Undefined for a
 * pattern `phrasePattern` cannot have made.
 */
export function patternPhrase(pattern: string): string | undefined {
  let rest = pattern;
  if (rest.startsWith(BOUNDARY)) rest = rest.slice(BOUNDARY.length);
  let out = '';
  for (let i = 0; i < rest.length;) {
    if (rest.startsWith(SPACE, i)) {
      out += ' ';
      i += SPACE.length;
    } else if (rest[i] === '\\') {
      const next = rest[i + 1];
      if (next === 'b' && i + 2 === rest.length) break;
      if (next === undefined || !/[\\^$.*+?()[\]{}|/]/.test(next)) return undefined;
      out += next;
      i += 2;
    } else {
      out += rest[i] ?? '';
      i += 1;
    }
  }
  const phrase = normalisePhrase(out);
  return phrase !== '' && phrasePattern(phrase) === pattern ? phrase : undefined;
}
